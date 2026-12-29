export type Provider = "Google" | "Apple";

// This controls button visibility only. Firebase enforces authorized domains.
export function signInProviders(host: string | null, google?: string, apple?: string): Provider[] {
  const hostname = host?.toLowerCase().replace(/:\d+$/, "");
  const matches = (domains?: string) =>
    hostname && domains?.split(",").some((value) => value.trim().toLowerCase() === hostname);
  const providers: Provider[] = [];
  if (matches(google)) providers.push("Google");
  if (matches(apple)) providers.push("Apple");
  return providers;
}

export function providerProblem(provider: Provider, code?: string) {
  switch (code) {
    case "popup_blocked_by_browser":
    case "auth/popup-blocked":
      return "Allow pop-up windows for this site, then try again.";
    case "user_cancelled_authorize":
    case "popup_closed_by_user":
    case "auth/cancelled-popup-request":
    case "auth/popup-closed-by-user":
      return "Sign-in canceled. You can try again or use your email.";
    case "auth/account-exists-with-different-credential":
      return "This email already has a My Techopolis account. Use the sign-in method you originally chose.";
    case "auth/unauthorized-domain":
    case "auth/operation-not-allowed":
      return provider + " sign-in is unavailable on this site. Try another sign-in method.";
    default:
      return "Could not sign in with " + provider + ". Try again or choose another sign-in method.";
  }
}
