// The jumbotron head to head: two fighters on a giant arena screen, each side
// in their team color, with total net points and WAR as the two big
// scoreboard numbers and a few smaller rows underneath. Used on the home page
// and the Compare page. Win rate is deliberately not shown.
import Link from 'next/link';
import { TeamLogo } from './TeamLogo';
import type { ReactNode } from 'react';
import type { FighterStat } from '@/types';
import { getFullTeamName, getTeamColorByName, getTeamSlugByName } from '@/lib/teams';

export interface JumboFighter {
  name: string;
  slug: string;
  id?: string;
  team: string;
  weightClass: string;
  netPts: number;
  war: number;
  nppr: number;
  record: string;
  rounds: number;
}

export function toJumboFighter(f: FighterStat, ids: Record<string, string>): JumboFighter {
  return {
    name: f.name,
    slug: f.slug,
    id: ids[f.slug],
    team: f.team,
    weightClass: (f.weightClass || '').split(',')[0].trim(),
    netPts: f.netPts,
    war: f.war,
    nppr: f.nppr,
    record: f.record,
    rounds: f.rounds,
  };
}

const sign = (n: number) => (n > 0 ? `+${n}` : String(n));
const two = (n: number) => (Number.isFinite(n) ? n.toFixed(2) : '0.00');

function splitName(name: string): [string, string] {
  const parts = name.trim().split(/\s+/);
  if (parts.length === 1) return [parts[0], ''];
  // Keep particles with the last name: "Alexy De La Cruz" -> "Alexy" / "De La Cruz".
  let i = parts.length - 1;
  while (i > 1 && /^(de|la|del|van|von|da|di|el|st\.?)$/i.test(parts[i - 1])) i--;
  return [parts.slice(0, i).join(' '), parts.slice(i).join(' ')];
}

function Side({ f, side }: { f: JumboFighter; side: 'a' | 'b' }) {
  const slug = getTeamSlugByName(f.team);
  const color = getTeamColorByName(f.team) || '#13275e';
  const [first, last] = splitName(f.name);
  const long = Math.max(first.length, last.length);
  return (
    <Link
      href={`/fighters/${f.slug}`}
      className={`bc-jumbo__side bc-jumbo__side--${side}`}
      style={{
        background: `linear-gradient(${side === 'a' ? 135 : 225}deg, ${color}, #050c22 88%)`,
      }}
    >
      <div>
        <div className="bc-jumbo__meta">
          {slug ? getFullTeamName(slug) : f.team}
          {f.weightClass ? `, ${f.weightClass}` : ''}
        </div>
        <div className={`bc-jumbo__name${long > 11 ? ' is-long' : ''}${long > 15 ? ' is-xlong' : ''}`}>
          {first}
          {last && <br />}
          {last}
        </div>
      </div>
      <TeamLogo team={f.team} size={120} className="bc-jumbo__logo" />
    </Link>
  );
}

function win(a: number, b: number, side: 0 | 1) {
  if (a === b) return '';
  return (side === 0) === a > b ? ' is-win' : '';
}

export function Jumbotron({
  a,
  b,
  title,
  footer,
}: {
  a: JumboFighter;
  b: JumboFighter;
  title: string;
  footer?: ReactNode;
}) {
  const big: [string, string, string, number, number][] = [
    ['Total net points', sign(a.netPts), sign(b.netPts), a.netPts, b.netPts],
    ['WAR', two(a.war), two(b.war), a.war, b.war],
  ];
  const small: [string, string, string, number, number][] = [
    ['Record', a.record, b.record, 0, 0],
    ['Net per round', two(a.nppr), two(b.nppr), a.nppr, b.nppr],
    ['Rounds fought', String(a.rounds), String(b.rounds), 0, 0],
  ];
  return (
    <section className="bc-jumbo" aria-label={`${a.name} vs ${b.name}`}>
      <div className="bc-jumbo__grid">
        <Side f={a} side="a" />
        <div className="bc-jumbo__mid">
          <h2 className="bc-jumbo__title">{title}</h2>
          {big.map(([label, av, bv, an, bn]) => (
            <div className="bc-jumbo__big" key={label}>
              <span className={`bc-jumbo__n${win(an, bn, 0)}`}>{av}</span>
              <span className="bc-jumbo__lb">{label}</span>
              <span className={`bc-jumbo__n bc-jumbo__n--r${win(an, bn, 1)}`}>{bv}</span>
            </div>
          ))}
          {small.map(([label, av, bv, an, bn]) => (
            <div className="bc-jumbo__sm" key={label}>
              <span className={win(an, bn, 0)}>{av}</span>
              <span className="bc-jumbo__smlb">{label}</span>
              <span className={win(an, bn, 1)}>{bv}</span>
            </div>
          ))}
          {footer && <div className="bc-jumbo__foot">{footer}</div>}
        </div>
        <Side f={b} side="b" />
      </div>
    </section>
  );
}
