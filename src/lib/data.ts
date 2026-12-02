// src/lib/data.ts
// All data fetching & parsing — column names matched to actual sheet headers.

import { cache } from 'react';
import Papa from 'papaparse';
import { createClient as createSupabaseClient } from '@supabase/supabase-js';
import { buildFighters } from './warStats';
import {
  checkFighterIds,
  resolveFighterIdentities,
  type FighterIdReport,
  type IdRow,
} from './fighterIds/core';
import {
  SEASONS,
  currentSeason,
  getSeason,
  normalizeSeasonId,
  sheetCsvUrl,
  sheetRevalidateSeconds,
  type SeasonDef,
  type SheetTab,
} from './seasons';
import type {
  FighterStat,
  FighterIdentity,
  TeamStanding,
  TeamMatch,
  FightHistory,
  BoxScoreRound,
  MatchResult,
  ScheduleEntry,
  FighterProfileExtras,
  HighlightEntry,
  AwardEntry,
  ParsedSheetData,
  GamePhase,
} from '@/types';

// ─── Sheet URLs ────────────────────────────────────────────────────────────────
// Each season has its own Google Sheet; see src/lib/seasons.ts. The "Fighter
// Stats" tab ('fighters') is no longer the source of fighter stats — every stat
// (incl. WAR) is derived in code from the Data tab ('matches'). That tab is
// still read for Instagram URLs, bios/photos and the "Last Updated" date.

// ─── Utility ───────────────────────────────────────────────────────────────────
export function toSlug(name: string): string {
  return name
    .toLowerCase()
    .replace(/[^a-z0-9\s-]/g, '')
    .trim()
    .replace(/\s+/g, '-');
}

// Fetch raw CSV rows as string arrays (no automatic header parsing)
// so we can handle sheets with title rows before the real header
async function fetchRawCSV(url: string, revalidate = 120): Promise<string[][]> {
  return (await fetchRawCSVWithMeta(url, revalidate)).rows;
}

// Same fetch (and therefore the same cache entry) as fetchRawCSV, but also
// returns two HTTP response headers, used only for the public API's
// "sheet_last_updated" timestamp:
//   • lastModified — Google's own modified time for the published tab, IF
//     Google sends a Last-Modified header (not guaranteed for publish-to-web).
//   • fetchedAt    — the Date header Google stamped when it served the CSV.
//     Next's data cache stores response headers, so on a cache hit this is
//     still the time of the real download — not the time of this request.
async function fetchRawCSVWithMeta(
  url: string,
  revalidate = 120,
): Promise<{ rows: string[][]; lastModified: string | null; fetchedAt: string | null }> {
  // Hard timeout: a hung Google fetch must fail fast, not stall the render.
  // During `next build`, one hanging fetch can wedge EVERY static page (they
  // all funnel through the shared fetch cache) and kill the deploy; at
  // runtime the per-tab try/catch in getAllData degrades gracefully and ISR
  // retries within 120s.
  const res = await fetch(url, {
    next: { revalidate },
    signal: AbortSignal.timeout(20_000),
  });
  if (!res.ok) throw new Error(`Failed to fetch CSV: ${url}`);
  const text = await res.text();
  const result = Papa.parse<string[]>(text, {
    header: false,
    skipEmptyLines: true,
  });
  return {
    rows: result.data,
    lastModified: httpDateToIso(res.headers.get('last-modified')),
    fetchedAt: httpDateToIso(res.headers.get('date')),
  };
}

function httpDateToIso(value: string | null): string | null {
  if (!value) return null;
  const d = new Date(value);
  return isNaN(d.getTime()) ? null : d.toISOString();
}

function safeNum(val: string | undefined, fallback = 0): number {
  if (!val || val.trim() === '') return fallback;
  const cleaned = val.replace(/,/g, '').replace(/%$/, '').trim();
  const n = parseFloat(cleaned);
  return isNaN(n) ? fallback : n;
}

function safeInt(val: string | undefined, fallback = 0): number {
  if (!val || val.trim() === '') return fallback;
  const n = parseInt(val.replace(/,/g, '').trim(), 10);
  return isNaN(n) ? fallback : n;
}

// Convert raw rows + a header row index into array of objects.
// Duplicate header names are disambiguated by appending "__<index>" so no
// column silently overwrites another. Lookups go through pick() which
// compares normalized header text and ignores the disambiguator suffix.
function toObjects(rows: string[][], headerRowIndex: number): Record<string, string>[] {
  if (headerRowIndex >= rows.length) return [];
  const rawHeaders = rows[headerRowIndex].map((h) => h.trim());
  const seen = new Map<string, number>();
  const headers = rawHeaders.map((h) => {
    const count = seen.get(h) ?? 0;
    seen.set(h, count + 1);
    return count === 0 ? h : `${h}__${count}`;
  });
  return rows.slice(headerRowIndex + 1).map((row) => {
    const obj: Record<string, string> = {};
    headers.forEach((h, i) => {
      obj[h] = (row[i] || '').trim();
    });
    return obj;
  });
}

// Normalize a header/field name for forgiving comparison.
// Strips the "__<n>" duplicate-disambiguator suffix added by toObjects().
// "Match ID" -> "matchid", "Match_ID" -> "matchid", "Match-Id" -> "matchid"
function normKey(s: string): string {
  return s.replace(/__\d+$/, '').toLowerCase().replace(/[^a-z0-9]/g, '');
}

// Case-insensitive, whitespace/punctuation-tolerant field lookup.
// Returns the first non-empty value among the candidate names.
function pick(row: Record<string, string>, ...names: string[]): string {
  const wanted = new Set(names.map(normKey));
  for (const key of Object.keys(row)) {
    if (wanted.has(normKey(key))) {
      const v = row[key];
      if (v != null && v !== '') return v;
    }
  }
  return '';
}

// Known short team names used in the Data tab. When the "Team" column header
// is missing or mislabeled, we identify the team column by which one has the
// most values matching this set.
const KNOWN_TEAM_NAMES = new Set([
  'atlanta', 'boston', 'dallas', 'houston', 'las vegas', 'los angeles',
  'miami', 'nashville', 'nyc', 'philadelphia', 'phoenix', 'san antonio',
]);

