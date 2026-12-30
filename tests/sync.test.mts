import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { generateKeyPair, SignJWT, type JWTPayload } from "jose";
import { test } from "node:test";
import { deleteFolder, empty, moveToTrash, readLibrary } from "../src/lib/library.ts";
import { difference } from "../src/lib/sync.ts";
import { identify } from "../src/server/auth.ts";
import { providerProblem, signInProviders } from "../src/lib/providers.ts";
import { createHandler } from "../src/server/api.ts";
import { applyOperation, parseOperation, SyncError } from "../src/server/operations.ts";

const lib = readLibrary(readFileSync(new URL("./fixtures/meetings-v1.json", import.meta.url), "utf8"));
const op = {
  baseRevision: "0",
  deviceID: crypto.randomUUID(),
  operationID: crypto.randomUUID(),
  changes: difference(empty, lib),
};
const request = (token: string) =>
  new Request("https://example.org/api/v1/me", { headers: { authorization: "Bearer " + token } });

test("accept project ID tokens and enforce the signed identity, issuer, provider and times", async () => {
  const project = "demo-meetings";
  const { publicKey, privateKey } = await generateKeyPair("RS256");
  const now = Math.floor(Date.now() / 1000);
  const claims = {
    sub: "abc",
    aud: project,
    iss: "https://securetoken.google.com/" + project,
    auth_time: now,
    iat: now,
    exp: now + 3600,
    email_verified: true,
    firebase: { sign_in_provider: "password" },
  };
  async function read(changes: JWTPayload) {
    const token = await new SignJWT({ ...claims, ...changes })
      .setProtectedHeader({ alg: "RS256", kid: "test" })
      .sign(privateKey);
    return identify(request(token), project, async () => publicKey);
  }
  for (const sign_in_provider of ["password", "google.com", "apple.com"]) {
    assert.deepEqual(await read({ firebase: { sign_in_provider } }), { uid: "abc", emailVerified: true });
    assert.deepEqual(await read({ firebase: { sign_in_provider }, email_verified: false }), {
      uid: "abc",
      emailVerified: false,
    });
  }
  for (const changes of [
    { sub: "" },
    { exp: now - 2 },
    { iss: "other" },
    { aud: "other" },
    { iat: now + 600 },
    { auth_time: now + 600 },
    { firebase: { sign_in_provider: "anonymous" } },
    { firebase: { sign_in_provider: "other.com" } },
    { firebase: { tenant: "different", sign_in_provider: "password" } },
  ])
    await assert.rejects(read(changes), /invalid_token/);
});

test("show only configured sign-in methods on exact domains", () => {
  const google = "example.org, www.example.org";
  const apple = "example.org";
  assert.deepEqual(signInProviders("EXAMPLE.ORG:443", google, apple), ["Google", "Apple"]);
  assert.deepEqual(signInProviders("www.example.org", google, apple), ["Google"]);
  assert.deepEqual(signInProviders("example.org", undefined, apple), ["Apple"]);
  for (const host of [null, "example.org.attacker.test", "another-example.org", "sub.example.org"])
    assert.deepEqual(signInProviders(host, google, apple), []);
  assert.deepEqual(signInProviders("example.org"), []);
});

test("sign-in failures give actionable messages without sharing provider details", () => {
  assert.match(providerProblem("Google", "auth/popup-blocked"), /pop-up/);
  assert.match(providerProblem("Apple", "auth/popup-closed-by-user"), /canceled/);
  assert.match(providerProblem("Google", "auth/account-exists-with-different-credential"), /originally/);
  assert.match(providerProblem("Apple", "auth/unauthorized-domain"), /Apple sign-in is unavailable/);
  assert.doesNotMatch(providerProblem("Apple", "internal details"), /internal details/);
});

test("every sync route requires a verified account before library access", async () => {
  for (const route of [
    "operations",
    "changes",
    "snapshot",
    "profile",
    "saveProfile",
    "transfers",
    "recordTransfer",
  ] as const) {
    const res = await createHandler(route)(new Request("https://example.org/"));
    assert.equal(res.status, 401);
    assert.match(res.headers.get("cache-control")!, /no-store/);
    const forbidden = await createHandler(route, async () => ({ uid: "abc", emailVerified: false }))(
      request("example"),
    );
    assert.equal(forbidden.status, 403);
  }
});
test("an import can only add records, never edit, trash or restore existing ones", () => {
  const importInfo = { source: "file", skipped: 0 };
  const importing = parseOperation({ ...op, importInfo });
  assert.deepEqual(applyOperation(empty, importing), lib);
  assert.throws(() => applyOperation(lib, importing), /invalid_import/);
  const trashed = moveToTrash(lib, lib.meetings[0]);
  for (const [before, after] of [
    [lib, trashed],
    [trashed, lib],
  ]) {
    const changes = difference(before, after);
    assert.throws(
      () => applyOperation(before, parseOperation({ ...op, importInfo, changes })),
      /invalid_import/,
    );
  }
  for (const extra of [{ source: "calendar" }, { skipped: -1 }, { file: "private.json" }]) {
    assert.throws(() => parseOperation({ ...op, importInfo: { ...importInfo, ...extra } }), SyncError);
  }
});
test("version 1 transfers, folder promotion, Trash and restore round-trip as deltas", () => {
  assert.deepEqual(applyOperation(empty, parseOperation(op)), lib);
  const promoted = deleteFolder(lib, lib.folders[0]);
  const trashed = moveToTrash(promoted, promoted.meetings[0]);
  const restored = moveToTrash(trashed, trashed.trash[0], true);
  for (const [from, to] of [
    [lib, promoted],
    [promoted, trashed],
    [trashed, restored],
  ]) {
    const next = applyOperation(from, parseOperation({ ...op, changes: difference(from, to) }));
    assert.deepEqual(next, to);
  }
});
test("reject ambiguous writes, broken hierarchies, unsafe links and extra identity fields", () => {
  const [folder, child] = lib.folders;
  const [meeting] = lib.meetings;
  for (const changes of [
    {},
    { meetings: [meeting, meeting] },
    { meetings: [meeting], trash: [meeting] },
    { folders: [folder], deletedFolderIDs: [folder.id] },
    { deletedFolderIDs: [folder.id] },
    { folders: [{ ...folder, parentID: child.id }] },
    { folders: [{ ...child, name: " Wórk ", parentID: null }] },
    { meetings: [{ ...meeting, link: "javascript:alert(1)" }] },
  ]) {
    assert.throws(() => applyOperation(lib, parseOperation({ ...op, changes })), SyncError);
  }
  assert.throws(() => parseOperation({ ...op, uid: "another-account" }), SyncError);
});
test("reject malformed bodies, oversized streams and invalid cursors before accessing storage", async () => {
  const auth = async () => ({ uid: "abc", emailVerified: true });
  for (const [body, code] of [
    ["{", 400],
    [" ".repeat(2000001), 413],
  ] as const) {
    const res = await createHandler(
      "operations",
      auth,
    )(
      new Request("https://example.org/", {
        method: "POST",
        body,
        headers: { "Content-Type": "application/json" },
      }),
    );
    assert.equal(res.status, code);
  }
  for (const query of ["", "?after=-1", "?after=1&after=2", "?after=9223372036854775808"]) {
    const res = await createHandler("changes", auth)(new Request("https://example.org/" + query));
    assert.equal(res.status, 400);
  }
});
