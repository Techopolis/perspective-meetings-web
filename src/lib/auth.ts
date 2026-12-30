import { providerProblem, type Provider } from "./providers.ts";

export function authProblem(e: unknown, provider?: Provider) {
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

// Only fixed, local routes are valid after authentication. Existing signed-in
// sessions must not see another account's login or password recovery form.
export function authDestination(mode: string, user: { emailVerified: boolean } | null) {
  if (!user) return mode === "verify-email" ? "/login" : null;
  if (user.emailVerified) return "/";
  return mode === "verify-email" ? null : "/verify-email";
}