// Heuristic: find the column whose values most often match a known team name.
// Used as a fallback when the "Team" header isn't literally named "Team".
function detectTeamColumn(objects: Record<string, string>[]): string | null {
  if (objects.length === 0) return null;
  const keys = Object.keys(objects[0]);
  const sample = objects.slice(0, 50);
  let bestKey: string | null = null;
  let bestScore = 0;
  for (const key of keys) {
    let score = 0;
    for (const obj of sample) {
      const v = (obj[key] || '').trim().toLowerCase();
      if (KNOWN_TEAM_NAMES.has(v)) score++;
    }
    if (score > bestScore) {
      bestScore = score;
      bestKey = key;
    }
  }
  return bestScore >= 3 ? bestKey : null;
}

// Scan the first N rows for a header row that contains any of the given keywords
// (compared via normKey). Returns -1 if none found.
function findHeaderRow(rows: string[][], keywords: string[], scanDepth = 20): number {
  const wanted = new Set(keywords.map(normKey));
  for (let i = 0; i < Math.min(rows.length, scanDepth); i++) {
    for (const cell of rows[i]) {
      if (wanted.has(normKey(cell))) return i;
    }
  }
  return -1;
}

// ─── Fighter Stats Parser ──────────────────────────────────────────────────────
// Leaderboard tab layout:
//   Row 1: Title ("Team Boxing League – Fighter Rankings")
//   Row 2: "Last Updated: 4/13/2026"
//   Rows 3-6: Description text
//   Row 7: Headers → Rank | Fighter | Team | Gender | Weight | Fighter WAR | NPPR | Total Net Points | Record | Win % | Rounds
//   Row 8+: Data
//
// Instagram URLs are maintained only on the Fighter Stats tab and merged in
// separately via parseFighterSocials() / the fighterSocials CSV.

export function cleanInstagramUrl(raw: string): string {
  const trimmed = raw.trim();
  if (!trimmed) return '';
  try {
    // Accept bare usernames like "@username" or "username"
    if (!trimmed.startsWith('http')) {
      const username = trimmed.replace(/^@/, '');
      return `https://www.instagram.com/${username}/`;
    }
    const url = new URL(trimmed);
    // Keep only origin + pathname, strip query/hash
    const clean = url.origin + url.pathname.replace(/\/?$/, '/');
    return clean;
  } catch {
    return '';
  }
}
// The "Fighter Stats" tab is no longer the source of fighter stats (every stat
// is derived from the Data tab — see buildFighters). This parser is kept only to
// read the sheet's "Last Updated" stamp from row 2.
function parseLastUpdated(rows: string[][]): string {
  // Use timeZone: 'UTC' when formatting to avoid the date shifting back one day
  // when the ISO string is later rendered in a US timezone on the client.
  try {
    if (rows[1] && rows[1][0]) {
      const dateStr = rows[1][0].replace(/last updated:?/i, '').trim();
      if (dateStr) {
        const parsed = new Date(dateStr);
        if (!isNaN(parsed.getTime())) {
          return parsed.toLocaleDateString('en-US', {
            month: 'short', day: 'numeric', year: 'numeric', timeZone: 'UTC',
          });
        }
      }
    }
  } catch {}
  return '';
}

// ─── Fighter Socials Parser (Fighter Stats tab) ────────────────────────────────
// The Fighter Stats tab has headers on row 1 with "Fighter Name" and "Instagram"
// (col AJ in the sheet, but we find it by header name). Returns a slug -> URL map.
function parseFighterSocials(rows: string[][]): Map<string, string> {
  const out = new Map<string, string>();
  const headerRowIndex = Math.max(0, findHeaderRow(rows, ['Fighter', 'Fighter Name']));
  const objects = toObjects(rows, headerRowIndex);
  for (const r of objects) {
    const name = pick(r, 'Fighter', 'Fighter Name').trim();
    if (!name || name === 'Fighter') continue;
    const igRaw = pick(r, 'Instagram', 'Instagram URL', 'IG', 'Instagram Handle');
    const ig = cleanInstagramUrl(igRaw);
    if (ig) out.set(toSlug(name), ig);
  }
  return out;
}

// ─── Fighter Profile Extras (Fighter Stats tab) ────────────────────────────────
// Optional "Bio" and "Photo URL" columns on the Fighter Stats tab (found by
// header name). Returns slug -> { bio, photoUrl }; fighters with neither are
// left out. Photo links must be https.
export function parseFighterProfiles(rows: string[][]): Record<string, FighterProfileExtras> {
  const out: Record<string, FighterProfileExtras> = {};
  const headerRowIndex = Math.max(0, findHeaderRow(rows, ['Fighter', 'Fighter Name']));
  const objects = toObjects(rows, headerRowIndex);
  for (const r of objects) {
    const name = pick(r, 'Fighter', 'Fighter Name').trim();
    if (!name || name === 'Fighter') continue;
    const bio = pick(r, 'Bio', 'Biography', 'Fighter Bio').trim();
    const photoRaw = pick(r, 'Photo URL', 'Photo', 'Headshot', 'Headshot URL', 'Image URL').trim();
    const photoUrl = /^https:\/\/\S+$/i.test(photoRaw) ? photoRaw : '';
    if (!bio && !photoUrl) continue;
    out[toSlug(name)] = {
      ...(bio ? { bio } : {}),
      ...(photoUrl ? { photoUrl } : {}),
    };
  }
  return out;
}

