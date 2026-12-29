"use client";
import { useEffect, useRef, useState, type FormEvent } from "react";
import Script from "next/script";
import { getApps, initializeApp } from "firebase/app";
import {
  browserPopupRedirectResolver,
  browserSessionPersistence,
  createUserWithEmailAndPassword,
  GoogleAuthProvider,
  initializeAuth,
  OAuthProvider,
  onAuthStateChanged,
  sendEmailVerification,
  sendPasswordResetEmail,
  signInWithCredential,
  signInWithEmailAndPassword,
  signInWithPopup,
  signOut,
  type Auth,
  type User,
} from "firebase/auth";
import { Laptop, LogIn, RefreshCw } from "lucide-react";
import { prepareApple } from "../lib/apple";
import { accountProfile, gravatarUrl } from "../lib/profile";
import { providerProblem, type Provider } from "../lib/providers";
import { Modal } from "./modal";

export function useAccount() {
  const [auth, setAuth] = useState<Auth | null>(null);
  const [user, setUser] = useState<User | null>(null);
  const [providers, setProviders] = useState<Provider[]>([]);
  const [appleServiceId, setAppleServiceId] = useState<string>();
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
      const { firebase, providers = [], appleServiceId } = await response.json();
      if (!active) return;
      if (!firebase) return setLoading(false);
      const app = getApps()[0] ?? initializeApp(firebase);
      const instance = initializeAuth(app, { persistence: browserSessionPersistence });
      setProviders(providers);
      setAppleServiceId(appleServiceId);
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
  return { user, auth, providers, appleServiceId, loading, unavailable };
}
export type Account = ReturnType<typeof useAccount>;

function authProblem(e: unknown, provider?: Provider) {
  const problem = e as { code?: string; error?: string };
  const code = problem?.code ?? problem?.error;
  if (code === "auth/network-request-failed") return "Check your connection and try again.";
  if (code === "auth/too-many-requests") return "Too many attempts. Please wait a few minutes.";
  if (code === "auth/weak-password" || code === "auth/password-does-not-meet-requirements")
    return "Choose a longer password with upper and lower case letters, numbers and symbols.";
  if (code === "auth/email-already-in-use") return "Try signing in or resetting your My Techopolis password.";
  if (code === "auth/invalid-email") return "Enter a valid email address.";
  if (code === "auth/multi-factor-auth-required")
    return "This account needs a second sign-in step that Meetings does not yet support.";
  if (provider) return providerProblem(provider, code);
  return "Could not complete the request. Check your My Techopolis email and password or try again later.";
}

