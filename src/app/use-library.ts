"use client";
import { useEffect, useRef, useState } from "react";
import { empty, readLibrary, type Library } from "../lib/library";

const storageKey = "perspective-meetings.v1";

export function useLibrary() {
  const [library, setLibrary] = useState<Library>(empty);
  const [ready, setReady] = useState(false);
  const [problem, setProblem] = useState("");
  const baseline = useRef<string | null>(null);

  useEffect(() => {
    try {
      const raw = localStorage.getItem(storageKey);
      if (raw !== null) setLibrary(readLibrary(raw, true));
      baseline.current = raw;
      setReady(true);
    } catch {
      setProblem("Could not read this library. Check browser storage permissions. Your saved data was left intact.");
    }
    function changed(event: StorageEvent) {
      if (event.key === storageKey || event.key === null)
        setProblem("This library changed in another tab. Reload to see the latest version.");
    }
    window.addEventListener("storage", changed);
    return () => window.removeEventListener("storage", changed);
  }, []);

  async function save(next: Library) {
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
  return { library, ready, save, problem };
}