// ─── Team Standings Parser ─────────────────────────────────────────────────────
// Standings tab layout:
//   Row 1: Headers → Team | Record | Points Scored | Points Allowed | Point Differential
//   Row 2+: Data
// Note: column headers may be truncated to ~12 chars in CSV export
function parseTeams(rows: string[][]): TeamStanding[] {
  // Scan for the header row — sheet may have a title/notes row before headers.
  const headerRowIndex = Math.max(0, findHeaderRow(rows, ['Team', 'Record']));
  const objects = toObjects(rows, headerRowIndex);

  return objects
    .map((r): TeamStanding | null => {
      const team = pick(r, 'Team').trim();
      if (!team || team === 'Team') return null;
      const recordStr = (pick(r, 'Record') || '0-0').trim();
      const parts = recordStr.split('-');
      const wins = safeInt(parts[0]);
      const losses = safeInt(parts[1]);

      // Try all possible truncated column name variants
      const pfVal = pick(r, 'Points Scored', 'Points Scor', 'Points For', 'PF') || '0';
      const paVal = pick(r, 'Points Allowed', 'Points Allow', 'Points Against', 'PA') || '0';
      const diffVal = pick(r, 'Point Differential', 'Point Differ', 'Point Different', 'Diff') || '0';

      const pf = safeNum(pfVal);
      const pa = safeNum(paVal);
      const diff = safeNum(diffVal) || (pf - pa);

      return {
        team,
        wins,
        losses,
        record: recordStr,
        pf,
        pa,
        diff,
        streak: pick(r, 'Streak').trim(),
        slug: toSlug(team),
      } satisfies TeamStanding;
    })
    .filter((t): t is TeamStanding => t !== null && t.team !== '');
}

