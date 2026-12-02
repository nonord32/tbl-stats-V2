// src/lib/videos.ts
//
// Full-match videos on TBL's official YouTube channel (@teamboxingleague,
// Live tab), keyed by season + Match ID. Match IDs restart each season, so a
// lookup always needs both.
//
// The data lives in src/data/match-videos-{season}.json rather than the
// Google Sheet: it was matched once (date + both teams, checked against each
// stream's start time) and only changes if TBL re-uploads a video.
//
// Per-round start times go in each match's `rounds` (Round ID -> seconds into
// the video). Empty until that pass is done; callers fall back to the match.

import videos2026 from '@/data/match-videos-2026.json';
import { CURRENT_SEASON_ID } from '@/lib/seasons';

interface VideoFileEntry {
  youtube_id: string;
  title: string;
  duration_seconds: number;
  rounds: Record<string, number>;
}
interface VideoFile {
  matches: Record<string, VideoFileEntry>;
}

const BY_SEASON: Record<string, VideoFile> = {
  '2026': videos2026 as VideoFile,
};

export interface MatchVideo {
  youtubeId: string;
  url: string;
  title: string;
  durationSeconds: number;
  /** Round ID -> seconds into the video where that round starts. */
  roundStarts: Record<string, number>;
}

const YT_ID = /^[A-Za-z0-9_-]{11}$/;

export function youtubeUrl(youtubeId: string, startSeconds?: number | null): string {
  const t = startSeconds != null && startSeconds > 0 ? `&t=${Math.floor(startSeconds)}s` : '';
  return `https://www.youtube.com/watch?v=${youtubeId}${t}`;
}

/** The full-match video for a match, or null when there isn't one. Never throws. */
export function getMatchVideo(matchIndex: number, season: string = CURRENT_SEASON_ID): MatchVideo | null {
  try {
    const e = BY_SEASON[season]?.matches[String(matchIndex)];
    if (!e || !YT_ID.test(e.youtube_id)) return null;
    return {
      youtubeId: e.youtube_id,
      url: youtubeUrl(e.youtube_id),
      title: e.title,
      durationSeconds: e.duration_seconds,
      roundStarts: e.rounds ?? {},
    };
  } catch {
    return null;
  }
}

/** Link to one round: jumps to its start when known, else the whole match. */
export function roundVideoUrl(video: MatchVideo, roundId: number | null | undefined): string {
  const start = roundId != null ? video.roundStarts[String(roundId)] : undefined;
  return youtubeUrl(video.youtubeId, start);
}

/** matchIndex -> video URL for every match with a video, for client components. */
export function matchVideoUrls(season: string = CURRENT_SEASON_ID): Record<number, string> {
  const out: Record<number, string> = {};
  for (const [id, e] of Object.entries(BY_SEASON[season]?.matches ?? {})) {
    if (YT_ID.test(e.youtube_id)) out[Number(id)] = youtubeUrl(e.youtube_id);
  }
  return out;
}
