// src/app/fighters/[slug]/page.tsx
// Gazette profile: identity hero (name, team, form, record) over a compact
// stat sheet, then the fight history.
import type { Metadata } from 'next';
import { notFound, redirect } from 'next/navigation';
import { getFighterBySlug, getAllData } from '@/lib/data';
import { getBracketContext } from '@/lib/bracketData';
import { getWpaData } from '@/lib/wpa';
import { getFighterRating, getRatingsData, RATINGS_MODEL } from '@/lib/ratings';
import { scheduleCutoffs, scheduleTier } from '@/lib/scheduleTier';
import { playoffRoundLabelsByMatch } from '@/lib/playoffs';
import { getFullTeamName } from '@/lib/teams';
import { FightHistory } from './FightHistory';
import { getMatchVideo, roundVideoUrl } from '@/lib/videos';
import { FighterHero } from './FighterHero';
import { tblLeagueLd } from '@/lib/seo';

export const revalidate = 300;

export async function generateMetadata({
  params,
}: {
  params: { slug: string };
}): Promise<Metadata> {
  const result = await getFighterBySlug(params.slug);
  if (!result) return { title: 'Fighter not found' };
  const { fighter, warRank } = result;
  const tSlug = fighter.team
    .toLowerCase()
    .replace(/\s+/g, '-')
    .replace(/[^a-z0-9-]/g, '');
  const metaTeamName = getFullTeamName(tSlug);
  const netPts = `${fighter.netPts >= 0 ? '+' : ''}${fighter.netPts.toFixed(0)}`;
  // "Standing" for a fighter is their rank on the WAR leaderboard; fall back to
  // a plain phrasing if the fighter isn't ranked (warRank === 0).
  const warStanding = warRank > 0 ? `#${warRank} in WAR` : 'unranked in WAR';
  return {
    title: `${fighter.name}: Team Boxing League Record & Stats`,
    description: `${fighter.name}'s Team Boxing League stats with the ${metaTeamName}: ${fighter.record} in bouts, ${netPts} net points, ${warStanding}. Full fight history, career averages and round-by-round results.${fighter.weightClass ? ` ${fighter.weightClass}.` : ''}`,
    alternates: { canonical: `https://www.tblstats.com/fighters/${fighter.slug}` },
    openGraph: {
      // og:image / twitter:image are supplied by the sibling opengraph-image.tsx.
      url: `https://www.tblstats.com/fighters/${fighter.slug}`,
      title: `${fighter.name} | Team Boxing League Stats`,
      description: `${fighter.record} · ${netPts} net pts · ${metaTeamName}`,
    },
    twitter: {
      card: 'summary_large_image',
      title: `${fighter.name} | Team Boxing League Stats`,
      description: `${fighter.record} · ${netPts} net pts · ${metaTeamName}`,
    },
  };
}

