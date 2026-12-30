import { z } from "zod";
import { checkNames, readLibrary, type Library } from "../lib/library.ts";
import type { Operation } from "../lib/sync.ts";

export class SyncError extends Error {
  status: number;
  revision?: string;
  constructor(status: number, code: string, revision?: string) {
    super(code);
    this.status = status;
    this.revision = revision;
  }
}

const id = z.guid().toLowerCase();
const name = z
  .string()
  .trim()
  .min(1)
  .max(512)
  .regex(/^[^\p{Cc}]+$/u);
const folder = z.strictObject({ id, name, parentID: id.nullish().transform((value) => value ?? null) });
const meeting = z.strictObject({
  id,
  name,
  link: z.string().min(1).max(16384),
  folderID: id.nullish().transform((value) => value ?? null),
});

export const revision = z
  .string()
  .regex(/^(0|[1-9][0-9]{0,18})$/)
  .refine((v) => v.length <= 19 && /^[0-9]+$/.test(v) && BigInt(v) <= 9223372036854775807n);
export const importInfo = z.strictObject({
  source: z.enum(["file", "browser"]),
  skipped: z.int().min(0).max(5000),
});
const operation = z.strictObject({
  deviceID: id,
  operationID: id,
  baseRevision: revision,
  importInfo: importInfo.optional(),
  changes: z.strictObject({
    folders: z.array(folder).max(1000).default([]),
    meetings: z.array(meeting).max(5000).default([]),
    trash: z.array(meeting).max(5000).default([]),
    deletedFolderIDs: z.array(id).max(1000).default([]),
  }),
});

export const maxBytes = 2_000_000;
export function parseOperation(body: unknown): Operation {
  const result = operation.safeParse(body);
  if (!result.success) throw new SyncError(400, "invalid_operation");
  const { folders, meetings, trash, deletedFolderIDs } = result.data.changes;
  const fs = [...folders.map((f) => f.id), ...deletedFolderIDs];
  const ms = [...meetings, ...trash].map((m) => m.id);
  if (
    (!fs.length && !ms.length) ||
    new Set(fs).size !== fs.length ||
    new Set(ms).size !== ms.length ||
    trash.some((m) => m.folderID !== null)
  )
    throw new SyncError(400, "invalid_changes");
  return result.data;
}

export function applyOperation(current: Library, { changes, importInfo }: Operation): Library {
  const folders = new Map(current.folders.map((f) => [f.id, f]));
  const meetings = new Map(current.meetings.map((m) => [m.id, m]));
  const trash = new Map(current.trash.map((m) => [m.id, m]));
  // Only additive operations can generate a completed import receipt.
  if (
    importInfo &&
    (changes.deletedFolderIDs.length ||
      changes.trash.length ||
      changes.folders.some((f) => folders.has(f.id)) ||
      changes.meetings.some((m) => meetings.has(m.id) || trash.has(m.id)))
  )
    throw new SyncError(422, "invalid_import");
  for (const id of changes.deletedFolderIDs) {
    if (!folders.delete(id)) throw new SyncError(422, "missing_folder");
  }
  for (const f of changes.folders) folders.set(f.id, f);
  for (const m of changes.meetings) {
    trash.delete(m.id);
    meetings.set(m.id, m);
  }
  for (const m of changes.trash) {
    meetings.delete(m.id);
    trash.set(m.id, m);
  }
  if (folders.size > 1000 || meetings.size + trash.size > 5000) throw new SyncError(413, "library_limit");
  const serialized = JSON.stringify({
    version: 1,
    folders: [...folders.values()],
    meetings: [...meetings.values()],
    trash: [...trash.values()],
  });
  if (Buffer.byteLength(serialized) > maxBytes) throw new SyncError(413, "library_limit");
  try {
    const library = readLibrary(serialized, true);
    checkNames(library.folders);
    return library;
  } catch {
    throw new SyncError(422, "invalid_library");
  }
}
