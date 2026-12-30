export type MeetingsProfile = {
  fullName: string | null;
  picture: string; // "gravatar", "initials", a shared HTTPS photo or a local preview
  gravatar?: string;
  jobTitle: string | null;
  bio: string | null;
};

export const pictureSize = 192;
export const jpegPrefix = "data:image/jpeg;base64,";

type Profile = {
  displayName: string | null;
  email: string | null;
  emailVerified: boolean;
};

export function accountProfile(user: Profile, settings?: MeetingsProfile) {
  const email = user.email?.trim() ?? "";
  const relay = email.toLowerCase().endsWith("@privaterelay.appleid.com");
  const displayName = settings?.fullName ?? user.displayName?.trim();
  const name =
    (displayName && !displayName.includes("@") && displayName) ||
    (relay ? "Apple account" : email.split("@")[0]) ||
    "Account";
  const words = name.split(/\s+/);
  const initials = [words[0], ...(words.length > 1 ? [words.at(-1)!] : [])]
    .map((word) => Array.from(word)[0])
    .join("")
    .toUpperCase();
  return { name, initials, avatarEmail: user.emailVerified && !relay ? email : "" };
}

export async function gravatarUrl(email: string) {
  const normalized = email.trim().toLowerCase();
  if (!normalized) return;
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(normalized));
  const hash = Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, "0")).join("");
  return `https://gravatar.com/avatar/${hash}?s=80&d=404&r=g`;
}