export default async function FighterPage({
  params,
}: {
  params: { slug: string };
}) {
  const result = await getFighterBySlug(params.slug);
  if (!result) {
    // Another spelling of a fighter's name that was seen with their Fighter ID:
    // send it to the official page so old links keep working.
    const official = (await getAllData()).fighterAliases?.[params.slug];
    if (official) redirect(`/fighters/${official}`);
    notFound();
  }

  const { fighter, regular, playoffs, history, streak, warRank } = result;

  // matchIndex → playoff round label ("Quarterfinals" / "Semifinals" /
  // "MegaBrawl"), so playoff bouts read the round instead of a week number.
  const roundLabels = Object.fromEntries(
    playoffRoundLabelsByMatch(getBracketContext(await getAllData()).bracket)
  );

  // Season WPA for this fighter: per-phase totals for the hero's Advanced
  // strip, plus a per-round map (keyed matchIndex:roundId) for the fight
  // history column and the best/worst-round highlights.
  const fighterWpa = (await getWpaData()).byFighter.get(params.slug) ?? null;

  // Opponent-adjusted ratings. Full season only — the ridge fit has no phase
  // split, so this prop does not vary with the hero's view toggle.
  const fighterRating = await getFighterRating(params.slug);
  const sosCuts = scheduleCutoffs(
    [...(await getRatingsData()).byFighter.values()]
      .filter((r) => r.sos !== null && r.rounds >= RATINGS_MODEL.minRounds)
      .map((r) => r.sos as number),
  );
  const ratingProp = fighterRating
    ? {
        sos: fighterRating.sos,
        tier: fighterRating.sos === null ? null : scheduleTier(fighterRating.sos, sosCuts),
        anppr: fighterRating.anppr,
        delta: fighterRating.delta,
        bootSd: fighterRating.bootSd,
        lo: fighterRating.lo,
        hi: fighterRating.hi,
        uncertain: fighterRating.uncertain,
      }
    : null;
  const wpaProp = (() => {
    if (!fighterWpa) return null;
    const regularRounds = fighterWpa.perRound.filter((p) => p.phase !== 'playoffs').length;
    const playoffRounds = fighterWpa.rounds - regularRounds;
    const rate = (total: number, rounds: number) => (rounds > 0 ? total / rounds : 0);
    return {
      all: {
        total: fighterWpa.wpa,
        perRound: rate(fighterWpa.wpa, fighterWpa.rounds),
        avgLi: fighterWpa.avgLi,
        liRounds: fighterWpa.liRounds,
        clutch: fighterWpa.clutch,
        cnWpa: fighterWpa.cnWpa,
      },
      regular: {
        total: fighterWpa.wpaRegular,
        perRound: rate(fighterWpa.wpaRegular, regularRounds),
        avgLi: rate(fighterWpa.liSumRegular, fighterWpa.liRoundsRegular),
        liRounds: fighterWpa.liRoundsRegular,
        clutch: fighterWpa.clutchRegular,
        cnWpa: fighterWpa.cnWpaRegular,
      },
      playoffs: {
        total: fighterWpa.wpaPlayoffs,
        perRound: rate(fighterWpa.wpaPlayoffs, playoffRounds),
        avgLi: rate(fighterWpa.liSumPlayoffs, fighterWpa.liRoundsPlayoffs),
        liRounds: fighterWpa.liRoundsPlayoffs,
        clutch: fighterWpa.clutchPlayoffs,
        cnWpa: fighterWpa.cnWpaPlayoffs,
      },
    };
  })();
  const wpaRoundKey = (matchIndex: number, roundId: number | undefined, round: number) =>
    `${matchIndex}:${roundId ?? `r${round}`}`;
  const wpaByRound: Record<string, number> = {};
  const liByRound: Record<string, number> = {};
  let bestKey: string | undefined;
  let worstKey: string | undefined;
  if (fighterWpa) {
    let best = 0;
    let worst = 0;
    for (const p of fighterWpa.perRound) {
      const key = wpaRoundKey(p.matchIndex, p.roundId, p.round);
      wpaByRound[key] = p.wpa;
      if (!p.isDq) liByRound[key] = p.li;
      if (p.wpa > best) {
        best = p.wpa;
        bestKey = key;
      }
      if (p.wpa < worst) {
        worst = p.wpa;
        worstKey = key;
      }
    }
  }

  // Watch link per bout: the full-match video, jumping to the round when its
  // start time is known. Same key as wpaByRound (FightHistory's wpaKey).
  const videoByBout: Record<string, string> = {};
  for (const h of history) {
    const v = getMatchVideo(h.matchIndex);
    if (v) videoByBout[`${h.matchIndex}:${h.roundId}`] = roundVideoUrl(v, h.roundId);
  }

  // Last 10 results, oldest → newest, for the hero's form strip. `history` is
  // newest-first.
  const form = [...history].slice(0, 10).reverse().map((h) => h.result);

  const teamSlug = fighter.team
    .toLowerCase()
    .replace(/\s+/g, '-')
    .replace(/[^a-z0-9-]/g, '');
  const fullTeamName = getFullTeamName(teamSlug);

  const BASE = 'https://www.tblstats.com';
  // Stable Fighter ID from the Data tab (never the name), and schema.org gender.
  const fighterId = (await getAllData()).fighterIds?.[fighter.slug] ?? null;
  const g = (fighter.gender || '').toLowerCase();
  const gender = g.startsWith('f') || g.startsWith('w') ? 'Female' : g.startsWith('m') ? 'Male' : null;
  const jsonLd = {
    '@context': 'https://schema.org',
    '@graph': [
      {
        '@type': 'BreadcrumbList',
        itemListElement: [
          { '@type': 'ListItem', position: 1, name: 'TBL Stats', item: BASE },
          { '@type': 'ListItem', position: 2, name: 'Fighter stats', item: `${BASE}/fighters` },
          { '@type': 'ListItem', position: 3, name: fighter.name, item: `${BASE}/fighters/${fighter.slug}` },
        ],
      },
      {
        '@type': 'Person',
        '@id': `${BASE}/fighters/${fighter.slug}#person`,
        name: fighter.name,
        sport: 'Boxing',
        url: `${BASE}/fighters/${fighter.slug}`,
        ...(fighterId
          ? { identifier: { '@type': 'PropertyValue', propertyID: 'TBL Fighter ID', value: fighterId } }
          : {}),
        ...(gender ? { gender } : {}),
        memberOf: {
          '@type': 'SportsTeam',
          '@id': `${BASE}/teams/${teamSlug}#team`,
          name: fullTeamName,
          sport: 'Boxing',
          url: `${BASE}/teams/${teamSlug}`,
          memberOf: tblLeagueLd(),
        },
        ...(fighter.instagram ? { sameAs: [fighter.instagram] } : {}),
      },
    ],
  };

  return (
    <>
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd) }}
      />

      <FighterHero
        season={fighter}
        regular={regular}
        playoffs={playoffs}
        streak={streak}
        warRank={warRank}
        wpa={wpaProp}
        rating={ratingProp}
        form={form}
      />

      <FightHistory
        history={history}
        roundLabels={roundLabels}
        wpaByRound={wpaByRound}
        videoByBout={videoByBout}
        wpaBestKey={bestKey}
        wpaWorstKey={worstKey}
      />
    </>
  );
}
