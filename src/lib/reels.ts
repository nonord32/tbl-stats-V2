// src/lib/reels.ts
//
// Fighter highlight reels (pilot). A reel is a cut list: clips of a fighter's
// rounds inside TBL's full-match YouTube streams, played back to back in
// YouTube's embedded player. Keyed by Fighter ID; nothing is downloaded.

import reels2026 from '@/data/highlight-reels-2026.json';
import { CURRENT_SEASON_ID } from '@/lib/seasons';
import { getMatchVideo } from '@/lib/videos';
import type { FightHistory } from '@/types';

interface ReelClipEntry {
  match_id: number;
  round_id: number;
  start: number;
  end: number;
  caption: string;
}
interface ReelFile {
  fighters: Record<string, { status?: string; clips: ReelClipEntry[] }>;
}

const BY_SEASON: Record<string, ReelFile> = {
  '2026': reels2026 as ReelFile,
};

export interface ReelClip {
  youtubeId: string;
  start: number;
  end: number;
  caption: string;
  week: number | null;
  round: string;
  opponent: string;
  result: string;
  method: string;
}

/** The reel for a Fighter ID, joined to the bout it shows. Empty when none. */
export function getReel(
  fighterId: string | null,
  history: FightHistory[],
  season: string = CURRENT_SEASON_ID
): ReelClip[] {
  if (!fighterId) return [];
  const entry = BY_SEASON[season]?.fighters[fighterId];
  if (!entry) return [];
  const out: ReelClip[] = [];
  for (const c of entry.clips) {
    const video = getMatchVideo(c.match_id, season);
    if (!video || !(c.end > c.start)) continue;
    const bout = history.find((h) => h.roundId === c.round_id && h.matchIndex === c.match_id);
    if (!bout) continue; // clip must point at one of this fighter's own rounds
    out.push({
      youtubeId: video.youtubeId,
      start: c.start,
      end: c.end,
      caption: c.caption,
      week: bout.week ?? null,
      round: bout.round,
      opponent: bout.opponent,
      result: bout.result,
      method: bout.resultMethod ?? '',
    });
  }
  return out;
}
