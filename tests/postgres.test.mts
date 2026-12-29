import { test } from "node:test";
import assert from "node:assert/strict";
import { randomBytes, randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import pg from "pg";
import { createHandler } from "../src/server/api.ts";
import { store } from "../src/server/store.ts";
import { readLibrary, empty } from "../src/lib/library.ts";
import { difference, type Operation } from "../src/lib/sync.ts";

test(
  "PostgreSQL sync across devices and isolated accounts",
  { skip: !process.env.MEETINGS_TEST_DATABASE_URL },
  async (t) => {
    const pool = new pg.Pool({ connectionString: process.env.MEETINGS_TEST_DATABASE_URL, max: 2 });
    t.after(() => pool.end());
    const repo = store(pool, randomBytes(32));
    await repo.ready();
    const user = randomUUID(),
      other = randomUUID();
    const lib = readLibrary(readFileSync(new URL("./fixtures/meetings-v1.json", import.meta.url), "utf8"));
    const op = {
      deviceID: randomUUID(),
      operationID: randomUUID(),
      baseRevision: "0",
      changes: difference(empty, lib),
    };
    function call(
      route: Parameters<typeof createHandler>[0],
      uid: string,
      operation?: Operation,
      query = "",
    ) {
      const handler = createHandler(
        route,
        async () => ({ uid, emailVerified: true }),
        () => repo,
      );
      return handler(
        new Request(
          "https://example.org/" + query,
          operation
            ? {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify(operation),
              }
            : {},
        ),
      );
    }
    assert.deepEqual(await (await call("snapshot", user)).json(), { revision: "0", ...empty });
    const writes = await Promise.all([call("operations", user, op), call("operations", user, op)]);
    const receipts = await Promise.all(writes.map((res) => res.json()));
    assert.deepEqual(receipts.map((r) => r.replayed).sort(), [false, true]);
    assert.ok(receipts.every((r) => r.revision === "1"));
    assert.deepEqual(await (await call("snapshot", other)).json(), { revision: "0", ...empty });
    assert.deepEqual(await (await call("changes", user, undefined, "?after=0")).json(), {
      revision: "1",
      ...lib,
    });
    assert.equal((await call("changes", user, undefined, "?after=1")).status, 204);
    assert.equal((await call("changes", user, undefined, "?after=3")).status, 409);
    const mismatch = await call("operations", user, { ...op, deviceID: randomUUID() });
    assert.equal((await mismatch.json()).error, "operation_id_reused");
    const invalid = await call("operations", user, {
      ...op,
      operationID: randomUUID(),
      baseRevision: "1",
      changes: {
        ...empty,
        deletedFolderIDs: [lib.folders[0].id],
      },
    });
    assert.equal(invalid.status, 422);
    const concurrent = await Promise.all(
      ["First", "Second"].map((name) =>
        call("operations", user, {
          ...op,
          deviceID: randomUUID(),
          operationID: randomUUID(),
          baseRevision: "1",
          changes: {
            ...empty,
            deletedFolderIDs: [],
            meetings: [{ ...lib.meetings[0], name }],
          },
        }),
      ),
    );
    assert.deepEqual(concurrent.map((r) => r.status).sort(), [200, 409]);
    assert.equal((await concurrent.find((r) => r.status === 409)!.json()).error, "revision_conflict");
    assert.deepEqual(await (await call("operations", user, op)).json(), { revision: "1", replayed: true });
    assert.equal((await repo.snapshot(user))?.revision, "2");
    assert.equal((await call("operations", other, op)).status, 200);
    const {
      rows: [{ payload }],
    } = await pool.query("SELECT payload FROM meetings.libraries WHERE owner_id=$1", [user]);
    assert.equal(payload.includes("example.org"), false);
    await pool.query("UPDATE meetings.libraries SET payload=$1 WHERE owner_id=$2", [payload, other]);
    await assert.rejects(repo.snapshot(other));
    assert.equal((await repo.snapshot(user))?.meetings.length, 2);
  },
);
