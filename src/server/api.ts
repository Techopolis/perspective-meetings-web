import { identify } from "./auth.ts";
import { maxBytes, parseOperation, revision, SyncError } from "./operations.ts";
import { database } from "./store.ts";

const headers = { "Cache-Control": "private, no-store", Vary: "Authorization" };
export function json(data: unknown, status = 200) {
  return Response.json(data, {
    status,
    headers: status === 401 ? { ...headers, "WWW-Authenticate": "Bearer" } : headers,
  });
}

async function readBody(request: Request) {
  if (request.headers.get("content-type")?.split(";")[0].trim().toLowerCase() !== "application/json")
    throw new SyncError(415, "json_required");
  if (Number(request.headers.get("content-length")) > maxBytes) throw new SyncError(413, "operation_limit");
  const reader = request.body?.getReader();
  if (!reader) throw new SyncError(400, "invalid_json");
  const chunks: Uint8Array[] = [];
  let size = 0;
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.length;
    if (size > maxBytes) {
      await reader.cancel();
      throw new SyncError(413, "operation_limit");
    }
    chunks.push(value);
  }
  try {
    return JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(Buffer.concat(chunks)));
  } catch {
    throw new SyncError(400, "invalid_json");
  }
}

type Route = "me" | "snapshot" | "changes" | "operations";
export function createHandler(
  route: Route,
  authenticate: (request: Request) => ReturnType<typeof identify> = (request) =>
    identify(request, process.env.PUBLIC_FIREBASE_PROJECT_ID),
  getStore = database,
) {
  return async (request: Request) => {
    try {
      const account = await authenticate(request);
      if (route === "me") return json(account);
      if (!account.emailVerified) throw new SyncError(403, "verification_required");
      if (route === "operations") {
        const op = parseOperation(await readBody(request));
        return json(await getStore().commit(account.uid, op));
      }
      let after;
      if (route === "changes") {
        const values = new URL(request.url).searchParams.getAll("after");
        const cursor = revision.safeParse(values[0]);
        if (!cursor.success || values.length !== 1) throw new SyncError(400, "invalid_cursor");
        after = cursor.data;
      }
      const snapshot = await getStore().snapshot(account.uid, after);
      return snapshot === null ? new Response(null, { status: 204, headers }) : json(snapshot);
    } catch (error) {
      if (error instanceof SyncError)
        return json({ error: error.message, revision: error.revision }, error.status);
      console.error("Sync unavailable for route", route);
      return json({ error: "sync_unavailable" }, 503);
    }
  };
}
