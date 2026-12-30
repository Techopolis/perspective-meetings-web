# Meetings sync v1

Use the [OpenAPI contract](openapi.yaml) and [shared transfer fixture](../tests/fixtures/meetings-v1.json) for adapter work. The web client uses this API today. The released Apple and Windows apps still use their existing storage and sync paths. Their version 1 JSON files transfer active meetings and folders only.

## Sign in

The service root is `https://perspectivemeetings.com/api/v1`. Use the same Firebase project as My Techopolis. The web client supports email and password, plus Google and Apple where enabled. Use the same My Techopolis identity across devices. Different providers can produce distinct UIDs even for the same person. Native clients should use their own registered Firebase app configuration and a supported sign-in flow. Keep tokens in platform-protected storage. Send a current Firebase **ID token** in the HTTPS `Authorization: Bearer <ID token>` header. Never put credentials or meeting links in request URLs. No Connect membership, messaging access, service account or database credentials are needed.

`GET /me` returns `uid` and `emailVerified`. Partition the local store, pending operations and cursor by service URL and UID. Stop syncing on sign-out. Sync requires a verified email. After verification, refresh the ID token. On a 401 refresh once and then prompt for sign-in. Only ID tokens issued for the configured project through password, Apple or Google sign-in are accepted. Signature, issuer, audience and timestamps are checked. Already issued tokens can work until expiry. Device revocation and native browser sign-in handoff remain future work.

## Profile and web transfers

The following endpoints require the same verified identity as sync. The server takes ownership from the token. These fields never appear in library snapshots or v1 JSON exports. Profile edits and browser reports do not advance the library revision.

- Read `GET /me/profile`. Send only changed fields to `PATCH /me/profile` including `fullName` (1–120 characters), `jobTitle` (up to 120), `bio` (up to 500) and `picture` (initials, gravatar or a 192 × 192 JPEG data URL). The limit is 128,000 bytes. The Meetings server verifies the My Techopolis token and forwards only profile requests to `https://techopolis.app/api/account/profile`. The website stores shared profile fields and validates thumbnails. Meetings checks the returned UID. If the service is unavailable, profile writes fail without creating local overrides. Transfer history and meetings remain in the Meetings database.
- `GET /me/transfers` returns up to 20 recent entries, newest first. Each stores only the server time, source, meeting and folder counts, and skipped meeting count for imports. Ordinary edits have no transfer record. Earlier sync receipts lack the source and cannot be backfilled.
- For additive imports include `"importInfo":{"source":"file","skipped":0}` (or source `browser`) in the operation. Only new records are allowed. The server records their counts in the same transaction as the import. Replaying an operation does not duplicate the entry.
- After preparing a download, report active counts with `POST /me/transfers` and source `export`. For a confirmed import with no additions, send source `file` or `browser`, both counts zero and the number skipped. These browser reports are best effort, limited to 512 bytes. A report cannot establish whether a file reached disk. Do not retry the transfer if the report fails.

## First connection and downloads

1. Keep a local backup. Ask before copying existing meetings and folders into the cloud library. Keep CloudKit, device storage and Windows folder sync separate from this new library.
2. Read `GET /sync/snapshot`. An empty account receives `{"revision":"0","folders":[],"meetings":[],"trash":[]}`. Record IDs are case-insensitive UUIDs. Store the response and decimal revision string in one local transaction.
3. For an additive import, match existing UUIDs including Trash. Skip known meetings, map equivalent sibling folders, preview counts and ask before uploading. Preserve complete links including percent escapes. Leave notes, schedules, favorites and local metadata out of sync.
4. On launch, resume, reconnect or manual refresh, call `GET /sync/changes?after=1` using the persisted revision. HTTP 204 means unchanged. HTTP 200 returns a **complete replacement snapshot**, including Trash. Removed folders disappear. Apply the snapshot atomically while retaining unsent local edits separately. A cursor ahead of the server yields 409 and needs a fresh snapshot.

## Changes and retries

Persist a device UUID per installation and enqueue each edit with a fresh operation UUID in the same transaction as the local edit. Serialize pending writes per library. A device UUID identifies a client for retries and grants no access. For example, POST the following JSON to `/sync/operations` for an empty account.

```json
{
  "deviceID": "50000000-0000-4000-8000-000000000005",
  "operationID": "60000000-0000-4000-8000-000000000006",
  "baseRevision": "0",
  "changes": {
    "folders": [
      {"id":"10000000-0000-4000-8000-000000000001","name":"Work","parentID":null}
    ],
    "meetings": [
      {"id":"30000000-0000-4000-8000-000000000003","name":"Weekly","folderID":"10000000-0000-4000-8000-000000000001","link":"https://example.org/room?pwd=a%2Bb&lang=en"}
    ]
  }
}
```

The server commits all changes together, returning `{"revision":"1","replayed":false}`. Only advance the cursor if local records reflect that entire revision. A client that needs the server’s normalized values should reload the snapshot. Writes upsert complete records. Missing arrays default to empty. Omitting a record leaves it unchanged.

- Move a meeting into Trash by sending its full record under `trash` with `folderID: null`. Restore it by sending the active record under `meetings`. Use the top level for restore. There is no permanent meeting delete operation.
- For a folder removal include its UUID in `deletedFolderIDs` and send its direct child folders and active meetings with their new parent in the same request. The server rejects dangling references, cycles, duplicate sibling folder names and unsupported links. Repeated meeting names are allowed.
- After a timeout or 503, retry the same operation, including IDs and base revision, with backoff. The latest 1,000 receipts per account return the original revision with `replayed: true`. A replay can precede newer edits. Pull again after it. Reusing a retained operation ID with different data returns 409. Older unchanged retries fail the revision check.
- On 409 keep the draft and fetch the latest snapshot. Compare with the saved base, review competing edits and send a new operation with a new UUID only after reconciliation. Never blindly change the base revision on a queued write. This first release uses **one revision per library**. It has no per-record merge or change history.
- Use UTF-8 JSON. Requests and normalized libraries are each limited to 2,000,000 bytes, with 1,000 folders and 5,000 meetings including Trash. Names are trimmed and limited to 512 UTF-16 code units, links to 16,384. Log only status and error codes.

On iOS, keep the cursor and pending edits with the selected cloud library and use URLSession. On Windows, keep them in a dedicated SQLite transaction. The existing shared-folder history protocol cannot consume a replacement snapshot directly.
