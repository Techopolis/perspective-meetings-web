"use client";

import { useMemo, useRef, useState, type FormEvent } from "react";
import {
  ArrowRight,
  ArrowUpRight,
  Check,
  ChevronRight,
  CircleHelp,
  Download,
  Folder as FolderIcon,
  FolderPlus,
  Laptop,
  Menu,
  Monitor,
  Pencil,
  Plus,
  RotateCcw,
  Search,
  Smartphone,
  Trash2,
  Upload,
  Video,
  X,
} from "lucide-react";
import {
  ancestors,
  byteLimit,
  deleteFolder,
  exportLibrary,
  key,
  merge,
  moveToTrash,
  provider,
  readLibrary,
  saveFolder,
  saveMeeting,
  type Folder,
  type Library,
  type Meeting,
} from "../lib/library";
import { Modal } from "./modal";
import { AccountControls } from "./account";
import { useAccount, type Account } from "./use-account";
import { browserLibrary, reportTransfer, useLibrary } from "./use-library";
import { countLabel, type ImportInfo } from "../lib/sync";

type Panel =
  | { kind: "Add meeting" | "Edit meeting" | "Meeting details" | "Move to Trash"; meeting?: Meeting }
  | { kind: "New folder" | "Edit folder" | "Delete folder"; folder?: Folder }
  | ({ kind: "Import meetings"; next: Library } & ImportInfo)
  | { kind: "Export meetings" | "Help" };

function message(error: unknown) {
  return error instanceof Error ? error.message : "Could not complete the action.";
}

function join(link: string) {
  window.open(link, "_blank", "noopener,noreferrer");
}

function AppDownloads() {
  const appStore = "https://apps.apple.com/us/app/perspective-meetings/id6482987795";
  return (
    <section className="downloads" aria-labelledby="downloads-title">
      <h2 id="downloads-title">Download Perspective Meetings</h2>
      <a href={appStore} aria-label="iOS download for Perspective Meetings on the App Store">
        <Smartphone /> iOS <ArrowUpRight />
      </a>
      <a
        href={appStore + "?platform=mac"}
        aria-label="Mac download for Perspective Meetings on the Mac App Store"
      >
        <Laptop /> Mac <ArrowUpRight />
      </a>
      <a
        href="https://github.com/Community-Access/perspective-meetings-windows/releases/latest"
        aria-label="Windows download for Perspective Meetings from Community Access on GitHub"
      >
        <Monitor /> Windows <ArrowUpRight />
      </a>
    </section>
  );
}

export default function Home() {
  const account = useAccount();
  return <LibraryScreen key={account.user ? "cloud-" + account.user.uid : "browser"} account={account} />;
}

