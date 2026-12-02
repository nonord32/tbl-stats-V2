'use client';
// Plays a fighter's clips back to back in YouTube's embedded player, with a
// short title card before each one. Uses the official IFrame Player API.
import { useCallback, useEffect, useRef, useState } from 'react';
import type { ReelClip } from '@/lib/reels';

type YTPlayer = {
  loadVideoById: (o: { videoId: string; startSeconds: number; endSeconds: number }) => void;
  playVideo: () => void;
  pauseVideo: () => void;
  destroy: () => void;
};
declare global {
  interface Window {
    YT?: { Player: new (el: HTMLElement, o: object) => YTPlayer; PlayerState: { ENDED: number } };
    onYouTubeIframeAPIReady?: () => void;
  }
}

function loadApi(): Promise<void> {
  return new Promise((resolve) => {
    if (window.YT?.Player) return resolve();
    const prev = window.onYouTubeIframeAPIReady;
    window.onYouTubeIframeAPIReady = () => { prev?.(); resolve(); };
    if (!document.querySelector('script[data-yt-api]')) {
      const s = document.createElement('script');
      s.src = 'https://www.youtube.com/iframe_api';
      s.dataset.ytApi = '1';
      document.head.appendChild(s);
    }
  });
}

const fmt = (s: number) => {
  const h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), x = s % 60;
  return `${h}:${String(m).padStart(2, '0')}:${String(x).padStart(2, '0')}`;
};

