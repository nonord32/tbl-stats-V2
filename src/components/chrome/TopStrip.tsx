// The Broadcast score bug: the latest final, styled like a TV score graphic.
// Sits under the top nav on every page. Data comes from the root layout
// (getScoreBug), so it is always the real latest result; with no data the bug
// falls back to a plain league label.
import Link from 'next/link';
import type { ScoreBug } from '@/lib/broadcast';

export function TopStrip({ bug }: { bug: ScoreBug | null }) {
  if (!bug) {
    return (
      <div className="bc-bug" aria-label="Team Boxing League">
        <span className="bc-bug__k">TEAM BOXING LEAGUE</span>
        <span className="bc-bug__m">Stats, standings and results</span>
      </div>
    );
  }
  return (
    <div className="bc-bug" aria-label={`Latest result: ${bug.headline}`}>
      <Link href={bug.matchHref} className="bc-bug__k">{bug.label}</Link>
      <Link href={bug.matchHref} className={`bc-bug__t${bug.a.won ? ' is-win' : ''}`}>
        {bug.a.abbr} <b>{bug.a.score}</b>
      </Link>
      <Link href={bug.matchHref} className={`bc-bug__t${bug.b.won ? ' is-win' : ''}`}>
        {bug.b.abbr} <b>{bug.b.score}</b>
      </Link>
      <span className="bc-bug__m">{bug.headline}</span>
      {bug.watchUrl && (
        <a className="bc-bug__y" href={bug.watchUrl} target="_blank" rel="noopener noreferrer">
          Watch
        </a>
      )}
    </div>
  );
}