// ─── Match Data Parser ─────────────────────────────────────────────────────────
// Data tab layout:
//   Row 1: Headers → Fighter Name | Team | Gender | Weight Class | Date of Fight |
//                    Round Num | Match ID | Round ID | Opponent Name | Round Phase | Result | ...
//   Row 2+: Data
//
// Structure: each row = one fighter's perspective for one round.
// Two rows share the same Match ID + Round ID (one per fighter).
function parseMatchData(rows: string[][]): {
  teamMatches: Record<string, TeamMatch[]>;
  fighterHistory: Record<string, FightHistory[]>;
  fighterIdentity: Record<string, FighterIdentity>;
  fighterIds: Record<string, string>;
  fighterAliases: Record<string, string>;
  fighterIdReport: FighterIdReport | null;
} {
  // Scan for the header row — the sheet may have a title/notes row before headers.
  const headerRowIndex = Math.max(0, findHeaderRow(rows, [
    'Match ID', 'MatchID', 'Match Id', 'Fighter Name', 'FighterName', 'Fighter',
  ]));
  const objects = toObjects(rows, headerRowIndex);
  const teamMatches: Record<string, TeamMatch[]> = {};
  const fighterHistory: Record<string, FightHistory[]> = {};

  // Fighter identity (name/team/gender) captured from the fighter's own rows, so
  // the roster can be rebuilt from the Data tab alone (the per-bout history only
  // stores the opponent's name/team). Team is tallied per phase as well as
  // overall, so a fighter who fought for a different team only in the playoffs
  // shows that playoff team in the playoff view (see buildFighters).
  const fighterIdentity: Record<string, FighterIdentity> = {};
  type TeamTally = { all: Record<string, number>; regular: Record<string, number>; playoffs: Record<string, number> };
  const teamTally: Record<string, TeamTally> = {};
  const recordIdentity = (fighter: string, ownTeam: string, gender: string, phase: GamePhase) => {
    if (!fighter || fighter.trim().toUpperCase() === 'N/A') return;
    const slug = toSlug(fighter);
    if (!teamTally[slug]) teamTally[slug] = { all: {}, regular: {}, playoffs: {} };
    if (ownTeam) {
      teamTally[slug].all[ownTeam] = (teamTally[slug].all[ownTeam] ?? 0) + 1;
      teamTally[slug][phase][ownTeam] = (teamTally[slug][phase][ownTeam] ?? 0) + 1;
    }
    const prev = fighterIdentity[slug];
    fighterIdentity[slug] = {
      name: prev?.name || fighter,
      gender: prev?.gender || gender,
      team: prev?.team || ownTeam, // finalized to the most-frequent teams below
    };
  };

  // Fallback team-column detection — the Data tab currently has the team
  // column mislabeled as "Fighter Name" (duplicate of column A), so
  // pick(r, 'Team') returns nothing. Detect by content instead.
  const detectedTeamKey = detectTeamColumn(objects);

  // Fighter identity comes from the "Fighter ID" column (matched by header,
  // never by position). A row with an ID is shown under that ID's official
  // name, so spellings and typos can't split or merge fighters; only rows
  // with no ID still fall back to the typed name. See src/lib/fighterIds/core.ts.
  const idRows: IdRow[] = objects.map((row, i) => ({
    row: headerRowIndex + 2 + i,
    name: pick(row, 'Fighter Name', 'FighterName', 'Fighter'),
    id: pick(row, 'Fighter ID', 'FighterID'),
    matchId: pick(row, 'Match ID', 'MatchID', 'Match Id').trim(),
    roundId: pick(row, 'Round ID', 'RoundID').trim(),
    opponentName: pick(row, 'Opponent Name', 'Opponent'),
  }));
  const identities = resolveFighterIdentities(idRows, toSlug);
  const fighterIds: Record<string, string> = { ...identities.idBySlug };
  const fighterAliases: Record<string, string> = { ...identities.aliasSlugs };
  let fighterIdReport: FighterIdReport | null = null;
  try {
    fighterIdReport = checkFighterIds(idRows, toSlug);
  } catch (err) {
    console.error('[parseMatchData] checkFighterIds threw:', err);
  }
  const fighterNameOf = (row: Record<string, string>): string =>
    identities.nameFor(
      pick(row, 'Fighter Name', 'FighterName', 'Fighter'),
      pick(row, 'Fighter ID', 'FighterID'),
    );
  const teamOf = (r: Record<string, string>) => {
    const direct = pick(r, 'Team', "Fighter's Team", 'Fighter Team').trim();
    if (direct) return direct;
    return detectedTeamKey ? (r[detectedTeamKey] || '').trim() : '';
  };

  // Group all rows by Match ID
  const matchGroups: Map<string, Record<string, string>[]> = new Map();
  objects.forEach((row) => {
    const matchId = pick(row, 'Match ID', 'MatchID', 'Match Id').trim();
    if (!matchId) return;
    if (!matchGroups.has(matchId)) matchGroups.set(matchId, []);
    matchGroups.get(matchId)!.push(row);
  });

  matchGroups.forEach((matchRows, matchId) => {
    if (matchRows.length === 0) return;

    const firstRow = matchRows[0];
    const date = pick(firstRow, 'Date of Fight', 'Date');

    // Season phase for this match. Tagged in the Data tab via a "Game Phase"
    // column (Regular / Playoffs); blank or unrecognized ⇒ regular, so the
    // site behaves exactly as before until playoff games are marked.
    const gamePhase: GamePhase = matchRows.some((r) =>
      /playoff/i.test(pick(r, 'Game Phase', 'Game Type', 'Season Phase'))
    ) ? 'playoffs' : 'regular';

    // Get the two teams in this match
    const teamsInMatch = Array.from(new Set(matchRows.map(teamOf).filter(Boolean)));
    if (teamsInMatch.length < 2) return;
    const team1 = teamsInMatch[0];
    const team2 = teamsInMatch[1];

    // Group rows by Round ID to build box score
    const roundGroups: Map<string, Record<string, string>[]> = new Map();
    matchRows.forEach((row) => {
      // Group by Round ID (unique per bout) but display Round Num
      const roundId = pick(row, 'Round ID', 'RoundID').trim();
      if (!roundGroups.has(roundId)) roundGroups.set(roundId, []);
      roundGroups.get(roundId)!.push(row);
    });

    const boxScore: BoxScoreRound[] = [];
    let wins1 = 0;
    let wins2 = 0;

    roundGroups.forEach((roundRows, roundIdStr) => {
      // Find the row for each team in this round
      const f1Row = roundRows.find((r) => teamOf(r) === team1);
      const f2Row = roundRows.find((r) => teamOf(r) === team2);
      if (!f1Row || !f2Row) return;
      const roundId = safeInt(roundIdStr);

      const fighter1 = fighterNameOf(f1Row);
      const fighter2 = fighterNameOf(f2Row);
      const phase = pick(f1Row, 'Round Phase', 'Phase').trim();
      const roundNum = safeInt(
        pick(f1Row, 'Round Num', 'Round #', 'Round Number', 'Rnd', 'Round', 'Bout', 'Bout #')
      );
      const weightClass = pick(f1Row, 'Weight Class', 'Weight').trim();
      const gender = pick(f1Row, 'Gender').trim();

      // Result: "W - Decision", "L - Decision", "W - KO", etc.
      const result1Raw = pick(f1Row, 'Result').trim();
      const result2Raw = pick(f2Row, 'Result').trim();
      const isWin1 = result1Raw.toUpperCase().startsWith('W');
      const isLoss1 = result1Raw.toUpperCase().startsWith('L');

      // Extract method (e.g. "Decision", "KO / TKO", "KD", "2x KD") — same for
      // both fighters in the bout. Sheet labels: "KO / TKO", "KD" (knockdown),
      // "2x KD" (double knockdown), "Decision", "DQ".
      const CAPS_TERMS = new Set(['KO', 'TKO', 'KD', 'RSC', 'RTD', 'DQ']);
      const extractMethod = (raw: string): string => {
        const dashIdx = raw.indexOf('-');
        if (dashIdx < 0) return '';
        return raw.slice(dashIdx + 1).trim().split(' ').map((word) => {
          const up = word.toUpperCase();
          return CAPS_TERMS.has(up) ? up : word.charAt(0).toUpperCase() + word.slice(1).toLowerCase();
        }).join(' ');
      };
      const resultMethod = extractMethod(result1Raw) || extractMethod(result2Raw);
      // A disqualification. Its points still count toward the team match total
      // (PF/PA, match W/L, standings) via the box score below, but the bout is
      // excluded from every per-fighter stat — record, rounds, net pts, NPPR,
      // WAR, form/streak — to mirror the Google Sheet's fighter-stat tabs, which
      // do not count DQs.
      const isDq =
        /\bDQ\b/i.test(result1Raw) ||
        /\bDQ\b/i.test(result2Raw) ||
        resultMethod.toUpperCase().includes('DQ');

      // Points Earned = actual score, Net Points = pts earned minus pts allowed
      const pts1 = safeNum(pick(f1Row, 'Points Earned', 'Points', 'Score', 'Pts'));
      const pts2 = safeNum(pick(f2Row, 'Points Earned', 'Points', 'Score', 'Pts'));
      const netPts1 = safeNum(pick(f1Row, 'Net Points', 'Diff', 'Point Diff'));
      const netPts2 = safeNum(pick(f2Row, 'Net Points', 'Diff', 'Point Diff'));

      const winner = isWin1 ? fighter1 : isLoss1 ? fighter2 : '';
      if (isWin1) wins1++;
      else if (isLoss1) wins2++;

      boxScore.push({ round: roundNum, roundId, phase, fighter1, fighter2, score1: pts1, score2: pts2, winner, weightClass, method: resultMethod || undefined });

      // Add to fighter history
      const r1: 'W' | 'L' | 'D' = isWin1 ? 'W' : isLoss1 ? 'L' : 'D';
      const r2: 'W' | 'L' | 'D' = isWin1 ? 'L' : isLoss1 ? 'W' : 'D';

      const addHistory = (
        fighter: string,
        ownTeam: string,
        opponent: string,
        oppTeam: string,
        result: 'W' | 'L' | 'D',
        netPts: number,
        pointsFor: number,
        pointsAgainst: number
      ) => {
        if (!fighter || fighter.trim().toUpperCase() === 'N/A') return;
        const slug = toSlug(fighter);
        if (!fighterHistory[slug]) fighterHistory[slug] = [];
        fighterHistory[slug].push({
          date,
          team: ownTeam,
          opponent,
          opponentTeam: oppTeam,
          weightClass,
          gender,
          round: String(roundNum),
          roundPhase: phase,
          result,
          resultMethod: resultMethod || undefined,
          netPts,
          pointsFor,
          pointsAgainst,
          matchIndex: safeInt(matchId),
          roundId,
          phase: gamePhase,
        });
      };

      recordIdentity(fighter1, team1, gender, gamePhase);
      recordIdentity(fighter2, team2, gender, gamePhase);
      // DQ bouts are kept out of fighter statkeeping (they remain in the box
      // score above so the team match total still includes their points).
      if (!isDq) {
        // Points Earned is each fighter's own score in the bout; the opponent's
        // is the points-against side.
        addHistory(fighter1, team1, fighter2, team2, r1, netPts1, pts1, pts2);
        addHistory(fighter2, team2, fighter1, team1, r2, netPts2, pts2, pts1);
      }
    });

    boxScore.sort((a, b) => a.round - b.round);

    // Use Match Result column directly — it reflects the actual team-level outcome
    // (TBL decides winners by total points, not bout count, so counting round wins is wrong).
    // Fall back to round-win count only if the column is missing.
    const team1AnyRow = matchRows.find((r) => teamOf(r) === team1);
    const team2AnyRow = matchRows.find((r) => teamOf(r) === team2);

    const mr1Raw = (team1AnyRow ? pick(team1AnyRow, 'Match Result') : '').trim().toUpperCase();
    const mr2Raw = (team2AnyRow ? pick(team2AnyRow, 'Match Result') : '').trim().toUpperCase();

    let result1: 'W' | 'L' | 'D' = mr1Raw === 'W' ? 'W' : mr1Raw === 'L' ? 'L'
      : (wins1 > wins2 ? 'W' : wins1 < wins2 ? 'L' : 'D');
    let result2: 'W' | 'L' | 'D' = mr2Raw === 'W' ? 'W' : mr2Raw === 'L' ? 'L'
      : (wins2 > wins1 ? 'W' : wins2 < wins1 ? 'L' : 'D');

    // Use Match PF/PA for accurate total points (these are pre-aggregated in the sheet)
    const rawPF1 = safeNum(team1AnyRow ? pick(team1AnyRow, 'Match PF') : '');
    const rawPF2 = safeNum(team2AnyRow ? pick(team2AnyRow, 'Match PF') : '');
    const pf1 = rawPF1 || boxScore.reduce((s, r) => s + r.score1, 0);
    const pf2 = rawPF2 || boxScore.reduce((s, r) => s + r.score2, 0);

    // Tied totals are a draw regardless of what the upstream Match Result
    // column says — the scoreboard is the source of truth.
    if (pf1 > 0 || pf2 > 0) {
      if (Math.abs(pf1 - pf2) < 0.0001) {
        result1 = 'D';
        result2 = 'D';
      }
    }

    // Store a version of the boxScore oriented from each team's perspective
    // (score1 always = "our" team, score2 = opponent) so displays are never inverted.
    const flippedBoxScore = boxScore.map((r) => ({
      ...r,
      score1: r.score2,
      score2: r.score1,
      fighter1: r.fighter2,
      fighter2: r.fighter1,
    }));

    const addTeamMatch = (team: string, opp: string, result: 'W' | 'L' | 'D', pf: number, pa: number, bs: BoxScoreRound[]) => {
      if (!teamMatches[team]) teamMatches[team] = [];
      const exists = teamMatches[team].some((m) => m.date === date && m.opponent === opp);
      if (!exists) {
        teamMatches[team].push({ date, opponent: opp, result, pf, pa, boxScore: bs, matchIndex: safeInt(matchId), phase: gamePhase });
      }
    };

    addTeamMatch(team1, team2, result1, pf1, pf2, boxScore);
    addTeamMatch(team2, team1, result2, pf2, pf1, flippedBoxScore);
  });

  // Sort fighter history by date desc, then Round ID desc. Round ID is the
  // unique, monotonic bout identifier from the Data tab (column H), so it
  // orders same-date bouts (Launch -> Middle -> Money) correctly without
  // relying on the per-match Round Num which can collide across matches.
  Object.keys(fighterHistory).forEach((slug) => {
    fighterHistory[slug].sort((a, b) => {
      const dateDiff = new Date(b.date).getTime() - new Date(a.date).getTime();
      if (dateDiff !== 0) return dateDiff;
      return b.roundId - a.roundId;
    });
  });
  Object.keys(teamMatches).forEach((team) => {
    teamMatches[team].sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime());
  });

  // Finalize each fighter's team(s) to the one they appeared for most often —
  // overall, and within each phase.
  const mostFrequent = (counts: Record<string, number>): string | undefined => {
    let best: string | undefined;
    let bestN = -1;
    for (const [t, c] of Object.entries(counts)) {
      if (c > bestN) {
        bestN = c;
        best = t;
      }
    }
    return best;
  };
  Object.keys(fighterIdentity).forEach((slug) => {
    const t = teamTally[slug] ?? { all: {}, regular: {}, playoffs: {} };
    fighterIdentity[slug].team = mostFrequent(t.all) ?? fighterIdentity[slug].team;
    fighterIdentity[slug].regularTeam = mostFrequent(t.regular);
    fighterIdentity[slug].playoffTeam = mostFrequent(t.playoffs);
  });

  return { teamMatches, fighterHistory, fighterIdentity, fighterIds, fighterAliases, fighterIdReport };
}

