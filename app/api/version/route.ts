export const dynamic = "force-dynamic";
export const revalidate = 0;

/** Which build is live: the deployed commit, and the database region it talks to. */
export async function GET() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL || "";
  return Response.json(
    {
      ok: true,
      commit: (process.env.VERCEL_GIT_COMMIT_SHA || "local").slice(0, 7),
      database: url.match(/https:\/\/([a-z0-9]{6})/)?.[1] || "unset",
    },
    { headers: { "Cache-Control": "no-store, max-age=0" } },
  );
}
