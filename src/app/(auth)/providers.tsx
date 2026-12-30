"use client";

import Script from "next/script";
import { useEffect, useState } from "react";
import {
  browserPopupRedirectResolver,
  GoogleAuthProvider,
  OAuthProvider,
  signInWithCredential,
  signInWithPopup,
  type Auth,
} from "firebase/auth";
import { prepareApple } from "../../lib/apple";
import type { Provider } from "../../lib/providers";
import { ProviderIcon } from "./provider-icon";
import { useAuthSession } from "./session";

export function SignInProviders({
  auth,
  signingUp,
  busy,
  perform,
}: {
  auth: Auth;
  signingUp: boolean;
  busy: boolean;
  perform: (action: () => Promise<void>, provider: Provider) => Promise<void>;
}) {
  const {
    account: { providers, appleServiceId },
  } = useAuthSession();
  const [appleLoaded, setAppleLoaded] = useState(false);
  const [appleFailed, setAppleFailed] = useState(false);
  const [startApple, setStartApple] = useState<Awaited<ReturnType<typeof prepareApple>>>();
  const useAppleScript = providers.includes("Apple") && !!appleServiceId;

  useEffect(() => {
    setStartApple(undefined);
    if (!useAppleScript || busy || !appleLoaded) return;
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
  }, [useAppleScript, appleLoaded, appleServiceId, busy]);

  function signIn(name: Provider) {
    // Popup creation must stay inside the click event, including in Safari.
    void perform(async () => {
      if (name === "Apple" && useAppleScript) {
        if (!startApple) throw Error("Apple sign-in unavailable");
        const credential = new OAuthProvider("apple.com").credential(await startApple());
        await signInWithCredential(auth, credential);
      } else {
        const provider = name === "Google" ? new GoogleAuthProvider() : new OAuthProvider("apple.com");
        if (name === "Google") provider.setCustomParameters({ prompt: "select_account" });
        else provider.addScope("email");
        await signInWithPopup(auth, provider, browserPopupRedirectResolver);
      }
    }, name);
  }

  if (!providers.length) return null;
  return (
    <>
      {useAppleScript && (
        <Script
          src="https://appleid.cdn-apple.com/appleauth/static/jsapi/appleid/1/en_US/appleid.auth.js"
          onReady={() => setAppleLoaded(true)}
          onError={() => setAppleFailed(true)}
        />
      )}
      <div className="auth-providers">
        {providers.map((name) => (
          <button
            key={name}
            type="button"
            disabled={busy || (name === "Apple" && useAppleScript && !startApple)}
            onClick={() => signIn(name)}
          >
            <ProviderIcon provider={name === "Google" ? "google" : "apple"} />
            Continue with {name}
          </button>
        ))}
        {appleFailed && <p role="status">Apple sign-in could not load. Reload or try another method.</p>}
      </div>
      <div className="email-divider">
        {signingUp ? "Or create account with email" : "Or continue with email"}
      </div>
    </>
  );
}
