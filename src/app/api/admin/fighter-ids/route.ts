// src/app/api/admin/fighter-ids/route.ts
// Admin-only Fighter ID data check for a season's Data tab: rows with no ID,
// one ID typed with several names, one name with several IDs, and rows whose
// "Opponent Name" doesn't match the other row of the same bout. The page at
// /admin/fighter-ids shows it. Same RESOLVE_SECRET bearer auth as the other
// admin routes. ?season= picks a season (defaults to the current one).
import { getAllData } from "@/lib/data";
import { CURRENT_SEASON_ID, getSeason } from "@/lib/seasons";

export const dynamic = "force-dynamic";

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });

export async function GET(request: Request) {
  const secret = process.env.RESOLVE_SECRET;
  if (!secret || request.headers.get("Authorization") !== `Bearer ${secret}`) {
    return json({ error: "Unauthorized" }, 401);
  }
  const seasonId =
    new URL(request.url).searchParams.get("season") || CURRENT_SEASON_ID;
  if (!getSeason(seasonId)) return json({ error: "Unknown season" }, 400);

  const data = await getAllData(seasonId);
  if (!data.fighterIdReport) {
    return json(
      {
        error: "The Data tab could not be read, so there is nothing to check.",
      },
      503,
    );
  }
  return json({ season: seasonId, ...data.fighterIdReport });
}
