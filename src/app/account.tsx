"use client";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { getApps, initializeApp } from "firebase/app";
import {
  browserSessionPersistence,
  createUserWithEmailAndPassword,
  initializeAuth,
  onAuthStateChanged,
  sendEmailVerification,
  sendPasswordResetEmail,
  signInWithEmailAndPassword,
  signOut,
  type Auth,
  type User,
} from "firebase/auth";
import { Cloud, Laptop, LogIn, RefreshCw } from "lucide-react";
import { Modal } from "./modal";

export function useAccount() {
  const [auth, setAuth] = useState<Auth | null>(null);
  const [user, setUser] = useState<User | null>(null);
  const [loading, setLoading] = useState(true);
  const [unavailable, setUnavailable] = useState(false);

  useEffect(() => {
    let active = true;
    let unsubscribe: (() => void) | undefined;
    async function start() {
      const response = await fetch("/api/v1/auth/config", {
        cache: "no-store",
        signal: AbortSignal.timeout(8000),
      });
      if (!response.ok) throw Error();
      const { firebase } = await response.json();
      if (!active) return;
      if (!firebase) return setLoading(false);
      const app = getApps()[0] ?? initializeApp(firebase);
      const instance = initializeAuth(app, { persistence: browserSessionPersistence });
      setAuth(instance);
      unsubscribe = onAuthStateChanged(instance, (current) => {
        if (!active) return;
        setUser(current);
        setLoading(false);
      });
    }
    start().catch(() => {
      if (active) {
        setUnavailable(true);
        setLoading(false);
      }
    });
    return () => {
      active = false;
      unsubscribe?.();
    };
  }, []);
  return { user, auth, loading, unavailable };
}
export type Account = ReturnType<typeof useAccount>;

function authProblem(e: unknown) {
  const code = (e as { code?: string })?.code;
  if (code === "auth/network-request-failed") return "Check your connection and try again.";
  if (code === "auth/too-many-requests") return "Too many attempts. Please wait a few minutes.";
  if (code === "auth/weak-password" || code === "auth/password-does-not-meet-requirements")
    return "Choose a longer password with upper and lower case letters, numbers and symbols.";
  if (code === "auth/email-already-in-use") return "Try signing in or resetting your My Techopolis password.";
  if (code === "auth/invalid-email") return "Enter a valid email address.";
  if (code === "auth/multi-factor-auth-required")
    return "This account needs a second sign-in step that Meetings does not yet support.";
  return "Could not complete the request. Check your My Techopolis email and password or try again later.";
}

