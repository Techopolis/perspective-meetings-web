// Sign in with Apple JS handles the popup. Firebase validates Apple's ID token
// and its nonce before issuing a session for the existing My Techopolis project.
export interface AppleAuth {
  init(config: {
    clientId: string;
    redirectURI: string;
    scope: "email";
    state: string;
    nonce: string;
    usePopup: true;
  }): void;
  signIn(): Promise<{ authorization?: { state?: string; id_token?: string } }>;
}

declare global {
  interface Window {
    AppleID?: { auth: AppleAuth };
  }
}

export async function prepareApple(apple: AppleAuth, serviceId: string, origin: string) {
  const state = crypto.randomUUID();
  const rawNonce = crypto.randomUUID();
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(rawNonce));
  const nonce = Array.from(new Uint8Array(digest), (n) => n.toString(16).padStart(2, "0")).join("");
  let used = false;

  // Prepare the digest ahead of the click so Safari can open the popup synchronously.
  return async () => {
    if (used) throw Error("Apple sign-in already started");
    used = true;
    apple.init({
      clientId: serviceId,
      redirectURI: origin + "/",
      scope: "email",
      state,
      nonce,
      usePopup: true,
    });
    const { authorization } = await apple.signIn();
    if (authorization?.state !== state || !authorization.id_token) throw Error("Invalid Apple response");
    return { idToken: authorization.id_token, rawNonce };
  };
}
