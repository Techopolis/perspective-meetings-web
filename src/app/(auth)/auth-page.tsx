"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, type FormEvent } from "react";
import {
  createUserWithEmailAndPassword,
  sendEmailVerification,
  sendPasswordResetEmail,
  signInWithEmailAndPassword,
  signOut,
  updateProfile,
} from "firebase/auth";
import { ArrowLeft } from "lucide-react";
import { authProblem, authDestination } from "../../lib/auth";
import type { Provider } from "../../lib/providers";
import { SignInProviders } from "./providers";
import { useAuthSession } from "./session";

const titles = {
  login: "Welcome back",
  signup: "Create your My Techopolis account",
  "forgot-password": "Reset your password",
  "verify-email": "Verify your email",
};

export function AuthPage({ mode }: { mode: keyof typeof titles }) {
  const router = useRouter();
  const { account, email, setEmail, verification, setVerification } = useAuthSession();
  const { user, auth, loading } = account;
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [status, setStatus] = useState("");
  const heading = useRef<HTMLHeadingElement>(null);
  const alert = useRef<HTMLParagraphElement>(null);
  const signup = mode === "signup";
  const reset = mode === "forgot-password";
  const destination = authDestination(mode, user);

  useEffect(() => {
    if (!loading && !busy && auth && destination) router.replace(destination);
  }, [loading, busy, auth, destination, router]);

  useEffect(() => {
    heading.current?.focus();
  }, [mode]);

  useEffect(() => {
    if (error) alert.current?.focus();
  }, [error]);

  async function perform(action: () => Promise<void>, provider?: Provider) {
    if (busy) return;
    setBusy(true);
    setError("");
    setStatus(provider ? "Complete sign-in in the " + provider + " window." : "");
    try {
      await action();
    } catch (e) {
      setStatus("");
      setError(authProblem(e, provider));
    } finally {
      setBusy(false);
    }
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!auth || busy) return;
    const data = new FormData(event.currentTarget);
    const address = String(data.get("email")).trim();
    setEmail(address);
    void perform(async () => {
      if (reset) {
        setStatus("Requesting a reset link…");
        await sendPasswordResetEmail(auth, address);
        setStatus("If your account supports password reset, check your inbox for a link.");
        return;
      }
      const password = String(data.get("password"));
      if (!signup) {
        setStatus("Signing in…");
        await signInWithEmailAndPassword(auth, address, password);
        return;
      }
      const displayName = String(data.get("name")).trim();
      if (!displayName) {
        setError("Enter your name.");
        return;
      }
      setStatus("Creating your account…");
      const { user: created } = await createUserWithEmailAndPassword(auth, address, password);
      // Account creation is complete. Neither follow-up should prompt a second signup.
      const messages: string[] = [];
      try {
        await updateProfile(created, { displayName });
      } catch {
        messages.push("Your name could not be saved. Add it in Profile settings after verification.");
      }
      try {
        await sendEmailVerification(created);
        messages.push("Verification email sent. Check your inbox.");
      } catch {
        messages.push("Your account was created. Please request a verification email below.");
      }
      setVerification(messages.join(" "));
    });
  }

  const submitLabel = reset ? "Send reset link" : signup ? "Create account" : "Sign in";
  return (
    <>
      <div className="auth-intro">
        <h1 ref={heading} tabIndex={-1}>
          {titles[mode]}
        </h1>
        {mode === "login" && (
          <>
            <p>
              Sign in with your My Techopolis account. Meetings saved in this browser stay here until you
              import them.
            </p>
            <p className="auth-switch">
              New to Meetings? <Link href="/signup">Create an account</Link>
            </p>
          </>
        )}
        {signup && <p>Verify your email to sync your meetings across devices.</p>}
        {reset && <p>Enter your My Techopolis email to request a password reset link.</p>}
      </div>

      {error && (
        <p ref={alert} role="alert" tabIndex={-1}>
          {error}
        </p>
      )}
      {loading ? (
        <p role="status">Checking your account…</p>
      ) : !auth ? (
        <div className="auth-stack">
          <p role="alert">Sign-in is unavailable. You can still use Meetings in this browser.</p>
          <button className="outline" onClick={() => window.location.reload()}>
            Try again
          </button>
        </div>
      ) : destination && !busy ? (
        <p role="status">Opening {destination === "/" ? "your library" : "your account"}…</p>
      ) : mode === "verify-email" ? (
        user && (
          <div className="auth-stack">
            <p>
              Check <bdi>{user.email}</bdi> for a verification link. Open it, then return here to check
              verification.
            </p>
            {verification && <p role="status">{verification}</p>}
            <button
              className="primary"
              disabled={busy}
              onClick={() =>
                perform(async () => {
                  setVerification("");
                  setStatus("Checking verification…");
                  await user.reload();
                  if (!user.emailVerified) return setStatus("Your email is still unverified.");
                  await user.getIdToken(true);
                  setStatus("");
                })
              }
            >
              Check verification
            </button>
            <button
              className="outline"
              disabled={busy}
              onClick={() =>
                perform(async () => {
                  setVerification("");
                  setStatus("Sending verification email…");
                  await sendEmailVerification(user);
                  setStatus("Verification email sent. Check your inbox.");
                })
              }
            >
              Send verification email
            </button>
            <button
              disabled={busy}
              onClick={() =>
                perform(async () => {
                  await signOut(auth);
                  setEmail("");
                  setVerification("");
                })
              }
            >
              Sign out
            </button>
          </div>
        )
      ) : (
        <>
          {!reset && <SignInProviders auth={auth} signingUp={signup} busy={busy} perform={perform} />}
          <form className="auth-stack" onSubmit={submit} aria-busy={busy} method="post">
            {signup && (
              <label>
                Name
                <input
                  name="name"
                  autoComplete="name"
                  required
                  maxLength={120}
                  pattern="[^@]+"
                  title="Enter a name without an @ sign."
                  readOnly={busy}
                />
              </label>
            )}
            <label>
              Email address
              <input
                name="email"
                type="email"
                autoComplete="email"
                required
                readOnly={busy}
                value={email}
                onChange={(event) => setEmail(event.target.value)}
              />
            </label>
            {!reset && (
              <div>
                <label>
                  Password
                  <input
                    name="password"
                    type="password"
                    required
                    readOnly={busy}
                    autoComplete={signup ? "new-password" : "current-password"}
                    minLength={signup ? 6 : undefined}
                    aria-describedby={signup ? "password-hint" : undefined}
                  />
                </label>
                {signup ? (
                  <p className="auth-hint" id="password-hint">
                    Use at least 6 characters.
                  </p>
                ) : (
                  <p className="auth-forgot">
                    <Link href="/forgot-password">Forgot password?</Link>
                  </p>
                )}
              </div>
            )}
            <button type="submit" disabled={busy} className="primary">
              {submitLabel}
            </button>
          </form>
          {mode !== "login" && (
            <p className="auth-switch">
              {signup ? "Already have an account?" : "Remembered your password?"}{" "}
              <Link href="/login">Sign in</Link>
            </p>
          )}
          {signup && (
            <p className="auth-policies">
              <a href="https://techopolis.app/terms">Terms of Service</a>
              <a href="https://techopolis.app/privacy">Privacy Policy</a>
            </p>
          )}
        </>
      )}
      <p className="auth-status" role="status">
        {status}
      </p>
      <Link className="auth-back" href="/">
        <ArrowLeft /> Back to Meetings
      </Link>
    </>
  );
}
