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
  const appleServiceId = providers.includes("Apple") ? process.env.PUBLIC_APPLE_SERVICES_ID : undefined;
  return Response.json({ firebase, providers, appleServiceId }, { headers: { "Cache-Control": "no-store" } });
}
