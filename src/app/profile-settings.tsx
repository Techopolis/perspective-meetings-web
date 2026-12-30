"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import type { User } from "firebase/auth";
import { Camera, Check, Download, Laptop, LogOut, Upload } from "lucide-react";
import { accountProfile, gravatarUrl, jpegPrefix, pictureSize, type MeetingsProfile } from "../lib/profile";
import { countLabel, type Transfer } from "../lib/sync";
import { accountRequest } from "./use-library";

export type TransferActions = {
  copyLocal: () => void;
  importFile: () => void;
  exportFile: () => void;
};

// AccountControls lives under LibraryScreen's UID key, so signing out or
// switching accounts also discards profile data, drafts and pending reads.
function useAccountData<T>(user: User | null, path: string) {
  const [data, setData] = useState<T>();
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    if (!user?.emailVerified) return;
    let active = true;
    setFailed(false);
    accountRequest(user, path)
      .then(async (response) => {
        if (!response.ok) throw Error();
        const data = await response.json();
        if (active) setData(data);
      })
      .catch(() => {
        if (active) setFailed(true);
      });
    return () => {
      active = false;
    };
  }, [user, path, attempt]);

  return { data, setData, failed, retry: () => setAttempt(attempt + 1) };
}

export function useMeetingsProfile(user: User | null) {
  const {
    data: profile,
    setData: setProfile,
    failed,
    retry,
  } = useAccountData<MeetingsProfile>(user, "me/profile");
  return { profile, setProfile, failed, retry };
}

export function AccountAvatar({ user, settings }: { user: User; settings?: MeetingsProfile }) {
  const { avatarEmail, initials } = accountProfile(user, settings);
  const [gravatar, setGravatar] = useState<string>();
  const [failed, setFailed] = useState<string>();
  const picture = settings?.picture;
  const lookup = picture === "gravatar" && !settings?.gravatar ? avatarEmail : "";
  useEffect(() => {
    let active = true;
    setGravatar(undefined);
    if (lookup) {
      gravatarUrl(lookup)
        .then((url) => {
          if (active) setGravatar(url);
        })
        .catch(() => {}); // Initials work without Web Crypto.
    }
    return () => {
      active = false;
    };
  }, [lookup]);
  const src =
    picture?.startsWith(jpegPrefix) || picture?.startsWith("https://")
      ? picture
      : picture === "gravatar" && avatarEmail
        ? (settings?.gravatar ?? gravatar)
        : undefined;
  return (
    <span className="account-avatar" aria-hidden="true">
      {initials}
      {src && src !== failed && (
        <img src={src} alt="" referrerPolicy="no-referrer" onError={() => setFailed(src)} />
      )}
    </span>
  );
}

async function thumbnail(file: File) {
  const bitmap = await createImageBitmap(file);
  try {
    const side = Math.min(bitmap.width, bitmap.height);
    const canvas = document.createElement("canvas");
    canvas.width = canvas.height = pictureSize;
    const ctx = canvas.getContext("2d")!;
    ctx.fillStyle = "#23465a";
    ctx.fillRect(0, 0, pictureSize, pictureSize);
    ctx.drawImage(
      bitmap,
      (bitmap.width - side) / 2,
      (bitmap.height - side) / 2,
      side,
      side,
      0,
      0,
      pictureSize,
      pictureSize,
    );
    return canvas.toDataURL("image/jpeg", 0.92);
  } finally {
    bitmap.close();
  }
}

