import { firebaseConfig } from "../../../../server/auth";
import { database } from "../../../../server/store";
import { json } from "../../../../server/api";

export const dynamic = "force-dynamic";
export async function GET() {
  try {
    if (firebaseConfig()) {
      await database().ready();
      return json({ status: "ready" });
    }
  } catch {
    // Never expose connection details in a public health response.
  }
  return json({ status: "unavailable" }, 503);
}
