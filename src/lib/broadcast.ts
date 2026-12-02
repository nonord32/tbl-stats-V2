// src/lib/broadcast.ts
//
// Data for the Broadcast design's shared pieces: the score bug that sits under
// the top nav on every page, the champions list (Ring of Honor / gold bar), and
// the default head-to-head matchup on the home page jumbotron.
//
// Everything here is derived from getAllData() so it never disagrees with the
// pages. Every function is defensive: a broken tab yields null / [] rather
// than throwing, so the chrome can never take a page down.

import type { AwardEntry, FighterStat, ParsedSheetData } from '@/types';
import { extractUniqueMatches } from './data';
import { getBracketContext } from './bracketData';
import { playoffRoundLabelsByMatch } from './playoffs';
import { getMatchVideo } from './videos';
import { getFullTeamName, getTeamAbbr, getTeamColorByName, getTeamSlugByName } from './teams';
import { normalizeAwardName, MEGABRAWL_AWARD } from './awards';
import { CURRENT_SEASON_ID, currentSeason, megaBrawlName, SEASONS } from './seasons';

export interface ScoreBug {
  label: string;          // "MEGABRAWL IV FINAL" / "WEEK 16 FINAL"
  a: { abbr: string; score: number; won: boolean };
  b: { abbr: string; score: number; won: boolean };
  headline: string;       // "Miami Assassins are the Season 4 champions"
  matchHref: string;
  watchUrl: string | null;
}

const fmt = (n: number) => (Number.isInteger(n) ? n : Math.round(n * 10) / 10);

export function getScoreBug(data: ParsedSheetData): ScoreBug | null {
  try {
    const latest = extractUniqueMatches(data.teamMatches)[0];
    if (!latest) return null;
    let label = 'FINAL';
    let headline = '';
    if (latest.phase === 'playoffs') {
      const { bracket } = getBracketContext(data);
      const round = playoffRoundLabelsByMatch(bracket).get(latest.matchIndex) ?? 'Playoffs';
      label = `${round} final`;
      if (bracket.final.status === 'played' && bracket.final.matchIndex === latest.matchIndex && bracket.championSlug) {
        headline = `${getFullTeamName(bracket.championSlug)} are the Season ${currentSeason().number} champions`;
      }
    } else {
      const wk = data.schedule.find((s) => s.matchIndex === latest.matchIndex)?.week;
      if (wk) label = `Week ${wk} final`;
    }
    const s1 = fmt(latest.score1);
    const s2 = fmt(latest.score2);
    const w1 = getFullTeamName(getTeamSlugByName(latest.team1));
    const w2 = getFullTeamName(getTeamSlugByName(latest.team2));
    if (!headline) {
      headline = s1 === s2 ? `${w1} and ${w2} drew ${s1}-${s2}` : s1 > s2 ? `${w1} beat ${w2} ${s1}-${s2}` : `${w2} beat ${w1} ${s2}-${s1}`;
    }
    const video = getMatchVideo(latest.matchIndex, CURRENT_SEASON_ID);
    return {
      label: label.toUpperCase(),
      a: { abbr: getTeamAbbr(latest.team1), score: s1, won: s1 > s2 },
      b: { abbr: getTeamAbbr(latest.team2), score: s2, won: s2 > s1 },
      headline,
      matchHref: `/matches/${latest.matchIndex}`,
      watchUrl: video?.url ?? null,
    };
  } catch {
    return null;
  }
}

export interface Champion {
  season: number;      // league season number (1..)
  year: number;
  final: string;       // "MegaBrawl I"
  team: string;        // full team name
  slug: string;
  color: string;
  mvp: string | null;
  awardsPending: boolean;
}

/** Every MegaBrawl champion, oldest first: past ones from the Awards tab, plus
 *  this season's from the live bracket once the final has been played. */
export function getChampions(data: ParsedSheetData): Champion[] {
  try {
    const awards: AwardEntry[] = data.awards ?? [];
    const firstYear = SEASONS.length ? SEASONS[0].year - (SEASONS[0].number - 1) : 2023;
    const seasonNo = (year: number) => year - firstYear + 1;
    const mvpOf = (year: number) =>
      awards.find((a) => a.season === year && /most valuable|^mvp$|season mvp/i.test(a.award))?.winner.trim() ?? null;
    const out: Champion[] = awards
      .filter((a) => normalizeAwardName(a.award) === MEGABRAWL_AWARD)
      .map((a) => {
        const slug = getTeamSlugByName(a.team.trim() || a.winner.trim());
        const n = seasonNo(a.season);
        return {
          season: n,
          year: a.season,
          final: megaBrawlName({ number: n }),
          team: slug ? getFullTeamName(slug) : a.winner.trim(),
          slug,
          color: getTeamColorByName(a.team.trim() || a.winner.trim()) || '#13275e',
          mvp: mvpOf(a.season),
          awardsPending: false,
        };
      });
    const cur = currentSeason();
    if (!out.some((c) => c.year === cur.year)) {
      const { bracket } = getBracketContext(data);
      if (bracket.final.status === 'played' && bracket.championSlug) {
        const mvp = mvpOf(cur.year);
        out.push({
          season: cur.number,
          year: cur.year,
          final: megaBrawlName(cur),
          team: getFullTeamName(bracket.championSlug),
          slug: bracket.championSlug,
          color: getTeamColorByName(getFullTeamName(bracket.championSlug)) || '#13275e',
          mvp,
          awardsPending: !mvp,
        });
      }
    }
    return out.sort((a, b) => a.year - b.year);
  } catch {
    return [];
  }
}

/** The default jumbotron matchup: the weight class whose top two fighters (on
 *  different teams, by total net points) have the most combined net points. */
export function pickFeaturedMatchup(fighters: FighterStat[]): [FighterStat, FighterStat] | null {
  const byClass = new Map<string, FighterStat[]>();
  for (const f of fighters) {
    if (!f.weightClass || f.rounds < 4) continue;
    const wc = f.weightClass.split(',')[0].trim();
    if (!byClass.has(wc)) byClass.set(wc, []);
    byClass.get(wc)!.push(f);
  }
  let best: [FighterStat, FighterStat] | null = null;
  let bestScore = -Infinity;
  for (const list of byClass.values()) {
    const sorted = [...list].sort((a, b) => b.netPts - a.netPts || b.war - a.war);
    const a = sorted[0];
    const b = sorted.find((f) => f.team !== a?.team);
    if (!a || !b) continue;
    const score = a.netPts + b.netPts;
    if (score > bestScore) {
      bestScore = score;
      best = [a, b];
    }
  }
  return best;
}
