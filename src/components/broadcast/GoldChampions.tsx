// The gold "every champion" bar: one cell per season with the MegaBrawl
// champion and that season's MVP. Closes the home page; links to /awards.
import Link from 'next/link';
import { TeamLogo } from './TeamLogo';
import type { Champion } from '@/lib/broadcast';

export function GoldChampions({ champions }: { champions: Champion[] }) {
  if (champions.length === 0) return null;
  return (
    <Link href="/awards" className="bc-gold" aria-label="Every TBL champion">
      <span className="bc-gold__lab">
        Every champion
      </span>
      {champions.map((c) => (
        <span className="bc-gold__cell" key={c.year}>
          <small>
            Season {c.season}, {c.final}
          </small>
          <b><TeamLogo team={c.team} size={22} />{c.team}</b>
          <span>{c.mvp ? `MVP ${c.mvp}` : c.awardsPending ? 'Awards to be announced' : `${c.year}`}</span>
        </span>
      ))}
    </Link>
  );
}