// ─── Streak Calculators ────────────────────────────────────────────────────────
export function calcFighterStreak(history: FightHistory[]): string {
  if (!history.length) return '';
  const sorted = [...history].sort((a, b) => {
    const dateDiff = new Date(b.date).getTime() - new Date(a.date).getTime();
    if (dateDiff !== 0) return dateDiff;
    return b.roundId - a.roundId;
  });
  const first = sorted[0].result;
  let count = 0;
  for (const h of sorted) {
    if (h.result === first) count++;
    else break;
  }
  return `${first}${count}`;
}

export function calcTeamStreak(matches: TeamMatch[]): string {
  if (!matches.length) return '';
  const sorted = [...matches].sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime());
  const first = sorted[0].result;
  let count = 0;
  for (const m of sorted) {
    if (m.result === first) count++;
    else break;
  }
  return `${first}${count}`;
}

// ─── Results extractor ────────────────────────────────────────────────────────
// Deduplicate teamMatches (each match is stored once per team) into a flat
// list of unique match results, sorted by date descending.
export function extractUniqueMatches(teamMatches: Record<string, TeamMatch[]>): MatchResult[] {
  const seen = new Set<number>();
  const results: MatchResult[] = [];

  Object.entries(teamMatches).forEach(([team, matches]) => {
    matches.forEach((match) => {
      if (seen.has(match.matchIndex)) return;
      seen.add(match.matchIndex);

      const wins1 = match.boxScore.filter((r) => r.winner === r.fighter1).length;
      const wins2 = match.boxScore.filter((r) => r.winner === r.fighter2).length;

      results.push({
        matchIndex: match.matchIndex,
        date: match.date,
        team1: team,
        team2: match.opponent,
        score1: match.pf,
        score2: match.pa,
        wins1,
        wins2,
        result: match.result,
        boxScore: match.boxScore,
        phase: match.phase,
      });
    });
  });

  return results.sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime());
}

