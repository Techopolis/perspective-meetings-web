import assert from "node:assert/strict";
import { randomBytes, randomUUID } from "node:crypto";
import { test } from "node:test";
import pg from "pg";
import { createHandler } from "../src/server/api.ts";
import { parseProfile, parseTransfer, sharedProfile } from "../src/server/profile.ts";
import { store } from "../src/server/store.ts";

test("shared profile reads validate the owner and expose only the fields Meetings needs", async () => {
  const request = new Request("https://example.org/?uid=other", {
    headers: { Authorization: "Bearer fixture" },
  });
  const central = {
    uid: "current",
    displayName: "Member",
    jobTitle: "Writer",
    bio: "Sample",
    avatarUrl: null,
    gravatarEmail: "sample@example.org",
    siteRoles: ["administrator"],
  };
  const send: typeof fetch = async (url, init) => {
    assert.equal(url, "https://techopolis.app/api/account/profile");
    assert.equal(init?.redirect, "error");
    assert.equal(new Headers(init?.headers).get("authorization"), "Bearer fixture");
    return Response.json(central);
  };
  const result = await sharedProfile(request, "current", undefined, send, "my-techopolis");
  assert.equal(result.fullName, "Member");
  assert.equal(result.picture, "gravatar");
  assert.match(result.gravatar!, /^https:\/\/gravatar.com/);
  assert.doesNotMatch(JSON.stringify(result), /example.org|siteRoles/);
  await assert.rejects(sharedProfile(request, "another", undefined, send, "my-techopolis"));
  await assert.rejects(
    sharedProfile(
      request,
      "current",
      undefined,
      async () => {
        assert.fail("other project forwarded");
      },
      "other",
    ),
    /profile_unavailable/,
  );
  await assert.rejects(
    sharedProfile(
      request,
      "current",
      undefined,
      async () => Response.json({ ...central, avatarUrl: "javascript:alert(1)" }),
      "my-techopolis",
    ),
  );
});

test("profile edits are partial and never write to the Meetings database", async () => {
  const send: typeof fetch = async (_, init) => {
    assert.equal(init?.method, "PATCH");
    assert.deepEqual(JSON.parse(String(init?.body)), { displayName: "Morgan Chen" });
    return Response.json({
      uid: "me",
      displayName: "Morgan Chen",
      picture: "unused",
      avatarUrl: "https://example.org/photo.jpg",
      gravatarEmail: null,
      bio: "From the website",
      jobTitle: null,
    });
  };
  const handler = createHandler(
    "saveProfile",
    async () => ({ uid: "me", emailVerified: true }),
    () => {
      throw Error("unexpected local access");
    },
    (request, uid, update) => sharedProfile(request, uid, update, send, "my-techopolis"),
  );
  const response = await handler(
    new Request("https://example.org/", {
      method: "PATCH",
      headers: { "Content-Type": "application/json", Authorization: "Bearer fixture" },
      body: JSON.stringify({ fullName: "  Morgan Chen " }),
    }),
  );
  assert.equal(response.status, 200);
  assert.equal((await response.json()).bio, "From the website");
  const fullName = "Morgan Chen";
  for (const body of [
    { fullName, owner_id: "someone" },
    { fullName: "  " },
    { fullName: "a".repeat(121) },
    { fullName: "a\nb" },
    { fullName: "a@example.org" },
    { fullName, picture: "https://example.org/image" },
    { fullName, picture: "data:image/svg+xml;base64,abc" },
    { fullName, bio: "b".repeat(501) },
  ])
    assert.throws(() => parseProfile(body), /invalid_profile/);
  const auth = async () => ({ uid: randomUUID(), emailVerified: true });
  const res = await createHandler(
    "saveProfile",
    auth,
  )(
    new Request("https://example.org/", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: " ".repeat(128001),
    }),
  );
  assert.equal(res.status, 413);
});

test("browser transfer reports cannot claim imported records, provide dates or include arbitrary data", () => {
  const counts = { source: "export", folders: 2, meetings: 1 };
  assert.deepEqual(parseTransfer(counts), counts);
  for (const extra of [
    { uid: "other" },
    { at: "2024-05-02" },
    { filename: "private" },
    { status: "downloaded" },
    { meetings: 5001 },
    { folders: -1 },
    { meetings: 0.5 },
    { source: "browser", skipped: 0 },
  ])
    assert.throws(() => parseTransfer({ ...counts, ...extra }), /invalid_transfer/);
  const skipped = { source: "file", meetings: 0, folders: 0, skipped: 2 };
  assert.deepEqual(parseTransfer(skipped), skipped);
  assert.throws(() => parseTransfer({ ...skipped, email: "sample@example.org" }), /invalid_transfer/);
});

test(
  "transfers are private, bounded and independent of sync revisions",
  { skip: !process.env.MEETINGS_TEST_DATABASE_URL },
  async (t) => {
    const pool = new pg.Pool({ connectionString: process.env.MEETINGS_TEST_DATABASE_URL, max: 2 });
    t.after(() => pool.end());
    const db = store(pool, randomBytes(32));
    const uid = randomUUID(),
      other = randomUUID();
    async function call(route: Parameters<typeof createHandler>[0], owner: string, body?: object) {
      const handler = createHandler(
        route,
        async () => ({ uid: owner, emailVerified: true }),
        () => db,
      );
      const response = await handler(
        new Request(
          "https://example.org/?uid=" + uid,
          body
            ? {
                method: route === "saveProfile" ? "PATCH" : "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify(body),
              }
            : {},
        ),
      );
      assert.ok(response.ok);
      assert.match(response.headers.get("cache-control")!, /private, no-store/);
      if (response.status !== 204) return response.json();
    }
    const op = {
      baseRevision: "0",
      deviceID: randomUUID(),
      operationID: randomUUID(),
      changes: { folders: [{ id: randomUUID(), name: "Private folder" }] },
      importInfo: { source: "browser", skipped: 2 },
    };
    await Promise.all([call("operations", uid, op), call("operations", uid, op)]);
    const history = await call("transfers", uid);
    assert.equal(history.length, 1);
    const [{ at, ...entry }] = history;
    assert.ok(Number.isFinite(Date.parse(at)));
    assert.deepEqual(entry, { source: "browser", folders: 1, meetings: 0, skipped: 2 });
    await assert.rejects(
      db.commit(uid, {
        ...op,
        operationID: randomUUID(),
        importInfo: { source: "file", skipped: 0 },
        changes: { folders: [], meetings: [], trash: [], deletedFolderIDs: [] },
      }),
      /revision_conflict/,
    );
    assert.deepEqual(await call("transfers", uid), history);

    for (let i = 0; i < 21; i++) {
      await call("recordTransfer", uid, { source: "export", meetings: i, folders: 1 });
    }
    const bounded = await call("transfers", uid);
    assert.equal(bounded.length, 20);
    assert.equal(bounded[0].meetings, 20);
    assert.equal(bounded.at(-1).meetings, 1);
    assert.deepEqual(await call("transfers", other), []);

    assert.equal((await db.snapshot(uid))?.revision, "1");
    assert.equal((await db.snapshot(uid))?.folders[0].name, "Private folder");
  },
);