function ProfileEditor({
  user,
  profile,
  saved,
  onDirty,
  busy,
  setBusy,
}: {
  user: User;
  profile: MeetingsProfile;
  saved: (next: MeetingsProfile) => void;
  onDirty: (dirty: boolean) => void;
  busy: boolean;
  setBusy: (value: boolean) => void;
}) {
  const [name, setName] = useState(profile.fullName ?? "");
  const [jobTitle, setJobTitle] = useState(profile.jobTitle ?? "");
  const [bio, setBio] = useState(profile.bio ?? "");
  const [picture, setPicture] = useState(profile.picture);
  const [error, setError] = useState("");
  const [status, setStatus] = useState("");
  const fileInput = useRef<HTMLInputElement>(null);
  const choose = useRef<HTMLButtonElement>(null);
  const base = accountProfile(user);
  const fullName = name.trim() || null;
  const custom = picture.startsWith(jpegPrefix) || picture.startsWith("https://");
  const dirty =
    fullName !== profile.fullName ||
    picture !== profile.picture ||
    (jobTitle.trim() || null) !== profile.jobTitle ||
    (bio.trim() || null) !== profile.bio;
  useEffect(() => onDirty(dirty), [dirty, onDirty]);

  function changePicture(next: string) {
    setPicture(next);
    setError("");
    setStatus(
      next === profile.picture
        ? "Original picture restored."
        : "Picture preview updated. Save changes to apply it.",
    );
  }
  async function selectPicture(file: File) {
    if (!["image/jpeg", "image/png", "image/webp"].includes(file.type) || file.size > 5_000_000) {
      setStatus("");
      setError("Choose a JPEG, PNG or WebP picture of 5 MB or less.");
      return;
    }
    setBusy(true);
    setStatus("Preparing preview...");
    setError("");
    try {
      changePicture(await thumbnail(file));
    } catch {
      setStatus("");
      setError("Could not read that picture. Choose another image.");
    } finally {
      setBusy(false);
      choose.current?.focus();
    }
  }
  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy || !dirty) return;
    setBusy(true);
    setError("");
    setStatus("Saving profile...");
    try {
      const response = await accountRequest(
        user,
        "me/profile",
        "PATCH",
        JSON.stringify({
          fullName: fullName === profile.fullName ? undefined : fullName,
          jobTitle: (jobTitle.trim() || null) === profile.jobTitle ? undefined : jobTitle.trim() || null,
          bio: (bio.trim() || null) === profile.bio ? undefined : bio.trim() || null,
          picture: picture === profile.picture ? undefined : picture,
        }),
      );
      if (response.status === 409) {
        setStatus("");
        setError("Your shared profile changed. Copy your edits and reload before saving.");
        return;
      }
      if (response.status === 400 || response.status === 413) {
        setStatus("");
        setError("Check the name and picture format, then save again.");
        return;
      }
      if (!response.ok) throw Error();
      const next: MeetingsProfile = await response.json();
      saved(next);
      setName(next.fullName ?? "");
      setPicture(next.picture);
      setJobTitle(next.jobTitle ?? "");
      setBio(next.bio ?? "");
      setStatus("Profile saved.");
    } catch {
      setStatus("");
      setError("Could not save your profile. Check your connection and try again.");
    } finally {
      setBusy(false);
    }
  }
  return (
    <form onSubmit={save}>
      <p className="shared-profile-note">
        This My Techopolis profile is shared across apps. Your name, picture and bio also appear on any
        Techopolis blog posts you author.
      </p>
      <div className="picture-row">
        <AccountAvatar user={user} settings={{ ...profile, fullName, picture }} />
        <div>
          <h3>Profile picture</h3>
          <div className="tools">
            <input
              ref={fileInput}
              type="file"
              hidden
              aria-label="Profile picture file"
              accept="image/jpeg,image/png,image/webp"
              onChange={(event) => {
                const file = event.target.files?.[0];
                event.target.value = "";
                if (file) void selectPicture(file);
              }}
            />
            <button
              type="button"
              ref={choose}
              className="outline"
              aria-describedby="picture-hint"
              aria-disabled={busy}
              onClick={() => !busy && fileInput.current?.click()}
            >
              <Camera /> {custom ? "Change picture" : "Choose picture"}
            </button>
            {custom && (
              <button
                type="button"
                className="danger"
                disabled={busy}
                onClick={() => {
                  changePicture("initials");
                  choose.current?.focus();
                }}
              >
                Remove picture
              </button>
            )}
          </div>
          <small id="picture-hint">JPEG, PNG or WebP up to 5 MB. Cropped to a square.</small>
        </div>
      </div>
      {!custom && base.avatarEmail && (
        <label className="gravatar">
          <input
            type="checkbox"
            aria-labelledby="gravatar-label"
            checked={picture === "gravatar"}
            disabled={busy}
            onChange={(event) => changePicture(event.target.checked ? "gravatar" : "initials")}
            aria-describedby="gravatar-hint"
          />
          <span>
            <span id="gravatar-label">Use Gravatar instead of initials</span>
            <small id="gravatar-hint">
              Gravatar receives a hash of your selected email and your IP address.
            </small>
          </span>
        </label>
      )}
      <label>
        <span id="name-label">Full name</span>
        <input
          type="text"
          aria-labelledby="name-label"
          autoComplete="name"
          maxLength={120}
          required
          placeholder="Your name"
          value={name}
          pattern="[^@]+"
          title="Enter a name without an @ sign."
          readOnly={busy}
          aria-describedby="name-hint"
          onChange={(event) => {
            setName(event.target.value);
            setStatus("");
            setError("");
          }}
        />
        <small id="name-hint">Up to 120 characters.</small>
      </label>
      <label>
        Job title
        <input
          type="text"
          autoComplete="organization-title"
          maxLength={120}
          readOnly={busy}
          value={jobTitle}
          onChange={(event) => {
            setJobTitle(event.target.value);
            setStatus("");
            setError("");
          }}
        />
      </label>
      <label>
        Bio
        <textarea
          rows={3}
          maxLength={500}
          readOnly={busy}
          value={bio}
          aria-describedby="bio-hint"
          onChange={(event) => {
            setBio(event.target.value);
            setStatus("");
            setError("");
          }}
        />
      </label>
      <small id="bio-hint">Up to 500 characters.</small>
      {error && <p role="alert">{error}</p>}
      <div className="actions">
        <span role="status">{status}</span>
        <button className="primary" type="submit" aria-disabled={!dirty || busy}>
          <Check /> Save changes
        </button>
      </div>
    </form>
  );
}

