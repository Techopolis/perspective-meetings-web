import { readFileSync } from "node:fs";
import { test } from "node:test";
import assert from "node:assert/strict";
import {
  empty,
  readLibrary,
  exportLibrary,
  merge,
  validLink,
  provider,
  saveFolder,
  deleteFolder,
  moveToTrash,
} from "../src/lib/library.ts";

const fixture = readFileSync(new URL("./fixtures/meetings-v1.json", import.meta.url), "utf8");
const lib = readLibrary(fixture);
const [work, design] = lib.folders;

test("Apple/Windows v1 preserves IDs, duplicate meeting names, hierarchy and encoded URLs", () => {
  assert.equal(design.parentID, work.id);
  assert.equal(lib.meetings[0].link, "https://example.org/room?pwd=a%2Bb&lang=en");
  assert.deepEqual(merge(empty, lib), lib);
  assert.deepEqual(readLibrary(exportLibrary(lib)), lib);
  assert.deepEqual(merge(lib, lib), lib);
});
test("import reuses equivalent folders and preserves local IDs", () => {
  const root = { ...work, id: crypto.randomUUID(), name: " WÓRK " };
  const result = merge({ ...empty, folders: [root] }, lib);
  assert.equal(result.folders.length, 2);
  assert.equal(result.folders[1].parentID, root.id);
});
test("trash is excluded from transfers, skipped on reimport and restored at root", () => {
  const trashed = moveToTrash(lib, lib.meetings[0]);
  assert.equal(readLibrary(exportLibrary(trashed)).meetings.length, 1);
  assert.deepEqual(merge(trashed, lib), trashed);
  assert.equal(moveToTrash(trashed, trashed.trash[0], true).meetings[1].folderID, null);
  assert.deepEqual(readLibrary(JSON.stringify({ version: 1, ...trashed }), true), trashed);
});
test("delete promotes children, refuses collisions and prevents cycles", () => {
  assert.equal(deleteFolder(lib, work).folders[0].parentID, null);
  assert.equal(deleteFolder(lib, design).meetings[0].folderID, work.id);
  assert.throws(() => saveFolder(lib, { ...work, parentID: design.id }));
  const conflict = saveFolder(lib, { ...design, id: crypto.randomUUID(), parentID: null });
  assert.throws(() => deleteFolder(conflict, work));
});
test("malformed transfers are rejected before mutation", () => {
  for (const update of [
    { version: 2 },
    { meetings: [...lib.meetings, lib.meetings[0]] },
    { folders: [design] },
    { folders: [{ ...work, parentID: design.id }, design] },
    { folders: [] },
    { meetings: [{ ...lib.meetings[0], link: "javascript:alert(1)" }] },
  ])
    assert.throws(() => readLibrary(JSON.stringify({ version: 1, ...lib, ...update })));
});
test("only supported web and native links can be opened", () => {
  for (const url of [
    "javascript:alert(1)",
    "file:///x",
    "https://",
    "https://a b",
    "data:text/plain,x",
    "https://zoom.us@example.org",
  ])
    assert.equal(validLink(url), false);
  for (const url of [
    "zoommtg://zoom.us/join",
    "msteams://teams.microsoft.com/l",
    "facetime:hello@example.org",
    "https://meet.google.com/x",
  ])
    assert.ok(validLink(url));
  assert.equal(provider("https://evilzoom.us"), "Meeting");
  assert.equal(provider("https://us02web.zoom.us/j/x"), "Zoom");
});

test("edits keep identity and moving a folder preserves its contents", () => {
  const moved = saveFolder(lib, { ...design, name: "Revised", parentID: null });
  assert.equal(moved.folders.length, 2);
  assert.equal(moved.meetings[0].folderID, design.id);
  assert.equal(moved.folders.find((f) => f.id === design.id)?.name, "Revised");
  assert.deepEqual(merge(moved, lib), moved);
});