export function ReelPlayer(props: {
  name: string;
  team: string;
  color: string;
  weightClass: string;
  stats: { label: string; value: string }[];
  clips: ReelClip[];
  profileHref: string;
}) {
  const { name, team, color, weightClass, stats, clips, profileHref } = props;
  const host = useRef<HTMLDivElement>(null);
  const player = useRef<YTPlayer | null>(null);
  const [idx, setIdx] = useState(-1); // -1 = not started
  const [card, setCard] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const idxRef = useRef(-1);

  const playClip = useCallback((i: number) => {
    if (i >= clips.length) { setIdx(clips.length); return; }
    idxRef.current = i;
    setIdx(i);
    setCard(true);
    window.setTimeout(() => {
      setCard(false);
      const c = clips[i];
      player.current?.loadVideoById({ videoId: c.youtubeId, startSeconds: c.start, endSeconds: c.end });
    }, 2200);
  }, [clips]);

  useEffect(() => {
    let alive = true;
    loadApi().then(() => {
      if (!alive || !host.current || !window.YT) return;
      player.current = new window.YT.Player(host.current, {
        width: '100%',
        height: '100%',
        playerVars: { rel: 0, modestbranding: 1, playsinline: 1 },
        events: {
          onStateChange: (e: { data: number }) => {
            if (e.data === window.YT!.PlayerState.ENDED && idxRef.current >= 0) playClip(idxRef.current + 1);
          },
          onError: (e: { data: number }) => setError(
            e.data === 101 || e.data === 150 || e.data === 153
              ? 'YouTube would not play this video here (embedding is off or blocked for this page).'
              : `YouTube player error ${e.data}.`
          ),
        },
      });
    });
    return () => { alive = false; player.current?.destroy(); };
  }, [playClip]);

  const total = clips.reduce((a, c) => a + (c.end - c.start), 0);
  const cur = idx >= 0 && idx < clips.length ? clips[idx] : null;

  return (
    <main style={{ background: '#0b0b10', color: '#f5f5f7', minHeight: '100vh', padding: '24px max(5vw,16px) 48px' }}>
      <div style={{ maxWidth: 1100, margin: '0 auto' }}>
        <p style={{ margin: 0, fontSize: 13, color: '#b8b8c4' }}>
          Preview only. Not linked from the site. Clips play from TBL&apos;s YouTube streams.
        </p>
        <header style={{ display: 'flex', flexWrap: 'wrap', gap: 16, alignItems: 'end', justifyContent: 'space-between', margin: '16px 0 20px', borderLeft: `6px solid ${color}`, paddingLeft: 14 }}>
          <div>
            <h1 style={{ margin: 0, fontSize: 'clamp(32px,6vw,52px)', lineHeight: 1.05, letterSpacing: '-.02em' }}>{name}</h1>
            <p style={{ margin: '6px 0 0', color: '#c9c9d4' }}>{team} · {weightClass} · Season 4 regular season highlights</p>
          </div>
          <dl style={{ display: 'flex', flexWrap: 'wrap', gap: 20, margin: 0 }}>
            {stats.map((s) => (
              <div key={s.label}>
                <dt style={{ fontSize: 13, color: '#b8b8c4' }}>{s.label}</dt>
                <dd style={{ margin: 0, fontSize: 26, fontWeight: 700, whiteSpace: 'nowrap' }}>{s.value}</dd>
              </div>
            ))}
          </dl>
        </header>

        <div style={{ position: 'relative', aspectRatio: '16 / 9', background: '#000', borderRadius: 8, overflow: 'hidden' }}>
          <div ref={host} style={{ position: 'absolute', inset: 0 }} />
          {(idx === -1 || card || idx >= clips.length) && (
            <div style={{ position: 'absolute', inset: 0, display: 'grid', placeItems: 'center', textAlign: 'center', padding: 24, background: `linear-gradient(135deg, ${color}, #0b0b10 70%)` }}>
              {idx === -1 && (
                <div>
                  <div style={{ fontSize: 'clamp(28px,5vw,48px)', fontWeight: 800 }}>{name}</div>
                  <p style={{ color: '#e4e4ea' }}>{clips.length} clips · about {Math.round(total / 60)} min</p>
                  <button onClick={() => playClip(0)} style={{ fontSize: 18, padding: '12px 28px', borderRadius: 999, border: 0, background: '#fff', color: '#0b0b10', fontWeight: 700, cursor: 'pointer' }}>Play reel</button>
                </div>
              )}
              {card && cur && (
                <div>
                  <div style={{ fontSize: 15, color: '#e4e4ea' }}>{cur.week ? `Week ${cur.week} · ` : ''}Round {cur.round}</div>
                  <div style={{ fontSize: 'clamp(24px,4.5vw,44px)', fontWeight: 800, margin: '8px 0' }}>vs {cur.opponent}</div>
                  <div style={{ fontSize: 18 }}>{cur.caption}</div>
                </div>
              )}
              {idx >= clips.length && (
                <div>
                  <div style={{ fontSize: 'clamp(28px,5vw,44px)', fontWeight: 800 }}>{name}</div>
                  <p>{stats.map((s) => `${s.label} ${s.value}`).join('   ')}</p>
                  <button onClick={() => playClip(0)} style={{ fontSize: 16, padding: '10px 22px', borderRadius: 999, border: 0, background: '#fff', color: '#0b0b10', fontWeight: 700, cursor: 'pointer' }}>Watch again</button>
                  <p><a href={profileHref} style={{ color: '#fff' }}>Full stats on TBL Stats</a></p>
                </div>
              )}
            </div>
          )}
        </div>
        {error && <p style={{ color: '#ff9b9b' }}>{error}</p>}

        <h2 style={{ fontSize: 20, margin: '28px 0 8px' }}>Cut list</h2>
        <div style={{ overflowX: 'auto' }}>
          <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 15 }}>
            <thead>
              <tr style={{ textAlign: 'left', color: '#b8b8c4' }}>
                <th style={{ padding: 6 }}>#</th><th style={{ padding: 6 }}>Bout</th><th style={{ padding: 6 }}>Result</th><th style={{ padding: 6 }}>In stream</th><th style={{ padding: 6 }} />
              </tr>
            </thead>
            <tbody>
              {clips.map((c, i) => (
                <tr key={i} style={{ borderTop: '1px solid #26262f', background: i === idx ? '#1b1b24' : undefined }}>
                  <td style={{ padding: 6 }}>{i + 1}</td>
                  <td style={{ padding: 6 }}>{c.week ? `Wk ${c.week}, ` : ''}Rd {c.round} vs {c.opponent}</td>
                  <td style={{ padding: 6, whiteSpace: 'nowrap' }}>{c.result} {c.method}</td>
                  <td style={{ padding: 6, whiteSpace: 'nowrap' }}>
                    <a style={{ color: '#9ecbff' }} href={`https://www.youtube.com/watch?v=${c.youtubeId}&t=${c.start}s`} target="_blank" rel="noreferrer">{fmt(c.start)} to {fmt(c.end)}</a>
                  </td>
                  <td style={{ padding: 6 }}><button onClick={() => playClip(i)} style={{ background: 'none', color: '#fff', border: '1px solid #444', borderRadius: 6, padding: '4px 10px', cursor: 'pointer' }}>Play</button></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </main>
  );
}
