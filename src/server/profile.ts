import { z } from "zod";
import { gravatarUrl, jpegPrefix, type MeetingsProfile } from "../lib/profile.ts";
import { importInfo, SyncError } from "./operations.ts";

const profile = z
  .strictObject({
    fullName: z
      .string()
      .trim()
      .min(1)
      .max(120)
      .regex(/^[^@\p{Cc}]+$/u)
      .optional(),
    jobTitle: z.string().trim().max(120).nullable().optional(),
    bio: z.string().trim().max(500).nullable().optional(),
    picture: z.union([z.enum(["initials", "gravatar"]), z.string().startsWith(jpegPrefix)]).optional(),
  })
  .refine((input) => Object.keys(input).length > 0);

export function parseProfile(body: unknown) {
  const parsed = profile.safeParse(body);
  if (!parsed.success) throw new SyncError(400, "invalid_profile");
  const { fullName, ...fields } = parsed.data;
  return { ...fields, displayName: fullName };
}

const central = z.object({
  uid: z.string(),
  displayName: z.string().nullable(),
  avatarUrl: z.url({ protocol: /^https$/ }).nullable(),
  gravatarEmail: z.string().nullable(),
  jobTitle: z.string().nullable(),
  bio: z.string().nullable(),
});

// Only a token already verified for the shared project may be forwarded.
// Never use a caller-supplied origin, user ID, email, or Meetings database login.
export async function sharedProfile(
  request: Request,
  uid: string,
  update?: ReturnType<typeof parseProfile>,
  send = fetch,
  projectId = process.env.PUBLIC_FIREBASE_PROJECT_ID,
): Promise<MeetingsProfile> {
  const authorization = request.headers.get("authorization");
  if (!authorization || projectId !== "my-techopolis") throw new SyncError(503, "profile_unavailable");
  const response = await send("https://techopolis.app/api/account/profile", {
    method: update ? "PATCH" : "GET",
    headers: { Authorization: authorization, "Content-Type": "application/json" },
    body: update ? JSON.stringify(update) : undefined,
    cache: "no-store",
    redirect: "error",
    signal: AbortSignal.timeout(12000),
  });
  if (!response.ok) {
    const status = [400, 401, 403, 409, 413].includes(response.status) ? response.status : 503;
    throw new SyncError(status, "profile_unavailable");
  }
  const remote = central.safeParse(await response.json());
  if (!remote.success || remote.data.uid !== uid) throw new SyncError(503, "profile_unavailable");
  const { displayName, jobTitle, bio, avatarUrl, gravatarEmail } = remote.data;
  const gravatar =
    gravatarEmail && !gravatarEmail.toLowerCase().endsWith("@privaterelay.appleid.com")
      ? await gravatarUrl(gravatarEmail)
      : undefined;
  return {
    fullName: displayName,
    jobTitle,
    bio,
    picture: avatarUrl ?? (gravatar ? "gravatar" : "initials"),
    gravatar: avatarUrl ? undefined : gravatar,
  };
}

// Transfers that change the library are recorded by commit(), never by this endpoint.
const browserTransfer = z.union([
  z.strictObject({
    source: z.literal("export"),
    meetings: z.int().min(0).max(5000),
    folders: z.int().min(0).max(1000),
  }),
  importInfo.extend({ meetings: z.literal(0), folders: z.literal(0) }),
]);

export function parseTransfer(body: unknown) {
  const parsed = browserTransfer.safeParse(body);
  if (!parsed.success) throw new SyncError(400, "invalid_transfer");
  return parsed.data;
}