// ─── Schedule Parser ──────────────────────────────────────────────────────────
// Expected columns: Week | Date | Time | Team 1 | Team 2 | Venue Name | Venue City | Status | Match ID
function parseSchedule(rows: string[][]): ScheduleEntry[] {
  if (rows.length === 0) return [];

  // Find header row (contains "Date" or "Team 1")
  let headerRowIndex = 0;
  for (let i = 0; i < Math.min(rows.length, 5); i++) {
    if (rows[i].some((c) => /date/i.test(c) || /team/i.test(c))) {
      headerRowIndex = i;
      break;
    }
  }

  const objects = toObjects(rows, headerRowIndex);

  return objects
    .filter((r) => {
      // Skip completely empty rows
      const vals = Object.values(r).map((v) => v.trim()).filter(Boolean);
      return vals.length > 0;
    })
    .map((r) => {
      const team1Raw = (r['Team 1'] || r['Team1'] || '').trim();
      const team2Raw = (r['Team 2'] || r['Team2'] || '').trim();
      const matchIdRaw = (r['Match ID'] || r['MatchID'] || r['Match Id'] || '').trim();
      return {
        week: safeInt(r['Week'] || r['Wk'] || '0'),
        date: (r['Date'] || '').trim(),
        time: (r['Time'] || '').trim(),
        team1: team1Raw,
        team2: team2Raw,
        venueName: (r['Venue Name'] || r['Venue'] || '').trim(),
        venueCity: (r['Venue City'] || r['City'] || '').trim(),
        status: (r['Status'] || 'Upcoming').trim(),
        matchIndex: matchIdRaw ? safeInt(matchIdRaw) || null : null,
      } satisfies ScheduleEntry;
    })
    .filter((e) => e.team1 || e.team2); // must have at least one team
}

// ─── Highlights Parser ────────────────────────────────────────────────────────
// Expected columns: Page | Label | URL | Type
// Page: team slug (e.g. "dallas"), matchIndex as string (e.g. "7"), or "home"
function parseHighlights(rows: string[][]): HighlightEntry[] {
  if (rows.length === 0) return [];
  let headerRowIndex = 0;
  for (let i = 0; i < Math.min(rows.length, 5); i++) {
    if (rows[i].some((c) => /page|label|url|type/i.test(c))) {
      headerRowIndex = i;
      break;
    }
  }
  const objects = toObjects(rows, headerRowIndex);
  return objects
    .filter((r) => r['URL'] && r['URL'].trim())
    .map((r) => ({
      page:  (r['Page']  || '').trim().toLowerCase(),
      label: (r['Label'] || '').trim(),
      url:   (r['URL']   || '').trim(),
      type:  (r['Type']  || '').trim().toLowerCase(),
    } satisfies HighlightEntry));
}

// ─── Awards Parser ────────────────────────────────────────────────────────────
// Expected columns: Season | Award | Winner | Team | Notes
function parseAwards(rows: string[][]): AwardEntry[] {
  if (rows.length === 0) return [];
  let headerRowIndex = 0;
  for (let i = 0; i < Math.min(rows.length, 5); i++) {
    if (rows[i].some((c) => /season|award|winner/i.test(c))) {
      headerRowIndex = i;
      break;
    }
  }
  const objects = toObjects(rows, headerRowIndex);
  return objects
    .map((r) => ({
      season: safeInt(r['Season'] || r['Year'] || ''),
      award: (r['Award'] || '').trim(),
      winner: (r['Winner'] || '').trim(),
      team: (r['Team'] || '').trim(),
      notes: (r['Notes'] || '').trim(),
    } satisfies AwardEntry))
    .filter((a) => a.season > 0 && a.award && a.winner);
}

// ─── Main export ───────────────────────────────────────────────────────────────
// getAllData(season?) loads one season's sheet (default: the current season).
// Wrapped in React cache so multiple call sites within a single request tree
// (e.g. layout + page + an internal API hop) reuse one fetch+parse pass
// instead of re-running the whole pipeline. Cache is per-request, not shared
// across users — Vercel ISR + the per-fetch revalidate window handle the
// across-request caching. Finished seasons are cached for a day.
export function getAllData(season?: string | null): Promise<ParsedSheetData> {
  return loadSeasonData(normalizeSeasonId(season) ?? currentSeason().id);
}

/** Every season that has data, oldest first. Seasons whose sheet is empty or unreachable are left out. */
export async function getAllSeasonsData(): Promise<{ season: SeasonDef; data: ParsedSheetData }[]> {
  const all = await Promise.all(SEASONS.map(async (season) => ({ season, data: await getAllData(season.id) })));
  return all.filter(({ data }) => data.teams.length > 0 || Object.keys(data.teamMatches).length > 0);
}

