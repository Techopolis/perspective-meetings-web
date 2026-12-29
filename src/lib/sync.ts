import type { Folder, Library, Meeting } from "./library.ts";

export type Snapshot = Library & { revision: string };
export type Changes = Library & { deletedFolderIDs: string[] };
export type Operation = {
  deviceID: string;
  operationID: string;
  baseRevision: string;
  changes: Changes;
};

// Only send changed records. Omitting a meeting can never delete it.
export function difference(before: Library, after: Library): Changes {
  const remaining = new Set(after.folders.map((f) => f.id));
  function changed<T extends Folder | Meeting>(initial: T[], next: T[]) {
    const known = new Map(initial.map((item) => [item.id, item]));
    return next.filter((item) => item !== known.get(item.id));
  }
  return {
    folders: changed(before.folders, after.folders),
    meetings: changed(before.meetings, after.meetings),
    trash: changed(before.trash, after.trash),
    deletedFolderIDs: before.folders.filter((f) => !remaining.has(f.id)).map((f) => f.id),
  };
}
