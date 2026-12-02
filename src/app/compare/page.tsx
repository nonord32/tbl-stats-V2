// /compare: any two fighters, head to head (the "Tale of the Tape").
//
// ?a= and ?b= take a Fighter ID or a name slug (same rules as /api/v1), and
// ?scope=all switches from regular season to the full season. With no params
// the page opens on the same featured matchup as the home jumbotron.
import type { Metadata } from 'next';
import Link from 'next/link';
import { getAllData } from '@/lib/data';
import { aggregateFightersByPhase } from '@/lib/phaseStats';
import { findFighterSlug } from '@/lib/api/v1';
import { pickFeaturedMatchup } from '@/lib/broadcast';
import { getFullTeamName, getTeamSlugByName } from '@/lib/teams';
import { Jumbotron, toJumboFighter } from '@/components/broadcast/Jumbotron';
import { PageHeader } from '@/components/chrome/PageHeader';
import { ComparePicker, type PickerOption } from './ComparePicker';
import type { FighterStat, FightHistory } from '@/types';

export const revalidate = 300;

export const metadata: Metadata = {
  title: 'Compare Fighters',
  description:
    'Put any two Team Boxing League fighters side by side: total net points, WAR, record, net points per round and every time they met.',
  alternates: { canonical: '/compare' },
};

const sign = (n: number) => (n > 0 ? `+${n}` : String(n));
const two = (n: number) => (Number.isFinite(n) ? n.toFixed(2) : '0.00');
const WC_ORDER = [
  'Bantamweight', 'Featherweight', 'Lightweight', 'Super Lightweight', 'Welterweight', 'Super Welterweight',
  'Middleweight', 'Super Middleweight', 'Light Heavyweight', 'Cruiserweight', 'Heavyweight',
];
const wcOf = (f: FighterStat) => (f.weightClass || 'Other').split(',')[0].trim();

type Row = { label: string; a: string; b: string; an?: number; bn?: number; lowerWins?: boolean };