const loadSeasonData = cache(async (seasonId: string): Promise<ParsedSheetData> => {
  const season = getSeason(seasonId) ?? currentSeason();
  const ttl = sheetRevalidateSeconds(season);
  const SHEETS = Object.fromEntries(
    (['fighters', 'teams', 'matches', 'schedule', 'highlights', 'awards'] as const).map((t) => [t, sheetCsvUrl(season, t)]),
  ) as Record<SheetTab, string>;
  // Each CSV fetch has its own fallback so one bad source (rename, network,
  // rate limit) can't take down every page that uses getAllData.
  const emptyRows: string[][] = [];
  const [fighterRawRows, teamRawRows, matchFetch, scheduleRawRows, highlightsRawRows, awardsRawRows] = await Promise.all([
    fetchRawCSV(SHEETS.fighters, ttl).catch((err) => {
      console.error('[getAllData] fighters CSV fetch failed:', err);
      return emptyRows;
    }),
    fetchRawCSV(SHEETS.teams, ttl).catch((err) => {
      console.error('[getAllData] teams CSV fetch failed:', err);
      return emptyRows;
    }),
    fetchRawCSVWithMeta(SHEETS.matches, ttl).catch((err) => {
      console.error('[getAllData] matches CSV fetch failed:', err);
      return { rows: emptyRows, lastModified: null, fetchedAt: null };
    }),
    fetchRawCSV(SHEETS.schedule, ttl).catch((err) => {
      console.error('[getAllData] schedule CSV fetch failed:', err);
      return emptyRows;
    }),
    fetchRawCSV(SHEETS.highlights, ttl).catch((err) => {
      console.error('[getAllData] highlights CSV fetch failed:', err);
      return emptyRows;
    }),
    fetchRawCSV(SHEETS.awards, ttl).catch((err) => {
      console.error('[getAllData] awards CSV fetch failed:', err);
      return emptyRows;
    }),
  ]);
  const matchRawRows = matchFetch.rows;

  // Wrap every parser so a single header-rename or malformed row doesn't
  // throw out of the data layer. Each returns the empty shape of its output.
  //
  // The Fighter Stats tab now supplies only the "Last Updated" date and each
  // fighter's Instagram URL — every actual fighter stat is derived from the
  // Data tab further below. Both reads are defensive so a socials/date failure
  // never blocks the derived stats.
  let lastUpdated = '';
  try {
    lastUpdated = parseLastUpdated(fighterRawRows);
  } catch (err) {
    console.error('[getAllData] parseLastUpdated threw:', err);
  }
  let socials = new Map<string, string>();
  try {
    socials = parseFighterSocials(fighterRawRows);
  } catch (err) {
    console.error('[getAllData] parseFighterSocials threw:', err);
  }
  let fighterProfiles: Record<string, FighterProfileExtras> = {};
  try {
    fighterProfiles = parseFighterProfiles(fighterRawRows);
  } catch (err) {
    console.error('[getAllData] parseFighterProfiles threw:', err);
  }

  // Admin-managed Instagram overrides from Supabase (`fighter_socials`). A row
  // here wins over the sheet value (even when cleared to empty). Defensive: a
  // Supabase outage or missing env vars just leaves the sheet values in place.
  try {
    const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
    const anon = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
    if (url && anon) {
      const sb = createSupabaseClient(url, anon);
      // Same fail-fast rule as the CSV fetches: never let a hung read stall
      // static generation.
      const { data: rows, error } = await Promise.race([
        sb.from('fighter_socials').select('fighter_slug, instagram'),
        new Promise<{ data: null; error: Error }>((resolve) =>
          setTimeout(() => resolve({ data: null, error: new Error('fighter_socials timeout') }), 8_000),
        ),
      ]);
      if (!error && rows) {
        for (const r of rows as { fighter_slug: string; instagram: string | null }[]) {
          socials.set(r.fighter_slug, r.instagram ?? '');
        }
      }
    }
  } catch (err) {
    console.error('[getAllData] fighter_socials read failed:', err);
  }

  let teams: TeamStanding[] = [];
  try {
    teams = parseTeams(teamRawRows);
  } catch (err) {
    console.error('[getAllData] parseTeams threw:', err);
  }

  let teamMatches: Record<string, TeamMatch[]> = {};
  let fighterHistory: Record<string, FightHistory[]> = {};
  let fighterIdentity: Record<string, FighterIdentity> = {};
  let fighterIds: Record<string, string> = {};
  let fighterAliases: Record<string, string> = {};
  let fighterIdReport: FighterIdReport | null = null;
  try {
    const parsed = parseMatchData(matchRawRows);
    teamMatches = parsed.teamMatches;
    fighterHistory = parsed.fighterHistory;
    fighterIdentity = parsed.fighterIdentity;
    fighterIds = parsed.fighterIds;
    fighterAliases = parsed.fighterAliases;
    fighterIdReport = parsed.fighterIdReport;
  } catch (err) {
    console.error('[getAllData] parseMatchData threw:', err);
  }

  // The Fighter Stats tab and Supabase key Instagram/bio/photo by name slug.
  // If that tab spells a fighter differently from their official (ID) name,
  // carry the value over to the official slug.
  for (const [alias, official] of Object.entries(fighterAliases)) {
    if (socials.has(alias) && !socials.has(official)) socials.set(official, socials.get(alias)!);
    if (fighterProfiles[alias] && !fighterProfiles[official]) fighterProfiles[official] = fighterProfiles[alias];
  }

  // When the stats data (the Data tab — the source of every stat) was last
  // updated, for the public API. Only set when that tab actually parsed into
  // at least one match, so a failed or empty fetch never claims to be fresh.
  // Prefers Google's own modified time; otherwise falls back to when the CSV
  // was last downloaded from Google. The site's `lastUpdated` (the sheet's
  // hand-typed stamp) is separate and unchanged.
  const parsedOk = Object.keys(teamMatches).length > 0;
  const dataUpdated: ParsedSheetData['dataUpdated'] =
    parsedOk && matchFetch.lastModified
      ? { at: matchFetch.lastModified, source: 'sheet_modified' }
      : parsedOk && matchFetch.fetchedAt
      ? { at: matchFetch.fetchedAt, source: 'data_fetched' }
      : { at: null, source: null };

  // ─── Derive the fighter roster + all stats (incl. WAR) from the Data tab ───
  // buildFighters recomputes wins/losses/record/net-pts/NPPR/win%/rounds from
  // each fighter's bouts and computes WAR from league baselines — one derivation
  // per scope. Instagram (the only non-Data-tab field) is merged in by slug.
  const uniqueMatches = extractUniqueMatches(teamMatches);
  const mergeInstagram = (arr: FighterStat[]): FighterStat[] =>
    socials.size === 0
      ? arr
      : arr.map((f) =>
          socials.has(f.slug) ? { ...f, instagram: socials.get(f.slug) } : f,
        );
  const fighters = mergeInstagram(
    buildFighters(fighterIdentity, fighterHistory, uniqueMatches, 'all'),
  );
  const fightersByPhase = {
    regular: mergeInstagram(
      buildFighters(fighterIdentity, fighterHistory, uniqueMatches, 'regular'),
    ),
    playoffs: mergeInstagram(
      buildFighters(fighterIdentity, fighterHistory, uniqueMatches, 'playoffs'),
    ),
  };

  // Recompute team streaks from the bout-by-bout match data so draws ("D1")
  // surface even when the upstream Standings sheet only tracks W/L.
  teams = teams.map((t) => {
    const matches = teamMatches[t.team];
    if (!matches || matches.length === 0) return t;
    return { ...t, streak: calcTeamStreak(matches) };
  });

  let schedule: ReturnType<typeof parseSchedule> = [];
  try { schedule = parseSchedule(scheduleRawRows); } catch (err) {
    console.error('[getAllData] parseSchedule threw:', err);
  }
  let highlights: HighlightEntry[] = [];
  try { highlights = parseHighlights(highlightsRawRows); } catch (err) {
    console.error('[getAllData] parseHighlights threw:', err);
  }
  let awards: AwardEntry[] = [];
  try { awards = parseAwards(awardsRawRows); } catch (err) {
    console.error('[getAllData] parseAwards threw:', err);
  }

  // Recompute streak from match data when available — sheet value may be stale.
  // Fall back to the sheet's Streak column if match data is missing so the
  // column doesn't go blank when upstream parsing breaks.
  teams.forEach((t) => {
    let matches = teamMatches[t.team];
    if (!matches || matches.length === 0) {
      const key = Object.keys(teamMatches).find(
        (k) => k === t.team || t.team.startsWith(k) || k.startsWith(t.team)
      );
      matches = key ? teamMatches[key] : [];
    }
    if (matches && matches.length > 0) {
      t.streak = calcTeamStreak(matches);
    }
    // else: keep the sheet value from parseTeams
  });

  return {
    season: season.id,
    fighters,
    fightersByPhase,
    teams,
    teamMatches,
    fighterHistory,
    fighterIds,
    fighterAliases,
    fighterIdReport,
    fighterProfiles,
    schedule,
    highlights,
    awards,
    lastUpdated,
    dataUpdated,
  };
});

