export type Folder = { id: string; name: string; parentID: string | null };
export type Meeting = { id: string; name: string; link: string; folderID: string | null };
export type Library = { folders: Folder[]; meetings: Meeting[]; trash: Meeting[] };
export const empty: Library = { folders: [], meetings: [], trash: [] };
export const byteLimit = 10_000_000;

export function key(text: string) {
  return text.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase().trim().replace(/\s+/g, " ");
}

const providers = [
  ["Zoom", "zoom.us", "zoom.com"],
  ["Google Meet", "meet.google.com"],
  ["Microsoft Teams", "teams.microsoft.com", "teams.live.com", "teams.microsoft.us", "teams.cloud.microsoft"],
  ["Webex", "webex.com"],
  ["FaceTime", "facetime.apple.com"],
  ["GoTo Meeting", "gotomeeting.com", "meet.goto.com"],
  ["Jitsi Meet", "meet.jit.si"],
];

export function provider(link: string) {
  try {
    const url = new URL(link);
    if (["facetime:", "facetime-audio:"].includes(url.protocol)) return "FaceTime";
    const host = url.hostname.toLowerCase().replace(/\.$/, "");
    return (
      providers.find(([, ...domains]) => domains.some((d) => host === d || host.endsWith("." + d)))?.[0] ?? "Meeting"
    );
  } catch {
    return "Meeting";
  }
}

export function validLink(link: string) {
  if (!link || /[\s\\\p{Cc}]/u.test(link)) return false;
  try {
    const url = new URL(link);
    if (url.username || url.password) return false;
    if (["facetime:", "facetime-audio:"].includes(url.protocol)) return Boolean(url.host || url.pathname);
    return /^(https?|zoommtg|zoomus|msteams|webex|wbx):\/\/[^/]/i.test(link) && Boolean(url.hostname);
  } catch {
    return false;
  }
}

function record(value: unknown): Record<string, unknown> {
  if (!value || typeof value !== "object" || Array.isArray(value)) throw Error("Expected a record.");
  return value as Record<string, unknown>;
}
function array(value: unknown) {
  if (!Array.isArray(value)) throw Error("Missing a folder or meeting list.");
  return value.map(record);
}
function name(value: unknown) {
  if (typeof value !== "string" || !value.trim()) throw Error("A name is missing.");
  return value.trim();
}
function id(value: unknown) {
  if (typeof value !== "string" || !/^[a-f\d]{8}(-[a-f\d]{4}){3}-[a-f\d]{12}$/i.test(value))
    throw Error("Invalid identifier.");
  return value.toLowerCase();
}
function unique(value: unknown, seen: Set<string>) {
  const identifier = id(value);
  if (seen.has(identifier)) throw Error("Duplicate identifier.");
  seen.add(identifier);
  return identifier;
}

export function readLibrary(text: string, local = false): Library {
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch {
    throw Error("This is not a valid JSON file.");
  }
  const doc = record(parsed);
  if (doc.version !== 1) throw Error("Choose a version 1 Meetings export.");
  const folderIds = new Set<string>(),
    meetingIds = new Set<string>();
  const children = new Map<string | null, Folder[]>();
  const rows = array(doc.folders);
  for (const r of rows) {
    const folder = {
      id: unique(r.id, folderIds),
      name: name(r.name),
      parentID: r.parentID == null ? null : id(r.parentID),
    };
    if (!children.has(folder.parentID)) children.set(folder.parentID, []);
    children.get(folder.parentID)!.push(folder);
  }
  // Process parents first without recursive descent into untrusted imports.
  const folders = [...(children.get(null) ?? [])];
  for (const folder of folders) {
    for (const child of children.get(folder.id) ?? []) folders.push(child);
  }
  if (folders.length !== rows.length) throw Error("A folder has a missing parent or a circular path.");
  function meeting(r: Record<string, unknown>) {
    const folderID = r.folderID == null ? null : id(r.folderID);
    if (folderID && !folderIds.has(folderID)) throw Error("A meeting refers to a missing folder.");
    if (typeof r.link !== "string" || !validLink(r.link)) throw Error("A meeting has an unsupported link.");
    return { id: unique(r.id, meetingIds), name: name(r.name), folderID, link: r.link };
  }
  return { folders, meetings: array(doc.meetings).map(meeting), trash: local ? array(doc.trash).map(meeting) : [] };
}

