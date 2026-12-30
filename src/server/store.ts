import { createCipheriv, createDecipheriv, createHmac, hkdfSync, randomBytes } from "node:crypto";
import pg from "pg";
import { empty, type Library } from "../lib/library.ts";
import type { Operation, Snapshot, Transfer, TransferCounts } from "../lib/sync.ts";
import { applyOperation, SyncError } from "./operations.ts";

type Row = { revision: string; payload: Buffer | null };

export function store(pool: pg.Pool, master: Buffer) {
  if (master.length !== 32) throw Error("Invalid sync configuration");
  function key(owner: string, purpose: string) {
    return Buffer.from(hkdfSync("sha256", master, owner, "meetings-v1/" + purpose, 32));
  }

  function seal(owner: string, revision: string, library: Library) {
    const iv = randomBytes(12);
    const cipher = createCipheriv("aes-256-gcm", key(owner, "payload"), iv);
    cipher.setAAD(Buffer.from(revision));
    const ciphertext = Buffer.concat([cipher.update(JSON.stringify(library)), cipher.final()]);
    return Buffer.concat([iv, cipher.getAuthTag(), ciphertext]);
  }

  function open(owner: string, row?: Row): Library {
    if (!row?.payload) return empty;
    const bytes = row.payload;
    const decipher = createDecipheriv("aes-256-gcm", key(owner, "payload"), bytes.subarray(0, 12));
    decipher.setAAD(Buffer.from(row.revision));
    decipher.setAuthTag(bytes.subarray(12, 28));
    const data = Buffer.concat([decipher.update(bytes.subarray(28)), decipher.final()]);
    return JSON.parse(data.toString("utf8"));
  }

  async function transfers(owner: string): Promise<Transfer[]> {
    const { rows } = await pool.query("SELECT transfers FROM meetings.libraries WHERE owner_id = $1", [
      owner,
    ]);
    return rows[0]?.transfers ?? [];
  }

  async function recordTransfer(owner: string, counts: TransferCounts, db: pg.Pool | pg.PoolClient = pool) {
    // Prepend and trim under the same owner lock, including concurrent browser exports.
    await db.query(
      `INSERT INTO meetings.libraries (owner_id, revision, transfers)
       VALUES ($1, 0, jsonb_build_array($2::jsonb || jsonb_build_object('at', clock_timestamp())))
       ON CONFLICT (owner_id) DO UPDATE SET transfers = (excluded.transfers || libraries.transfers) - 20`,
      [owner, JSON.stringify(counts)],
    );
  }

  async function snapshot(owner: string, after?: string): Promise<Snapshot | null> {
    const { rows } = await pool.query<Row>(
      "SELECT revision, CASE WHEN revision <> $2::bigint OR $2 IS NULL THEN payload END AS payload FROM meetings.libraries WHERE owner_id = $1",
      [owner, after ?? null],
    );
    const revision = rows[0]?.revision ?? "0";
    if (after === revision) return null;
    if (after && BigInt(after) > BigInt(revision)) throw new SyncError(409, "invalid_cursor", revision);
    return { revision, ...open(owner, rows[0]) };
  }

  async function commit(owner: string, op: Operation) {
    const db = await pool.connect();
    const fingerprint = createHmac("sha256", key(owner, "receipt")).update(JSON.stringify(op)).digest();
    try {
      await db.query("BEGIN");
      await db.query(
        "INSERT INTO meetings.libraries(owner_id,revision) VALUES($1,0) ON CONFLICT DO NOTHING",
        [owner],
      );
      const {
        rows: [current],
      } = await db.query<Row>(
        "SELECT revision, payload FROM meetings.libraries WHERE owner_id=$1 FOR UPDATE",
        [owner],
      );
      const {
        rows: [receipt],
      } = await db.query<{ fingerprint: Buffer; revision: string }>(
        "SELECT fingerprint, revision FROM meetings.receipts WHERE owner_id=$1 AND operation_id=$2",
        [owner, op.operationID],
      );
      if (receipt) {
        if (!fingerprint.equals(receipt.fingerprint))
          throw new SyncError(409, "operation_id_reused", current.revision);
        await db.query("COMMIT");
        return { revision: receipt.revision, replayed: true };
      }
      if (current.revision !== op.baseRevision)
        throw new SyncError(409, "revision_conflict", current.revision);
      const library = applyOperation(open(owner, current), op);
      const revision = String(BigInt(current.revision) + 1n);
      await db.query(
        "UPDATE meetings.libraries SET revision=$2, payload=$3, updated_at=now() WHERE owner_id=$1",
        [owner, revision, seal(owner, revision, library)],
      );
      if (op.importInfo) {
        await recordTransfer(
          owner,
          {
            ...op.importInfo,
            meetings: op.changes.meetings.length,
            folders: op.changes.folders.length,
          },
          db,
        );
      }
      await db.query(
        "INSERT INTO meetings.receipts(owner_id,operation_id,fingerprint,revision) VALUES($1,$2,$3,$4)",
        [owner, op.operationID, fingerprint, revision],
      );
      // Older retries still fail the base revision check. Bound receipt storage per library.
      await db.query("DELETE FROM meetings.receipts WHERE owner_id=$1 AND revision <= $2::bigint - 1000", [
        owner,
        revision,
      ]);
      await db.query("COMMIT");
      return { revision, replayed: false };
    } catch (error) {
      await db.query("ROLLBACK");
      throw error;
    } finally {
      db.release();
    }
  }

  async function ready() {
    await pool.query(
      "SELECT l.revision, l.payload, l.transfers, r.fingerprint FROM meetings.libraries l JOIN meetings.receipts r USING (owner_id) LIMIT 0",
    );
  }
  return { snapshot, commit, transfers, recordTransfer, ready };
}

const shared = globalThis as typeof globalThis & { meetingsStore?: ReturnType<typeof store> };
export function database() {
  if (shared.meetingsStore) return shared.meetingsStore;
  const {
    PGHOST: host,
    PGPORT: port,
    PGDATABASE: db,
    PGUSER: user,
    PGPASSWORD: password,
    PG_CA_BASE64: ca,
    SYNC_ENCRYPTION_KEY: secret,
  } = process.env;
  if (!host || !port || !db || !user || !password || !ca || !secret || !/^[0-9a-f]{64}$/i.test(secret))
    throw Error("Sync is not configured");
  const pool = new pg.Pool({
    host,
    port: Number(port),
    database: db,
    user,
    password,
    ssl: { ca: Buffer.from(ca, "base64").toString("utf8"), rejectUnauthorized: true },
    max: 2,
    connectionTimeoutMillis: 5000,
    idleTimeoutMillis: 30000,
    statement_timeout: 8000,
    idle_in_transaction_session_timeout: 10000,
    application_name: "perspective-meetings",
  });
  pool.on("error", () => console.error("Idle database connection closed"));
  return (shared.meetingsStore = store(pool, Buffer.from(secret, "hex")));
}