export async function getFighterBySlug(slug: string) {
  const data = await getAllData();
  const fighter = data.fighters.find((f) => f.slug === slug);
  if (!fighter) return null;

  // Join the schedule's week onto each bout by Match ID. The Data tab doesn't
  // carry a week column, but the Schedule tab does — and both key off Match ID
  // (matchIndex), so a match maps cleanly to a single week. Bouts whose match
  // isn't on the schedule keep week undefined and render as "—".
  const weekByMatch = new Map<number, number>();
  for (const s of data.schedule) {
    if (s.matchIndex != null && s.week > 0) weekByMatch.set(s.matchIndex, s.week);
  }
  const rawHistory = data.fighterHistory[slug] || [];
  const history = rawHistory.map((h) => {
    const week = weekByMatch.get(h.matchIndex);
    return week != null ? { ...h, week } : h;
  });
  const streak = calcFighterStreak(history);

  // 1-based rank within the WAR leaderboard so the profile eyebrow can read
  // "FIGHTER · #N WAR · STREAK W5" alongside the rest of the Gazette tokens.
  const byWar = [...data.fighters].sort((a, b) => b.war - a.war);
  const warRank = byWar.findIndex((f) => f.slug === slug) + 1; // 0 → unranked

  // Resolve full team name: the Leaderboard tab may store abbreviated names
  // (e.g. "Las Vegas") while the Standings tab has the full name ("Las Vegas Hustle").
  const fullTeamName =
    data.teams.find(
      (t) =>
        t.team === fighter.team ||
        t.team.startsWith(fighter.team) ||
        fighter.team.startsWith(t.team)
    )?.team ?? fighter.team;

  // Per-phase stat objects for the profile's Regular/Playoffs toggle. Null when
  // the fighter has no bouts in that phase.
  const regular = data.fightersByPhase.regular.find((f) => f.slug === slug) ?? null;
  const playoffs = data.fightersByPhase.playoffs.find((f) => f.slug === slug) ?? null;

  return { fighter, regular, playoffs, history, streak, fullTeamName, warRank };
}

export async function getTeamBySlug(slug: string) {
  const data = await getAllData();
  const team = data.teams.find((t) => t.slug === slug);
  if (!team) return null;
  const matches = data.teamMatches[team.team] || [];
  const streak = team.streak || calcTeamStreak(matches);

  // Roster: fighters whose team matches (handles abbreviated names like "Las Vegas" vs "Las Vegas Hustle")
  // Anyone who fought at least one round for this team (fighters are sometimes
  // moved between teams), matched with prefix rules because team names vary
  // between tabs ("Las Vegas" vs "Las Vegas Hustle").
  const sameTeam = (t: string) => t === team.team || team.team.startsWith(t) || t.startsWith(team.team);
  const roster = data.fighters.filter(
    (f) => sameTeam(f.team) || (f.teams ?? []).some((s) => sameTeam(s.team)),
  );

  // Next upcoming match from schedule
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const teamNameLower = team.team.toLowerCase();
  const nextMatch = data.schedule
    .filter((s) => {
      if (s.status.toLowerCase() !== 'upcoming') return false;
      const t1 = s.team1.toLowerCase();
      const t2 = s.team2.toLowerCase();
      return (
        teamNameLower.startsWith(t1) || t1.startsWith(teamNameLower.split(' ')[0]) ||
        teamNameLower.startsWith(t2) || t2.startsWith(teamNameLower.split(' ')[0])
      );
    })
    .sort((a, b) => new Date(a.date).getTime() - new Date(b.date).getTime())[0] ?? null;

  const teamHighlights = data.highlights.filter((h) => h.page === slug || h.page === team.slug);

  return { team: { ...team, streak }, matches, roster, nextMatch, highlights: teamHighlights };
}

export async function getMatchByIndex(matchIndex: number) {
  const data = await getAllData();
  const allMatches = extractUniqueMatches(data.teamMatches);
  const match = allMatches.find((m) => m.matchIndex === matchIndex) ?? null;
  if (!match) return null;
  const scheduleEntry = data.schedule.find((s) => s.matchIndex === matchIndex) ?? null;
  const highlights = data.highlights.filter((h) => h.page === String(matchIndex));
  return { match, scheduleEntry, highlights };
}