export default async function ComparePage({
  searchParams,
}: {
  searchParams: { a?: string; b?: string; scope?: string };
}) {
  const data = await getAllData();
  const scope = searchParams.scope === 'all' ? 'all' : 'regular';
  const pool =
    scope === 'all'
      ? data.fighters
      : aggregateFightersByPhase(data.fighters, data.fightersByPhase, data.fighterHistory, 'regular');
  const usable = pool.filter((f) => f.rounds > 0);
  const bySlug = new Map(usable.map((f) => [f.slug, f]));

  const resolve = (q?: string) => {
    if (!q) return null;
    const slug = findFighterSlug(data, q);
    return slug ? bySlug.get(slug) ?? null : null;
  };
  const featured = pickFeaturedMatchup(usable);
  let fa = resolve(searchParams.a) ?? featured?.[0] ?? usable[0];
  // With only ?a=, the opponent is the best fighter (by net points) in A's
  // weight class, so "Compare with another fighter" opens on a real matchup.
  const sameClass = fa
    ? [...usable]
        .filter((f) => f.slug !== fa!.slug && wcOf(f) === wcOf(fa!))
        .sort((x, y) => y.netPts - x.netPts)[0]
    : undefined;
  let fb =
    resolve(searchParams.b) ??
    (searchParams.a ? sameClass : undefined) ??
    (featured && featured[1].slug !== fa?.slug ? featured[1] : undefined) ??
    usable.find((f) => f.slug !== fa?.slug);
  if (fa && fb && fa.slug === fb.slug) fb = usable.find((f) => f.slug !== fa!.slug);

  const ids = data.fighterIds ?? {};
  const options: PickerOption[] = [...usable]
    .sort((x, y) => {
      const ox = WC_ORDER.indexOf(wcOf(x));
      const oy = WC_ORDER.indexOf(wcOf(y));
      return (ox === -1 ? 99 : ox) - (oy === -1 ? 99 : oy) || x.name.localeCompare(y.name);
    })
    .map((f) => ({
      slug: f.slug,
      group: wcOf(f),
      label: `${f.name}${ids[f.slug] ? ` #${ids[f.slug]}` : ''}, ${getFullTeamName(getTeamSlugByName(f.team)) || f.team}`,
    }));

  if (!fa || !fb) {
    return (
      <div className="bc-page">
        <PageHeader variant="plain" eyebrow="Head to head" title="Compare fighters" subtitle="Fighter data is not available right now." />
      </div>
    );
  }

  const A = toJumboFighter(fa, ids);
  const B = toJumboFighter(fb, ids);

  const rows: Row[] = [
    { label: 'Total net points', a: sign(fa.netPts), b: sign(fb.netPts), an: fa.netPts, bn: fb.netPts },
    { label: 'WAR', a: two(fa.war), b: two(fb.war), an: fa.war, bn: fb.war },
    { label: 'Net points per round', a: two(fa.nppr), b: two(fb.nppr), an: fa.nppr, bn: fb.nppr },
    { label: 'Record', a: fa.record, b: fb.record },
    { label: 'Rounds fought', a: String(fa.rounds), b: String(fb.rounds) },
    { label: 'Points scored', a: String(fa.pointsFor), b: String(fb.pointsFor), an: fa.pointsFor, bn: fb.pointsFor },
    { label: 'Points allowed', a: String(fa.pointsAgainst), b: String(fb.pointsAgainst), an: fa.pointsAgainst, bn: fb.pointsAgainst, lowerWins: true },
    { label: 'KO / TKO', a: String(fa.koTko), b: String(fb.koTko), an: fa.koTko, bn: fb.koTko },
    { label: 'Knockdowns', a: String(fa.knockdowns), b: String(fb.knockdowns), an: fa.knockdowns, bn: fb.knockdowns },
    {
      label: 'Teams',
      a: (fa.teams ?? [{ team: fa.team }]).map((t) => getFullTeamName(getTeamSlugByName(t.team)) || t.team).join(', '),
      b: (fb.teams ?? [{ team: fb.team }]).map((t) => getFullTeamName(getTeamSlugByName(t.team)) || t.team).join(', '),
    },
  ];
  const winCls = (r: Row, side: 0 | 1) => {
    if (r.an == null || r.bn == null || r.an === r.bn) return '';
    const aBetter = r.lowerWins ? r.an < r.bn : r.an > r.bn;
    return (side === 0) === aBetter ? ' is-win' : '';
  };

  // Every bout where these two met, from A's side. Opponents are matched by
  // slug through the alias map, never by the raw typed name.
  const aliases = data.fighterAliases ?? {};
  const toOfficial = (name: string) => {
    const s = name.trim().toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
    return aliases[s] ?? s;
  };
  const met: FightHistory[] = (data.fighterHistory[fa.slug] ?? []).filter(
    (h) => toOfficial(h.opponent) === fb.slug && (scope === 'all' || h.phase === 'regular'),
  );

  const scopeLink = (s: string) => {
    const q = new URLSearchParams({ a: fa!.slug, b: fb!.slug });
    if (s !== 'regular') q.set('scope', s);
    return `/compare?${q.toString()}`;
  };

  return (
    <div className="bc-page">
      <PageHeader
        variant="plain"
        eyebrow="Head to head"
        title="Compare fighters"
        subtitle="Pick any two fighters. Total net points and WAR lead the board."
      />
      <ComparePicker options={options} a={fa.slug} b={fb.slug} scope={scope} />
      <div className="bc-scope">
        <Link href={scopeLink('regular')} className={scope === 'regular' ? 'is-on' : ''}>Regular season</Link>
        <Link href={scopeLink('all')} className={scope === 'all' ? 'is-on' : ''}>Full season</Link>
      </div>
      <Jumbotron
        a={A}
        b={B}
        title={A.weightClass && A.weightClass === B.weightClass ? `${A.weightClass} matchup` : 'Head to head'}
      />

      <section className="bc-tape">
        <h2 className="bc-h2">Tale of the tape</h2>
        <table className="bc-table bc-tape__table">
          <thead>
            <tr>
              <th className="l">{fa.name}</th>
              <th className="bc-tape__mid" />
              <th>{fb.name}</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.label}>
                <td className={`l bc-tape__v${winCls(r, 0)}`}>{r.a}</td>
                <td className="bc-tape__lb">{r.label}</td>
                <td className={`bc-tape__v${winCls(r, 1)}`}>{r.b}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>

      <section className="bc-tape">
        <h2 className="bc-h2">When they met</h2>
        {met.length === 0 ? (
          <p className="bc-muted">
            {fa.name} and {fb.name} have not fought each other{scope === 'regular' ? ' in the regular season' : ' this season'}.
          </p>
        ) : (
          <table className="bc-table">
            <thead>
              <tr>
                <th className="l">Date</th>
                <th className="l">Winner</th>
                <th className="l hide-sm">How</th>
                <th>Score</th>
                <th className="hide-sm" />
              </tr>
            </thead>
            <tbody>
              {met.map((h) => (
                <tr key={h.roundId}>
                  <td className="l k" style={{ width: 'auto' }}>{h.date}</td>
                  <td className="l name">{h.result === 'W' ? fa.name : h.result === 'L' ? fb.name : 'Draw'}</td>
                  <td className="l hide-sm">{h.resultMethod || 'Decision'}</td>
                  <td className="big">
                    {h.pointsFor} - {h.pointsAgainst}
                  </td>
                  <td className="hide-sm">
                    <Link href={`/matches/${h.matchIndex}`}>Box score</Link>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </section>
    </div>
  );
}