export function AccountControls({
  account,
  busy,
  refresh,
  copyLocal,
}: {
  account: Account;
  busy: boolean;
  refresh: () => void;
  copyLocal?: () => void;
}) {
  const { auth, user, loading, unavailable } = account;
  const [open, setOpen] = useState(!!user && !user.emailVerified);
  const emailField = useRef<HTMLInputElement>(null);
  const [mode, setMode] = useState<"Sign in" | "Create account" | "Reset password">("Sign in");
  const [sending, setSending] = useState(false);
  const [error, setError] = useState("");
  const [status, setStatus] = useState("");

  useEffect(() => {
    if (open) emailField.current?.focus();
  }, [mode, open]);
  function choose(next: typeof mode) {
    setMode(next);
    setError("");
    setStatus("");
  }
  async function perform(action: () => Promise<void>) {
    if (sending) return;
    setSending(true);
    setError("");
    setStatus("");
    try {
      await action();
    } catch (e) {
      setError(authProblem(e));
    } finally {
      setSending(false);
    }
  }
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    const email = String(data.get("email")).trim();
    const password = String(data.get("password"));
    if (!auth) return;
    void perform(async () => {
      if (mode === "Reset password") {
        await sendPasswordResetEmail(auth, email);
        choose("Sign in");
        setStatus("If your account supports password reset, check your inbox for a link.");
        return;
      }
      const login = mode === "Sign in" ? signInWithEmailAndPassword : createUserWithEmailAndPassword;
      await login(auth, email, password);
      setOpen(false);
    });
  }

  if (loading) return <span className="device">Opening library…</span>;
  return (
    <div className="device">
      {user ? (
        <>
          {user.emailVerified && (
            <button disabled={busy} onClick={refresh}>
              <RefreshCw />
              Sync now
            </button>
          )}
          <button
            className="outline"
            disabled={busy}
            onClick={() => {
              choose("Sign in");
              setOpen(true);
            }}
          >
            <Cloud />
            My Techopolis
          </button>
        </>
      ) : (
        <>
          <Laptop />
          This browser only
          {auth && (
            <button
              className="outline"
              disabled={busy}
              onClick={() => {
                choose("Sign in");
                setOpen(true);
              }}
            >
              <LogIn />
              Sign in
            </button>
          )}
          {unavailable && <button onClick={() => window.location.reload()}>Retry sign-in</button>}
        </>
      )}
      {open && auth && (
        <Modal
          title={
            user
              ? "My Techopolis"
              : mode === "Create account"
                ? "Create a My Techopolis account"
                : mode === "Reset password"
                  ? "Reset My Techopolis password"
                  : "Sign in to My Techopolis"
          }
          close={() => {
            if (!sending) setOpen(false);
          }}
        >
          {user ? (
            <>
              <p>
                Signed in as <strong>{user.email}</strong>
              </p>
              {user.emailVerified ? (
                <>
                  <p>
                    Edits save to your cloud library. Choose Sync now to check for changes from another
                    device. Sign out to return to this browser’s library.
                  </p>
                  {copyLocal && (
                    <button
                      className="outline"
                      onClick={() => {
                        setOpen(false);
                        copyLocal();
                      }}
                    >
                      Import from this browser
                    </button>
                  )}
                </>
              ) : (
                <>
                  <p>
                    Verify your email before saving meetings online. Open the link in your email, then check
                    verification here.
                  </p>
                  <button
                    className="outline"
                    disabled={sending}
                    onClick={() =>
                      perform(async () => {
                        await sendEmailVerification(user);
                        setStatus("Verification email sent. Check your inbox.");
                      })
                    }
                  >
                    Send verification email
                  </button>
                  <button
                    disabled={sending}
                    onClick={() =>
                      perform(async () => {
                        await user.reload();
                        if (user.emailVerified) {
                          await user.getIdToken(true);
                          window.location.reload();
                        } else setStatus("Your email is still unverified.");
                      })
                    }
                  >
                    Check verification
                  </button>
                </>
              )}
              <div className="actions">
                <button
                  className="primary"
                  disabled={sending}
                  onClick={() =>
                    perform(async () => {
                      await signOut(auth);
                      setOpen(false);
                    })
                  }
                >
                  Sign out
                </button>
              </div>
            </>
          ) : (
            <form onSubmit={submit}>
              <p>
                {mode === "Reset password"
                  ? "Enter your account email to request a password reset link."
                  : mode === "Create account"
                    ? "This free account also works with Perspective Connect. You’ll need to verify your email before syncing."
                    : "Use your Perspective Connect account. Signing in opens a separate cloud library. Local meetings stay in this browser unless you import them."}
              </p>
              <label>
                Email address
                <input ref={emailField} name="email" type="email" autoComplete="username" required />
              </label>
              {mode !== "Reset password" && (
                <label>
                  Password
                  <input
                    name="password"
                    type="password"
                    key={mode}
                    required
                    autoComplete={mode === "Sign in" ? "current-password" : "new-password"}
                  />
                </label>
              )}
              <div className="actions">
                {mode === "Sign in" ? (
                  <>
                    <button type="button" disabled={sending} onClick={() => choose("Reset password")}>
                      Forgot password?
                    </button>
                    <button type="button" disabled={sending} onClick={() => choose("Create account")}>
                      Create account
                    </button>
                  </>
                ) : (
                  <button type="button" disabled={sending} onClick={() => choose("Sign in")}>
                    Back to sign in
                  </button>
                )}
                <button type="submit" disabled={sending} className="primary">
                  {mode}
                </button>
              </div>
            </form>
          )}
          {error && <p role="alert">{error}</p>}
          {status && <p role="status">{status}</p>}
        </Modal>
      )}
    </div>
  );
}
