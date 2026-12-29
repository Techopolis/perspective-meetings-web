export const dynamic = "force-dynamic";

export function GET() {
  const sha = process.env.RELEASE_SHA ?? "";
  return Response.json(
    {
      status: "ok",
      revision: /^[a-f0-9]{40}$/i.test(sha) ? sha : null,
    },
    { headers: { "Cache-Control": "no-store" } },
  );
}
