"use client";
import { useEffect, useRef, useState } from "react";
import type { User } from "firebase/auth";
import { empty, readLibrary, type Library } from "../lib/library";
import { difference, type Operation, type Snapshot } from "../lib/sync";

const storageKey = "perspective-meetings.v1";
export function browserLibrary() {
  const raw = localStorage.getItem(storageKey);
  return raw === null ? empty : readLibrary(raw, true);
}

async function cloud(user: User, path: string, body?: string) {
  const headers = {
    Authorization: "Bearer " + (await user.getIdToken()),
    "Content-Type": "application/json",
  };
  const response = await fetch("/api/v1/sync/" + path, {
    method: body ? "POST" : "GET",
    headers,
    body,
    cache: "no-store",
    redirect: "error",
    signal: AbortSignal.timeout(15000),
  });
  if (response.status === 401 || response.status === 403)
    throw Error("Sign out and verify your My Techopolis account before syncing.");
  if (response.status === 409)
    throw Error(
      "This library changed on another device. Copy any unsaved edits, close this dialog and choose Sync now.",
    );
  if (response.status === 413)
    throw Error("The cloud limit is 2 MB, 1,000 folders and 5,000 meetings including Trash.");
  if (response.status === 400 || response.status === 422)
    throw Error(
      "Check folder names, meeting links and lengths. Names can have up to 512 characters and links up to 16,384.",
    );
  if (!response.ok) throw Error("Sync is unavailable. Try again in a moment.");
  return response.status === 204 ? null : response.json();
}

export function useLibrary(user: User | null, loading: boolean) {
  const [library, setLibrary] = useState<Library>(empty);
  const [ready, setReady] = useState(false);
  const [problem, setProblem] = useState("");
  const baseline = useRef<string | null>(null);
  const device = useRef("");
  const [revision, setRevision] = useState<string | null>(null);

  function showSnapshot({ revision, folders, meetings, trash }: Snapshot) {
    setLibrary({ folders, meetings, trash });
    setRevision(revision);
    setReady(true);
    setProblem("");
  }

  useEffect(() => {
    if (loading) return;
    if (user) {
      if (!user.emailVerified) {
        setProblem("Select your account name to verify your email or sign out.");
        return;
      }
      let current = true;
      cloud(user, "snapshot")
        .then((snapshot) => {
          if (current) showSnapshot(snapshot);
        })
        .catch(() => {
          if (current) setProblem("Could not open your cloud library. Choose Sync now to retry or sign out.");
        });
      return () => {
        current = false;
      };
    }
    try {
      const raw = localStorage.getItem(storageKey);
      if (raw !== null) setLibrary(readLibrary(raw, true));
      baseline.current = raw;
      setReady(true);
    } catch {
      setProblem(
        "Could not read this library. Check browser storage permissions. Your saved data was left intact.",
      );
    }
    function changed(event: StorageEvent) {
      if (event.key === storageKey || event.key === null)
        setProblem("This library changed in another tab. Reload to see the latest version.");
    }
    window.addEventListener("storage", changed);
    return () => window.removeEventListener("storage", changed);
  }, [user, loading]);

  async function refresh() {
    if (!user) return;
    const snapshot = await cloud(user, revision === null ? "snapshot" : "changes?after=" + revision);
    if (snapshot) showSnapshot(snapshot);
  }

  async function save(next: Library) {
    if (user) {
      if (!ready || revision === null || problem) throw Error("Open your cloud library first.");
      device.current ||= crypto.randomUUID();
      const changes = difference(library, next);
      if (!Object.values(changes).some((items) => items.length)) return;
      const request: Operation = {
        deviceID: device.current,
        operationID: crypto.randomUUID(),
        baseRevision: revision,
        changes,
      };
      const body = JSON.stringify(request);
      // A dropped response may follow a committed transaction. Reuse the same operation ID.
      let receipt;
      try {
        receipt = await cloud(user, "operations", body);
      } catch (e) {
        if (!(e instanceof TypeError || e instanceof DOMException)) throw e;
        receipt = await cloud(user, "operations", body);
      }
      setRevision(receipt.revision);
      setLibrary(next);
      return;
    }
    const raw = JSON.stringify({ version: 1, ...next });
    function commit() {
      if (!ready || problem || baseline.current !== localStorage.getItem(storageKey))
        throw Error("Another tab changed your meetings. Reload before making changes.");
      try {
        localStorage.setItem(storageKey, raw);
      } catch {
        throw Error("Could not save. Check available browser storage and permissions.");
      }
      baseline.current = raw;
      setLibrary(next);
    }
    if (navigator.locks) await navigator.locks.request(storageKey, commit);
    else commit();
  }
  return { library, ready, save, problem, refresh };
}