export function exportLibrary(library: Library) {
  const json = JSON.stringify({ version: 1, folders: library.folders, meetings: library.meetings }, null, 2);
  if (new TextEncoder().encode(json).length > byteLimit) throw Error("The export exceeds the 10 MB transfer limit.");
  return json;
}

const siblingKey = (f: Folder) => (f.parentID ?? "") + "/" + key(f.name);

export function merge(current: Library, incoming: Library) {
  const folders = current.folders.slice();
  const resolved = new Map(folders.map((f) => [f.id, f.id]));
  const siblings = new Map(folders.map((f) => [siblingKey(f), f.id]));
  for (const source of incoming.folders) {
    if (resolved.has(source.id)) continue;
    const folder = { ...source, parentID: source.parentID ? resolved.get(source.parentID)! : null };
    const existing = siblings.get(siblingKey(folder));
    resolved.set(source.id, existing ?? source.id);
    if (!existing) {
      folders.push(folder);
      siblings.set(siblingKey(folder), folder.id);
    }
  }
  const seen = new Set([...current.meetings, ...current.trash].map((m) => m.id));
  const additions = incoming.meetings
    .filter((m) => !seen.has(m.id))
    .map((m) => ({ ...m, folderID: m.folderID ? resolved.get(m.folderID)! : null }));
  return { folders, meetings: [...current.meetings, ...additions], trash: current.trash };
}

export function ancestors(folders: Folder[], start: string | null) {
  const byId = new Map(folders.map((f) => [f.id, f]));
  const path: Folder[] = [];
  const visited = new Set<string>();
  while (start) {
    const f = byId.get(start);
    if (!f || visited.has(start)) throw Error("The folder path is invalid.");
    visited.add(start);
    path.push(f);
    start = f.parentID;
  }
  return path.reverse();
}

export function checkNames(folders: Folder[]) {
  if (new Set(folders.map(siblingKey)).size !== folders.length)
    throw Error("Two folders would have the same name here. Rename one first.");
}

export function saveFolder(library: Library, folder: Folder) {
  if (ancestors(library.folders, folder.parentID).some((f) => f.id === folder.id))
    throw Error("A folder cannot be moved into itself or its subfolders.");
  const folders = library.folders.filter((f) => f.id !== folder.id).concat({ ...folder, name: name(folder.name) });
  checkNames(folders);
  return { ...library, folders };
}

export function deleteFolder(library: Library, folder: Folder) {
  const { id, parentID } = folder;
  const folders = library.folders.filter((f) => f.id !== id).map((f) => (f.parentID === id ? { ...f, parentID } : f));
  checkNames(folders);
  const meetings = library.meetings.map((m) => (m.folderID === id ? { ...m, folderID: parentID } : m));
  return { ...library, folders, meetings };
}

export function saveMeeting(library: Library, meeting: Meeting) {
  if (!validLink(meeting.link)) throw Error("Enter a full meeting link, including the protocol.");
  ancestors(library.folders, meeting.folderID);
  const meetings = library.meetings
    .filter((m) => m.id !== meeting.id)
    .concat({ ...meeting, name: name(meeting.name) });
  return { ...library, meetings };
}

export function moveToTrash(library: Library, meeting: Meeting, restore = false) {
  const from = restore ? "trash" : "meetings";
  const to = restore ? "meetings" : "trash";
  return {
    ...library,
    [from]: library[from].filter((m) => m.id !== meeting.id),
    [to]: [...library[to], { ...meeting, folderID: null }],
  };
}
