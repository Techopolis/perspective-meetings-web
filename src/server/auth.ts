import { createRemoteJWKSet, jwtVerify, type JWTVerifyGetKey } from "jose";
import { SyncError } from "./operations.ts";

const googleKeys = createRemoteJWKSet(
  new URL("https://www.googleapis.com/service_accounts/v1/jwk/securetoken@system.gserviceaccount.com"),
);

export function firebaseConfig() {
  const {
    PUBLIC_FIREBASE_API_KEY: apiKey,
    PUBLIC_FIREBASE_AUTH_DOMAIN: authDomain,
    PUBLIC_FIREBASE_PROJECT_ID: projectId,
    PUBLIC_FIREBASE_APP_ID: appId,
  } = process.env;
  if (!apiKey || !authDomain || !projectId || !appId) return null;
  return { apiKey, authDomain, projectId, appId };
}

// Firebase ID tokens only. No custom tokens, client-supplied owner IDs or Connect sessions.
export async function identify(
  request: Request,
  projectId: string | undefined,
  keys: JWTVerifyGetKey = googleKeys,
) {
  const token = request.headers.get("authorization")?.match(/^Bearer ([^\s]{1,8192})$/i)?.[1];
  if (!token) throw new SyncError(401, "authentication_required");
  if (!projectId) throw new SyncError(503, "auth_unavailable");
  try {
    const { payload, protectedHeader } = await jwtVerify(token, keys, {
      algorithms: ["RS256"],
      issuer: "https://securetoken.google.com/" + projectId,
      audience: projectId,
      requiredClaims: ["iat", "exp", "sub", "auth_time", "firebase"],
    });
    const now = Math.floor(Date.now() / 1000);
    const firebase = payload.firebase as { sign_in_provider?: string; tenant?: string };
    if (
      !protectedHeader.kid ||
      !payload.sub ||
      payload.sub.length > 128 ||
      payload.sub.includes("\0") ||
      payload.aud !== projectId ||
      typeof payload.iat !== "number" ||
      payload.iat > now ||
      typeof payload.auth_time !== "number" ||
      payload.auth_time > now ||
      !firebase ||
      firebase.tenant ||
      !["password", "google.com", "apple.com"].includes(firebase.sign_in_provider ?? "")
    )
      throw Error();
    return { uid: payload.sub, emailVerified: payload.email_verified === true };
  } catch (error) {
    if (error instanceof TypeError || (error as { code?: string })?.code === "ERR_JWKS_TIMEOUT")
      throw new SyncError(503, "auth_unavailable");
    throw new SyncError(401, "invalid_token");
  }
}
