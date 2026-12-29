import { firebaseConfig } from "../../../../../server/auth";

export const dynamic = "force-dynamic";
export function GET() {
  return Response.json({ firebase: firebaseConfig() }, { headers: { "Cache-Control": "no-store" } });
}