function TransferHistory({ user, actions }: { user: User; actions?: TransferActions }) {
  const { data: history, failed, retry } = useAccountData<Transfer[]>(user, "me/transfers");
  return (
    <>
      {actions ? (
        <div className="tools transfer-actions">
          <button className="outline" onClick={actions.importFile}>
            <Upload /> Import file
          </button>
          <button className="outline" onClick={actions.exportFile}>
            <Download /> Export file
          </button>
          <button className="outline" onClick={actions.copyLocal}>
            <Laptop /> Import from this browser
          </button>
        </div>
      ) : (
        <p>Open your cloud library to import or export meetings.</p>
      )}
      <h3>Recent activity</h3>
      <p>
        Your last 20 recorded web transfers. Check your browser’s downloads to confirm you saved a prepared
        export.
      </p>
      {failed ? (
        <p role="alert">
          Could not load your transfer history. <button onClick={retry}>Try again</button>
        </p>
      ) : !history ? (
        <p role="status">Loading transfers...</p>
      ) : history.length === 0 ? (
        <p role="status">No imports or exports recorded yet.</p>
      ) : (
        <ul role="list" aria-label="Recent transfers">
          {history.map((item, index) => {
            const exporting = item.source === "export";
            const date = new Date(item.at);
            return (
              <li key={index} className="transfer">
                <span className="symbol">{exporting ? <Download /> : <Upload />}</span>
                <div>
                  <strong>
                    {exporting ? "JSON export" : item.source === "file" ? "JSON import" : "Browser import"}
                  </strong>
                  <small>
                    {countLabel(item.meetings, "meeting")}, {countLabel(item.folders, "folder")}
                    {"skipped" in item &&
                      item.skipped > 0 &&
                      ", " + countLabel(item.skipped, "meeting") + " skipped"}
                  </small>
                  <small>
                    <time dateTime={item.at}>
                      {date.toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" })}
                    </time>
                  </small>
                </div>
                <span className="transfer-result">
                  {exporting ? "Prepared" : item.meetings || item.folders ? "Imported" : "No changes"}
                </span>
              </li>
            );
          })}
        </ul>
      )}
    </>
  );
}

export function ProfileSettings({
  user,
  settings,
  actions,
  busy,
  setBusy,
  logout,
}: {
  user: User;
  settings: ReturnType<typeof useMeetingsProfile>;
  actions?: TransferActions;
  busy: boolean;
  setBusy: (value: boolean) => void;
  logout: () => void;
}) {
  const [tab, setTab] = useState(0);
  const [dirty, setDirty] = useState(false);
  const tabs = useRef<HTMLDivElement>(null);
  return (
    <div className="settings">
      <div className="signed-in">
        <div>
          <bdi>{user.email}</bdi>
          <small>Verified My Techopolis account</small>
        </div>
        <button disabled={busy} onClick={logout}>
          <LogOut /> Sign out
        </button>
      </div>
      <div role="tablist" aria-label="Profile settings" ref={tabs}>
        {["Profile", "Imports and exports"].map((label, i) => (
          <button
            key={label}
            id={"tab-" + i}
            role="tab"
            aria-selected={tab === i}
            aria-controls={"panel-" + i}
            tabIndex={tab === i ? 0 : -1}
            onClick={() => setTab(i)}
            onKeyDown={(event) => {
              if (!["ArrowLeft", "ArrowRight", "Home", "End"].includes(event.key)) return;
              event.preventDefault();
              const next = event.key === "Home" ? 0 : event.key === "End" ? 1 : 1 - tab;
              setTab(next);
              tabs.current?.querySelectorAll("button")[next].focus();
            }}
          >
            {label}
          </button>
        ))}
      </div>
      <div role="tabpanel" id="panel-0" aria-labelledby="tab-0" hidden={tab !== 0}>
        {settings.failed ? (
          <p role="alert">
            Could not load your profile. <button onClick={settings.retry}>Try again</button>
          </p>
        ) : settings.profile ? (
          <ProfileEditor
            user={user}
            profile={settings.profile}
            saved={settings.setProfile}
            onDirty={setDirty}
            busy={busy}
            setBusy={setBusy}
          />
        ) : (
          <p role="status">Loading your profile...</p>
        )}
      </div>
      <div role="tabpanel" id="panel-1" aria-labelledby="tab-1" hidden={tab !== 1} tabIndex={0}>
        {dirty && (
          <p role="status">
            Starting a transfer will close settings. Return to Profile to save your changes first.
          </p>
        )}
        {tab === 1 && <TransferHistory user={user} actions={busy ? undefined : actions} />}
      </div>
    </div>
  );
}