function LibraryScreen({ account }: { account: Account }) {
  const { user } = account;
  const { library, ready, problem, save, refresh } = useLibrary(user, account.loading);
  const [location, setLocation] = useState("all");
  const [query, setQuery] = useState("");
  const [panel, setPanel] = useState<Panel | null>(null);
  const [error, setError] = useState("");
  const [status, setStatus] = useState("");
  const [busy, setBusy] = useState(false);
  const [navigation, setNavigation] = useState(false);
  const [reveal, setReveal] = useState(false);
  const importer = useRef<HTMLInputElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const folder = library.folders.find((f) => f.id === location);
  const trash = location === "trash";
  const title = folder?.name ?? (trash ? "Trash" : "All Meetings");
  const selected = panel && "meeting" in panel ? panel.meeting : undefined;
  const editingFolder = panel && "folder" in panel ? panel.folder : undefined;
  const paths = useMemo(() => {
    const map = new Map(library.folders.map((f) => [f.id, f]));
    const paths = new Map<string, string>();
    for (const folder of library.folders) {
      const parts: Folder[] = [];
      let cursor: Folder | undefined = folder;
      while (cursor && !paths.has(cursor.id)) {
        parts.push(cursor);
        cursor = cursor.parentID ? map.get(cursor.parentID) : undefined;
      }
      let path = cursor ? paths.get(cursor.id)! : "";
      for (const item of parts.reverse()) {
        path = path ? path + " / " + item.name : item.name;
        paths.set(item.id, path);
      }
    }
    return paths;
  }, [library.folders]);
  const path = (id: string | null) => (id ? (paths.get(id) ?? "Top level") : "Top level");
  const folders = [...library.folders].sort((a, b) => path(a.id).localeCompare(path(b.id)));
  const meetings = (trash ? library.trash : library.meetings)
    .filter((m) => !folder || m.folderID === folder.id)
    .filter((m) => key([m.name, provider(m.link), path(m.folderID)].join(" ")).includes(key(query)))
    .sort((a, b) => a.name.localeCompare(b.name) || path(a.folderID).localeCompare(path(b.folderID)));
  const disabled = !ready || busy || !!problem;

  function focusList() {
    requestAnimationFrame(() => heading.current?.focus());
  }
  function navigate(id: string) {
    setLocation(id);
    setQuery("");
    setNavigation(false);
    setError("");
    setStatus("");
    focusList();
  }
  function show(next: Panel | null) {
    setPanel(next);
    setError("");
    setStatus("");
    setReveal(false);
  }
  async function change(next: Library, confirmation: string, target = location, importInfo?: ImportInfo) {
    setBusy(true);
    try {
      const warning = await save(next, importInfo);
      show(null);
      navigate(target);
      setStatus(confirmation + (warning ?? ""));
    } catch (e) {
      setError(message(e));
    } finally {
      setBusy(false);
    }
  }
  async function sync() {
    setBusy(true);
    setError("");
    setStatus("");
    try {
      await refresh();
      setStatus("Cloud library up to date.");
    } catch (e) {
      setError(message(e));
    } finally {
      setBusy(false);
    }
  }
  function preview(incoming: Library, source: ImportInfo["source"]) {
    const next = merge(library, incoming);
    show({
      kind: "Import meetings",
      source,
      next,
      skipped: incoming.meetings.length - next.meetings.length + library.meetings.length,
    });
  }
  function copyLocal() {
    try {
      const incoming = browserLibrary();
      if (!incoming.meetings.length && !incoming.folders.length) {
        setStatus("This browser has no meetings or folders to import.");
        return;
      }
      preview(incoming, "browser");
    } catch {
      setError("Could not open this browser’s library. Check site data permissions.");
    }
  }
  async function load(file: File) {
    setBusy(true);
    setError("");
    setStatus("");
    try {
      if (file.size > byteLimit) throw Error("Choose a JSON file of 10 MB or less.");
      const text = new TextDecoder("utf-8", { fatal: true }).decode(await file.arrayBuffer());
      preview(readLibrary(text), "file");
    } catch (e) {
      setError("Import failed. " + message(e));
    } finally {
      setBusy(false);
    }
  }
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!panel || busy) return;
    const data = new FormData(event.currentTarget);
    const name = String(data.get("name") ?? "").trim();
    const destination = String(data.get("folder") ?? "") || null;
    try {
      switch (panel.kind) {
        case "New folder":
        case "Edit folder": {
          const item = { id: editingFolder?.id ?? crypto.randomUUID(), name, parentID: destination };
          return void change(saveFolder(library, item), "Folder saved.", item.id);
        }
        case "Delete folder":
          if (editingFolder)
            void change(
              deleteFolder(library, editingFolder),
              "Folder deleted.",
              editingFolder.parentID ?? "all",
            );
          break;
        case "Add meeting":
        case "Edit meeting": {
          const item = {
            id: selected?.id ?? crypto.randomUUID(),
            name,
            folderID: destination,
            link: String(data.get("link")).trim(),
          };
          return void change(
            saveMeeting(library, item),
            "Meeting saved.",
            folder && destination ? destination : "all",
          );
        }
        case "Move to Trash":
          if (selected) void change(moveToTrash(library, selected), "Meeting moved to Trash.");
          break;
        case "Import meetings":
          void change(panel.next, "Import complete.", "all", {
            source: panel.source,
            skipped: panel.skipped,
          });
          break;
        case "Export meetings": {
          const blob = new Blob([exportLibrary(library)], { type: "application/json" });
          const a = document.createElement("a");
          a.href = URL.createObjectURL(blob);
          a.download = "perspective-meetings.json";
          a.click();
          setTimeout(() => URL.revokeObjectURL(a.href), 30000);
          let warning = "";
          if (user) {
            setBusy(true);
            warning = await reportTransfer(user, {
              source: "export",
              meetings: library.meetings.length,
              folders: library.folders.length,
            });
            setBusy(false);
          }
          show(null);
          setStatus("Export prepared." + warning);
          break;
        }
      }
    } catch (e) {
      setError(message(e));
    }
  }

  const meetingEditor = panel?.kind === "Add meeting" || panel?.kind === "Edit meeting";
  const folderEditor = panel?.kind === "New folder" || panel?.kind === "Edit folder";
  const destructive = panel?.kind === "Move to Trash" || panel?.kind === "Delete folder";
  const currentParent = editingFolder ? editingFolder.parentID : selected ? selected.folderID : folder?.id;
  const importButton = (
    <button disabled={disabled} onClick={() => importer.current?.click()}>
      <Upload />
      Import
    </button>
  );
  return (
    <>
      <a className="skip" href="#main">
        Skip to meetings
      </a>
      <header>
        <div className="brand">Perspective Meetings</div>
        <div className="tools">
          <input
            type="file"
            accept=".json,application/json"
            hidden
            ref={importer}
            onChange={(e) => {
              const file = e.currentTarget.files?.[0];
              e.currentTarget.value = "";
              if (file) void load(file);
            }}
          />
          {importButton}
          <button disabled={disabled} onClick={() => show({ kind: "Export meetings" })}>
            <Download />
            Export
          </button>
          <button disabled={busy || account.loading} onClick={() => show({ kind: "Help" })}>
            <CircleHelp />
            Help
          </button>
        </div>
        <AccountControls
          account={account}
          busy={busy}
          refresh={sync}
          transfers={
            disabled
              ? undefined
              : {
                  copyLocal,
                  importFile: () => importer.current?.click(),
                  exportFile: () => show({ kind: "Export meetings" }),
                }
          }
        />
      </header>
      {!account.loading && !user && <AppDownloads />}
      <div className="workspace">
        <button
          className="mobile"
          aria-controls="locations"
          aria-expanded={navigation}
          onClick={() => setNavigation(!navigation)}
        >
          <Menu />
          Folders
        </button>
        <nav id="locations" className={navigation ? "open" : ""} aria-label="Meeting library">
          <button aria-current={location === "all" ? "page" : undefined} onClick={() => navigate("all")}>
            <Video />
            All Meetings<span className="count">{library.meetings.length}</span>
          </button>
          <div className="bar">
            <h2>Folders</h2>
            {folders.length > 0 && (
              <button
                disabled={disabled}
                className="icon"
                aria-label="New folder"
                title="New folder"
                onClick={() => show({ kind: "New folder" })}
              >
                <FolderPlus />
              </button>
            )}
          </div>
          {folders.map((f) => (
            <button
              key={f.id}
              aria-current={f.id === location ? "page" : undefined}
              onClick={() => navigate(f.id)}
            >
              <FolderIcon />
              <span>{path(f.id)}</span>
            </button>
          ))}
          {!folders.length && (
            <button className="create" disabled={disabled} onClick={() => show({ kind: "New folder" })}>
              <Plus />
              New folder
            </button>
          )}
          <div className="trash">
            <button aria-current={trash ? "page" : undefined} onClick={() => navigate("trash")}>
              <Trash2 />
              Trash<span className="count">{library.trash.length}</span>
            </button>
          </div>
        </nav>
        <main id="main" tabIndex={-1}>
          {folder && (
            <div className="breadcrumbs">
              <button onClick={() => navigate("all")}>All Meetings</button>
              {ancestors(library.folders, folder.parentID).map((f) => (
                <button key={f.id} onClick={() => navigate(f.id)}>
                  <ChevronRight />
                  {f.name}
                </button>
              ))}
            </div>
          )}
          <div className="bar">
            <h1 ref={heading} tabIndex={-1}>
              {title}
            </h1>
            {!trash && (
              <button className="primary" disabled={disabled} onClick={() => show({ kind: "Add meeting" })}>
                <Plus />
                Add meeting
              </button>
            )}
          </div>
          {folder && (
            <div className="tools local">
              <button disabled={disabled} onClick={() => show({ kind: "Edit folder", folder })}>
                <Pencil />
                Edit folder
              </button>
              <button disabled={disabled} onClick={() => show({ kind: "New folder" })}>
                <FolderPlus />
                New subfolder
              </button>
              <button disabled={disabled} onClick={() => show({ kind: "Delete folder", folder })}>
                <Trash2 />
                Delete folder
              </button>
            </div>
          )}
          <label className="search">
            <Search />
            <input
              type="search"
              aria-label={"Search " + title}
              placeholder={trash ? "Search Trash" : "Search by meeting, provider or folder"}
              value={query}
              onChange={(e) => {
                setQuery(e.target.value);
                setStatus("");
              }}
            />
            {query && (
              <button aria-label="Clear search" onClick={() => setQuery("")}>
                <X />
              </button>
            )}
          </label>
          {problem && (
            <p role="alert">
              {problem} <button onClick={() => window.location.reload()}>Reload</button>
            </p>
          )}
          <p role="status">
            {!panel &&
              (status || (query && meetings.length + (meetings.length === 1 ? " result" : " results")))}
          </p>
          {!panel && error && <p role="alert">{error}</p>}
          {!ready && !problem && <p role="status">Opening your library...</p>}
          {ready && !meetings.length && (
            <section className="empty">
              <div className="symbol">{query ? <Search /> : trash ? <Trash2 /> : <Video />}</div>
              <h2>
                {query
                  ? "No matching meetings"
                  : trash
                    ? "Trash is empty"
                    : folder
                      ? "No meetings in this folder"
                      : "Save your first meeting"}
              </h2>
              <p>
                {query
                  ? "Try a different search."
                  : trash
                    ? "Deleted meetings will appear here."
                    : user && !folder
                      ? "Your My Techopolis library is empty. To bring over existing meetings, export them to JSON in the Apple or Windows app, then import the file here."
                      : "Add a link or import a Perspective Meetings JSON file from Apple or Windows."}
              </p>
              {!query && !trash && (
                <button className="outline" disabled={disabled} onClick={() => importer.current?.click()}>
                  <Upload />
                  Import meetings
                </button>
              )}
            </section>
          )}
          <ul>
            {meetings.map((m) => (
              <li key={m.id}>
                <button
                  className="row"
                  disabled={busy}
                  onClick={() => show({ kind: "Meeting details", meeting: m })}
                >
                  <span className="symbol" data-app={provider(m.link)}>
                    <Video />
                  </span>
                  <span>
                    <strong>{m.name}</strong>
                    <small>
                      {provider(m.link)}
                      {!trash && " · " + path(m.folderID)}
                    </small>
                  </span>
                </button>
                {trash ? (
                  <button
                    className="outline"
                    disabled={disabled}
                    aria-label={"Restore " + m.name}
                    onClick={() => change(moveToTrash(library, m, true), "Restored to the top level.", "all")}
                  >
                    <RotateCcw />
                    Restore
                  </button>
                ) : (
                  <button
                    className="outline"
                    aria-label={"Join " + m.name + " in " + path(m.folderID)}
                    disabled={!!problem}
                    onClick={() => join(m.link)}
                  >
                    Join
                    <ArrowRight />
                  </button>
                )}
              </li>
            ))}
          </ul>
        </main>
      </div>
      <footer>
        {user
          ? "My Techopolis cloud library. Sign out on shared devices."
          : "Meetings stay in this browser. Export a copy before clearing site data."}
        <a href="https://github.com/Techopolis/perspective-meetings-web" rel="noreferrer" target="_blank">
          View on GitHub
        </a>
      </footer>
      {panel && (
        <Modal
          key={panel.kind}
          title={panel.kind}
          close={() => {
            if (!busy) show(null);
          }}
        >
          {panel.kind === "Help" ? (
            <>
              <h3>Save and join</h3>
              <p>
                Choose Add meeting and paste a full meeting link. Select a name for details. Only Join opens
                the meeting. Use Copy link if the app does not open.
              </p>
              <h3>Bring your meetings</h3>
              <p>
                Export your meetings to JSON in the Apple or Windows app, then choose Import here. Review the
                counts before adding anything. Existing meetings keep their names and locations.
              </p>
              <h3>Privacy and storage</h3>
              <p>
                {user
                  ? "Changes save online, including full meeting links and passcodes. Choose Sync now to get the latest library. To copy local meetings, select your account name, Imports and exports, then Import from this browser. Your browser copy stays intact."
                  : "Anyone using this browser profile can read local meetings. Clearing site data removes them. Signing in opens a separate cloud library."}{" "}
                Keep exports private.
              </p>
              {user && (
                <p>
                  Select your account name to edit your shared My Techopolis profile or review recent
                  transfers. You can upload a picture, use initials or look up a Gravatar with a hash of your
                  verified email. Apple private relay addresses are skipped.
                </p>
              )}
              <button className="primary" onClick={() => show(null)}>
                Done
              </button>
            </>
          ) : panel.kind === "Meeting details" && selected ? (
            <>
              <h3>{selected.name}</h3>
              <p>
                {provider(selected.link)} · {trash ? "Trash" : path(selected.folderID)}
              </p>
              {reveal && <p className="link">{selected.link}</p>}
              <div className="tools">
                <button onClick={() => setReveal(!reveal)}>{reveal ? "Hide link" : "Show full link"}</button>
                <button
                  onClick={async () => {
                    try {
                      await navigator.clipboard.writeText(selected.link);
                      setStatus("Link copied.");
                    } catch {
                      setError("Show the full link and copy it manually.");
                    }
                  }}
                >
                  Copy link
                </button>
              </div>
              <p role="status">{status}</p>
              <div className="actions">
                {trash ? (
                  <button
                    className="primary"
                    disabled={disabled}
                    onClick={() =>
                      change(moveToTrash(library, selected, true), "Restored to the top level.", "all")
                    }
                  >
                    Restore
                  </button>
                ) : (
                  <>
                    <button
                      className="danger"
                      disabled={disabled}
                      onClick={() => show({ kind: "Move to Trash", meeting: selected })}
                    >
                      Move to Trash
                    </button>
                    <button
                      disabled={disabled}
                      onClick={() => show({ kind: "Edit meeting", meeting: selected })}
                    >
                      Edit
                    </button>
                    <button className="primary" disabled={!!problem} onClick={() => join(selected.link)}>
                      Join
                    </button>
                  </>
                )}
              </div>
            </>
          ) : (
            <form onSubmit={submit}>
              {(meetingEditor || folderEditor) && (
                <>
                  <label>
                    {meetingEditor ? "Meeting name" : "Folder name"}
                    <input
                      name="name"
                      required
                      autoComplete="off"
                      defaultValue={selected?.name ?? editingFolder?.name}
                    />
                  </label>
                  {meetingEditor && (
                    <label>
                      Meeting link
                      <input
                        type="text"
                        name="link"
                        required
                        autoComplete="off"
                        spellCheck={false}
                        autoCapitalize="none"
                        placeholder="https://"
                        defaultValue={selected?.link}
                      />
                    </label>
                  )}
                  <label>
                    {meetingEditor ? "Folder" : "Parent folder"}
                    <select name="folder" defaultValue={currentParent ?? ""}>
                      <option value="">Top level</option>
                      {folders
                        .filter((f) => f.id !== editingFolder?.id)
                        .map((f) => (
                          <option key={f.id} value={f.id}>
                            {path(f.id)}
                          </option>
                        ))}
                    </select>
                  </label>
                </>
              )}
              {panel.kind === "Delete folder" && (
                <p>Delete {editingFolder?.name}? Meetings and subfolders will move up one level.</p>
              )}
              {panel.kind === "Move to Trash" && (
                <p>Move {selected?.name} to Trash? You can restore it to the top level later.</p>
              )}
              {panel.kind === "Import meetings" && (
                <p>
                  Add {countLabel(panel.next.meetings.length - library.meetings.length, "meeting")} and{" "}
                  {countLabel(panel.next.folders.length - library.folders.length, "folder")} to{" "}
                  {user ? "your My Techopolis library" : "this browser"}? Skipping{" "}
                  {countLabel(panel.skipped, "meeting")} already in your library, including matches in Trash.
                </p>
              )}
              {panel.kind === "Export meetings" && (
                <p>
                  This unencrypted JSON file includes active meetings and folders, including full links and
                  any passcodes. Trash is excluded. Keep the file private.
                </p>
              )}
              {busy && panel.kind === "Export meetings" && (
                <p role="status">Export prepared. Saving history...</p>
              )}
              {busy && panel.kind === "Import meetings" && <p role="status">Importing...</p>}
              <div className="actions">
                <button type="button" disabled={busy} onClick={() => show(null)}>
                  Cancel
                </button>
                <button
                  className={destructive ? "danger outline" : "primary"}
                  disabled={disabled}
                  type="submit"
                >
                  {meetingEditor || folderEditor ? (
                    <>
                      <Check />
                      Save
                    </>
                  ) : (
                    panel.kind
                  )}
                </button>
              </div>
            </form>
          )}
          {error && <p role="alert">{error}</p>}
        </Modal>
      )}
    </>
  );
}