function AccountAvatar({ email, initials }: { email: string; initials: string }) {
  const [src, setSrc] = useState<string>();
  const [loaded, setLoaded] = useState(false);
  useEffect(() => {
    let active = true;
    gravatarUrl(email)
      .then((url) => {
        if (active) setSrc(url);
      })
      .catch(() => {
        // Initials remain available when Web Crypto or Gravatar is unavailable.
      });
    return () => {
      active = false;
    };
  }, [email]);
  return (
    <span className="account-avatar" aria-hidden="true">
      {!loaded && initials}
      {src && (
        <img
          src={src}
          alt=""
          width="32"
          height="32"
          referrerPolicy="no-referrer"
          onLoad={() => setLoaded(true)}
          onError={() => setSrc(undefined)}
        />
      )}
    </span>
  );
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
  const { auth, user, providers, appleServiceId, loading, unavailable } = account;
  const [open, setOpen] = useState(!!user && !user.emailVerified);
  const emailField = useRef<HTMLInputElement>(null);
  const firstProvider = useRef<HTMLButtonElement>(null);
  const [mode, setMode] = useState<"Sign in" | "Create account" | "Reset password">("Sign in");
  const [sending, setSending] = useState(false);
  const [error, setError] = useState("");
  const [status, setStatus] = useState("");
  const [appleLoaded, setAppleLoaded] = useState(false);
  const [appleFailed, setAppleFailed] = useState(false);
  const [startApple, setStartApple] = useState<Awaited<ReturnType<typeof prepareApple>>>();
  const showApple = open && !user && mode !== "Reset password" && !!appleServiceId;

  useEffect(() => {
    setStartApple(undefined);
    if (!showApple || sending || !appleLoaded) return;
    if (!window.AppleID) return setAppleFailed(true);
    let active = true;
    prepareApple(window.AppleID.auth, appleServiceId, window.location.origin)
      .then((start) => {
        if (active) setStartApple(() => start);
      })
      .catch(() => {
        if (active) setAppleFailed(true);
      });
    return () => {
      active = false;
    };
  }, [showApple, appleLoaded, appleServiceId, sending]);

  useEffect(() => {
    if (open) (firstProvider.current ?? emailField.current)?.focus();
  }, [mode, open]);
  function choose(next: typeof mode) {
    setMode(next);
    setError("");
    setStatus("");
  }
  async function perform(action: () => Promise<void>, provider?: Provider) {
    if (sending) return;
    setSending(true);
    setError("");
    setStatus(provider ? "Complete sign-in in the " + provider + " window." : "");
    try {
      await action();
    } catch (e) {
      setStatus("");
      setError(authProblem(e, provider));
    } finally {
      setSending(false);
    }
  }
  function signInWithProvider(name: Provider, button: HTMLButtonElement) {
    if (!auth || sending) return;
    // Keep popup creation in the original click event, including in Safari.
    void perform(async () => {
      if (name === "Apple" && appleServiceId) {
        if (!startApple) throw Error("Apple sign-in unavailable");
        const credential = new OAuthProvider("apple.com").credential(await startApple());
        await signInWithCredential(auth, credential);
      } else {
        const provider = name === "Google" ? new GoogleAuthProvider() : new OAuthProvider("apple.com");
        if (name === "Google") provider.setCustomParameters({ prompt: "select_account" });
        else provider.addScope("email");
        await signInWithPopup(auth, provider, browserPopupRedirectResolver);
      }
      setOpen(false);
    }, name).then(() => {
      // Browsers may drop focus while the popup owns the sign-in interaction.
      requestAnimationFrame(() => {
        if (button.isConnected && document.activeElement === document.body) button.focus();
      });
    });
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

  const profile = user && accountProfile(user);
  if (loading) return <span className="device">Opening library…</span>;
  return (
    <div className="device">
      {user && profile ? (
        <>
          {user.emailVerified && (
            <button disabled={busy} onClick={refresh}>
              <RefreshCw />
              Sync now
            </button>
          )}
          <button
            className="outline account-button"
            aria-label={profile.name + ", My Techopolis account"}
            aria-haspopup="dialog"
            title={profile.name}
            disabled={busy}
            onClick={() => {
              choose("Sign in");
              setOpen(true);
            }}
          >
            <AccountAvatar
              key={profile.avatarEmail}
              email={profile.avatarEmail}
              initials={profile.initials}
            />
            <bdi>{profile.name}</bdi>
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
                    ? "Create a free My Techopolis account. Verify your email to start syncing meetings."
                    : "Use your My Techopolis account to open your cloud library. Meetings saved in this browser stay here unless you import them."}
              </p>
              {mode !== "Reset password" && providers.length > 0 && (
                <>
                  {showApple && (
                    <Script
                      src="https://appleid.cdn-apple.com/appleauth/static/jsapi/appleid/1/en_US/appleid.auth.js"
                      onReady={() => setAppleLoaded(true)}
                      onError={() => setAppleFailed(true)}
                    />
                  )}
                  <div className="sign-in-providers">
                    {providers.map((name, index) => (
                      <button
                        key={name}
                        type="button"
                        ref={index === 0 ? firstProvider : undefined}
                        disabled={sending || (name === "Apple" && showApple && !startApple)}
                        onClick={(event) => signInWithProvider(name, event.currentTarget)}
                      >
                        <img
                          src={"/sign-in-" + name.toLowerCase() + ".png"}
                          alt={"Sign in with " + name}
                          width="198"
                          height="44"
                        />
                      </button>
                    ))}
                  </div>
                  {showApple && appleFailed && (
                    <p role="status">Apple sign-in could not load. Reload this page or try another method.</p>
                  )}
                  <div className="email-divider">or use email</div>
                </>
              )}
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
