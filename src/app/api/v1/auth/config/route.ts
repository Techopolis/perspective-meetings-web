import { firebaseConfig } from "../../../../../server/auth";
import { signInProviders } from "../../../../../lib/providers";

export const dynamic = "force-dynamic";
export function GET(request: Request) {
  const firebase = firebaseConfig();
  const providers = firebase
    ? signInProviders(
        request.headers.get("host"),
        process.env.PUBLIC_FIREBASE_GOOGLE_DOMAINS,
        process.env.PUBLIC_FIREBASE_APPLE_DOMAINS,
      )
    : [];
  return Response.json({ firebase, providers }, { headers: { "Cache-Control": "no-store" } });
}
