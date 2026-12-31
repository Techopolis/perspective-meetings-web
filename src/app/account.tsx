"use client";

import Link from "next/link";
import { useState } from "react";
import { signOut } from "firebase/auth";
import { Laptop, LogIn, RefreshCw } from "lucide-react";
import { accountProfile } from "../lib/profile";
import type { Account } from "./use-account";
import { Modal } from "./modal";
import { AccountAvatar, ProfileSettings, useMeetingsProfile, type TransferActions } from "./profile-settings";

export function AccountControls({
  account,
  busy,
  refresh,
  transfers,
}: {
  account: Account;
  busy: boolean;
  refresh: () => void;
  transfers?: TransferActions;
}) {
  const { auth, user, loading, unavailable } = account;
  const settings = useMeetingsProfile(user);
  const [open, setOpen] = useState(false);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState("");

  async function logout() {
    if (!auth || sending) return;
    setSending(true);
    setError("");
    try {
      await signOut(auth);
    } catch {
      setError("Could not sign out. Check your connection and try again.");
    } finally {
      setSending(false);
    }
  }

  function transfer(action: () => void) {
    setOpen(false);
    action();
  }

  if (loading) return <span className="device">Opening library…</span>;
  if (!user) {
    return (
      <div className="device">
        <span className="browser-mode">
          <Laptop /> This browser only
        </span>
        {auth && (
          <div className="account-actions" inert={busy}>
            <Link className="account-link" href="/login">
              <LogIn /> Sign in
            </Link>
            <Link href="/signup">Sign up</Link>
          </div>
        )}
        {unavailable && <button onClick={() => window.location.reload()}>Retry sign-in</button>}
      </div>
    );
  }

  const { name } = accountProfile(user, settings.profile);
  if (!user.emailVerified) {
    return (
      <div className="device">
        <Link className="account-link account-button" href="/verify-email">
          <AccountAvatar user={user} />
          <bdi>{name}</bdi> · Verify email
        </Link>
      </div>
    );
  }

  return (
    <div className="device">
      <button disabled={busy} onClick={refresh}>
        <RefreshCw /> Sync now
      </button>
      <button
        className="outline account-button"
        aria-label={name + ", My Techopolis account, profile settings"}
        aria-haspopup="dialog"
        title="Profile settings"
        disabled={busy}
        onClick={() => {
          setError("");
          setOpen(true);
        }}
      >
        <AccountAvatar user={user} settings={settings.profile} />
        <bdi>{name}</bdi>
      </button>
      {open && (
        <Modal
          title="Profile settings"
          close={() => {
            if (!sending) setOpen(false);
          }}
        >
          <ProfileSettings
            user={user}
            settings={settings}
            busy={sending}
            setBusy={setSending}
            logout={logout}
            actions={
              transfers && {
                copyLocal: () => transfer(transfers.copyLocal),
                importFile: () => transfer(transfers.importFile),
                exportFile: () => transfer(transfers.exportFile),
              }
            }
          />
          {error && <p role="alert">{error}</p>}
        </Modal>
      )}
    </div>
  );
}
