// src/app/page.tsx
// Gazette-direction home: FightCard hero → Top Six → Standings (2-col) → Weekend Results.
import type { Metadata } from 'next';
import Link from 'next/link';
import { getAllData, extractUniqueMatches } from '@/lib/data';
import { getBracketContext } from '@/lib/bracketData';
import { playoffRoundLabelsByMatch } from '@/lib/playoffs';
import { sortStandings } from '@/lib/standings';
import {
  aggregateFightersByPhase,
  aggregateTeamStandingsByPhase,
  filterTeamMatchesByPhase,
} from '@/lib/phaseStats';
import { getGameStartUTC } from '@/lib/gameTime';
import { getFullTeamName, getTeamColorByName, getTeamSlugByName, getTeamAbbr } from '@/lib/teams';
import { getChampions, pickFeaturedMatchup } from '@/lib/broadcast';
import { normalizeAwardName, awardOrderIndex } from '@/lib/awards';
import { TeamLogo } from '@/components/broadcast/TeamLogo';
import { Jumbotron, toJumboFighter } from '@/components/broadcast/Jumbotron';
import { TabbedPanel, type PanelTab } from '@/components/broadcast/TabbedPanel';
import { GoldChampions } from '@/components/broadcast/GoldChampions';
import type { FighterStat, ScheduleEntry, TeamStanding, AwardEntry } from '@/types';
import { tblLeagueLd, SITE_URL as SEO_SITE_URL } from '@/lib/seo';

export const metadata: Metadata = {
  title: { absolute: 'TBL Stats | Team Boxing League stats, standings and results' },
  description:
    'Independent stats, standings, and fight results for Team Boxing League. Track fighter performance, team trends, and match outcomes all season long.',
  openGraph: {
    url: 'https://www.tblstats.com',
    title: 'TBL Stats | Team Boxing League stats, standings and results',
    description: 'Independent stats, standings, and fight results for Team Boxing League.',
    images: [{ url: '/og-image.png', width: 1200, height: 630, alt: 'TBL Stats' }],
  },
  twitter: {
    card: 'summary_large_image',
    title: 'TBL Stats | Team Boxing League stats, standings and results',
    description: 'Independent stats, standings, and fight results for Team Boxing League.',
    images: ['/og-image.png'],
  },
};

export const revalidate = 300;

const SITE_URL = SEO_SITE_URL;

// ─── Home: the Arena Jumbotron ───────────────────────────────────────────────
// Top to bottom: the jumbotron head to head (the best matchup in the league,
// led by total net points and WAR), one tabbed panel with standings, leaders,
// results and awards, and the gold bar with every champion.

const sign = (n: number) => (n > 0 ? `+${n}` : String(n));
const fmtScore = (n: number) => (Number.isInteger(n) ? String(n) : n.toFixed(1));

function StandingsHalf({ teams, offset }: { teams: TeamStanding[]; offset: number }) {
  return (
    <table className="bc-table">
      <thead>
        <tr>
          <th className="l" />
          <th className="l">#</th>
          <th className="lg" />
          <th className="l">Team</th>
          <th>Record</th>
          <th className="hide-sm">PF</th>
          <th className="hide-sm">PA</th>
          <th>Diff</th>
          <th>Streak</th>
        </tr>
      </thead>
      <tbody>
        {teams.map((t, i) => {
          const rank = offset + i + 1;
          return (
            <tr key={t.slug} className={rank === 8 ? 'cut' : undefined}>
              <td className="c" style={{ background: getTeamColorByName(t.team) || 'var(--tbl-rule)' }} />
              <td className="l k">{rank}</td>
              <td className="lg"><TeamLogo team={t.team} /></td>
              <td className="l name">
                <Link href={`/teams/${t.slug}`}>{getFullTeamName(t.slug)}</Link>
              </td>
              <td>{t.record}</td>
              <td className="hide-sm">{t.pf}</td>
              <td className="hide-sm">{t.pa}</td>
              <td className={t.diff > 0 ? 'w' : t.diff < 0 ? 'l2' : ''}>{sign(t.diff)}</td>
              <td>{t.streak}</td>
            </tr>
          );
        })}
      </tbody>
    </table>
  );
}

function LeaderTable({
  fighters,
  value,
  label,
  offset = 0,
}: {
  fighters: FighterStat[];
  value: (f: FighterStat) => string;
  label: string;
  offset?: number;
}) {
  return (
    <table className="bc-table">
      <thead>
        <tr>
          <th className="l" />
          <th className="l">#</th>
          <th className="lg" />
          <th className="l">Fighter</th>
          <th className="hide-sm">Record</th>
          <th>{label}</th>
        </tr>
      </thead>
      <tbody>
        {fighters.map((f, i) => (
          <tr key={f.slug}>
            <td className="c" style={{ background: getTeamColorByName(f.team) || 'var(--tbl-rule)' }} />
            <td className="l k">{offset + i + 1}</td>
            <td className="lg"><TeamLogo team={f.team} /></td>
            <td className="l name">
              <Link href={`/fighters/${f.slug}`}>{f.name}</Link>
              <small>
                {getFullTeamName(getTeamSlugByName(f.team)) || f.team}
                {f.weightClass ? `, ${f.weightClass.split(',')[0]}` : ''}
              </small>
            </td>
            <td className="hide-sm">{f.record}</td>
            <td className="big">{value(f)}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

function TwoCol({ left, right }: { left: React.ReactNode; right: React.ReactNode }) {
  return (
    <div className="bc-two">
      <div>{left}</div>
      <div>{right}</div>
    </div>
  );
}

interface ResultRow {
  matchIndex: number;
  label: string;
  date: string;
  team1: string;
  team2: string;
  s1: number;
  s2: number;
}

function ResultsTable({ rows }: { rows: ResultRow[] }) {
  return (
    <table className="bc-table">
      <thead>
        <tr>
          <th className="l">When</th>
          <th className="lg2" />
          <th className="l">Matchup</th>
          <th>Score</th>
          <th className="hide-sm" />
        </tr>
      </thead>
      <tbody>
        {rows.map((r) => {
          const w1 = r.s1 > r.s2;
          const w2 = r.s2 > r.s1;
          return (
            <tr key={r.matchIndex}>
              <td className="l k" style={{ width: 'auto' }}>
                {r.label}
                <small>{r.date}</small>
              </td>
              <td className="lg2"><TeamLogo team={r.team1} /><TeamLogo team={r.team2} /></td>
              <td className="l name">
                <span style={{ color: w1 ? '#fff' : 'var(--tbl-ink-soft)' }}>{getFullTeamName(getTeamSlugByName(r.team1)) || r.team1}</span>
                <small>vs {getFullTeamName(getTeamSlugByName(r.team2)) || r.team2}</small>
              </td>
              <td className="big">
                <span style={{ color: w1 ? 'var(--tbl-yel)' : 'var(--tbl-ink-soft)' }}>{fmtScore(r.s1)}</span>
                <span style={{ color: 'var(--tbl-ink-mute)' }}>{' - '}</span>
                <span style={{ color: w2 ? 'var(--tbl-yel)' : 'var(--tbl-ink-soft)' }}>{fmtScore(r.s2)}</span>
              </td>
              <td className="hide-sm">
                <Link href={`/matches/${r.matchIndex}`}>Box score</Link>
              </td>
            </tr>
          );
        })}
      </tbody>
    </table>
  );
}

function AwardsTable({ awards }: { awards: AwardEntry[] }) {
  const rows = [...awards]
    .filter((a) => !/champion/i.test(a.award))
    .sort((a, b) => b.season - a.season || awardOrderIndex(normalizeAwardName(a.award)) - awardOrderIndex(normalizeAwardName(b.award)));
  return (
    <table className="bc-table">
      <thead>
        <tr>
          <th className="l">Season</th>
          <th className="l">Award</th>
          <th className="l">Winner</th>
          <th className="l hide-sm">Team</th>
        </tr>
      </thead>
      <tbody>
        {rows.map((a, i) => (
          <tr key={`${a.season}-${a.award}-${i}`}>
            <td className="l k" style={{ color: 'var(--tbl-gold)' }}>{a.season}</td>
            <td className="l" style={{ fontFamily: 'var(--tbl-font-body)', fontSize: 15, color: 'var(--tbl-ink-soft)' }}>{a.award}</td>
            <td className="l name">{a.winner.trim()}</td>
            <td className="l hide-sm" style={{ fontFamily: 'var(--tbl-font-body)', fontSize: 15, color: 'var(--tbl-ink-soft)' }}>
              {a.team.split(',').map((t) => getTeamAbbr(t.trim())).join(', ')}
            </td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

function UpNextTable({ games }: { games: ScheduleEntry[] }) {
  return (
    <table className="bc-table">
      <thead>
        <tr>
          <th className="l">When</th>
          <th className="lg2" />
          <th className="l">Matchup</th>
          <th className="l hide-sm">Venue</th>
        </tr>
      </thead>
      <tbody>
        {games.map((g, i) => (
          <tr key={`${g.week}-${g.team1}-${i}`}>
            <td className="l k" style={{ width: 'auto' }}>
              {g.week ? `Week ${g.week}` : ''}
              <small>
                {g.date} {g.time}
              </small>
            </td>
            <td className="lg2"><TeamLogo team={g.team1} /><TeamLogo team={g.team2} /></td>
            <td className="l name">
              {getFullTeamName(getTeamSlugByName(g.team1)) || g.team1}
              <small>vs {getFullTeamName(getTeamSlugByName(g.team2)) || g.team2}</small>
            </td>
            <td className="l hide-sm" style={{ fontFamily: 'var(--tbl-font-body)', fontSize: 15, color: 'var(--tbl-ink-soft)' }}>
              {g.venueName}
              <small>{g.venueCity}</small>
            </td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

export default async function HomePage() {
  const data = await getAllData();
  const { fighters, fightersByPhase, fighterHistory, teams, schedule, teamMatches, awards, fighterIds } = data;

  // Home leaders and standings use REGULAR-SEASON stats, matching the default
  // view on the Fighters and Standings pages.
  const regularFighters = aggregateFightersByPhase(fighters, fightersByPhase, fighterHistory, 'regular');
  const regularTeams = aggregateTeamStandingsByPhase(teams, teamMatches, 'regular');
  const regularTeamMatches = filterTeamMatchesByPhase(teamMatches, 'regular');
  const standings = sortStandings(regularTeams, regularTeamMatches);

  const byNet = [...regularFighters].sort((a, b) => b.netPts - a.netPts || b.war - a.war);
  const byWar = [...regularFighters].sort((a, b) => b.war - a.war || b.netPts - a.netPts);
  const matchup = pickFeaturedMatchup(regularFighters);
  const champions = getChampions(data);

  // Upcoming games (only during a season). Same "still in the future" test the
  // old home hero used, so a game that has started drops off.
  const now = Date.now();
  const upNext = schedule
    .filter((s) => {
      if (s.status !== 'Upcoming') return false;
      const start = getGameStartUTC(s.date, s.time, s.venueCity);
      return !start || isNaN(start.getTime()) || start.getTime() > now;
    })
    .slice(0, 6);

  // Latest results, newest first, labeled by week or playoff round.
  const weekByMatch = new Map<number, number>();
  schedule.forEach((s) => {
    if (s.matchIndex != null) weekByMatch.set(s.matchIndex, s.week);
  });
  const { bracket } = getBracketContext(data);
  const playoffLabels = playoffRoundLabelsByMatch(bracket);
  const results: ResultRow[] = extractUniqueMatches(teamMatches)
    .slice(0, 8)
    .map((m) => {
      const wk = weekByMatch.get(m.matchIndex);
      return {
        matchIndex: m.matchIndex,
        label: m.phase === 'playoffs' ? playoffLabels.get(m.matchIndex) ?? 'Playoffs' : wk ? `Week ${wk}` : '',
        date: m.date,
        team1: m.team1,
        team2: m.team2,
        s1: m.score1,
        s2: m.score2,
      };
    });

  const tabs: PanelTab[] = [];
  if (upNext.length > 0) {
    tabs.push({ key: 'next', label: 'Up next', content: <div style={{ padding: '0 20px' }}><UpNextTable games={upNext} /><Link className="bc-panel__more" href="/schedule">Full schedule</Link></div> });
  }
  tabs.push(
    {
      key: 'standings',
      label: 'Standings',
      content: (
        <>
          <TwoCol
            left={<StandingsHalf teams={standings.slice(0, 6)} offset={0} />}
            right={<StandingsHalf teams={standings.slice(6, 12)} offset={6} />}
          />
          <Link className="bc-panel__more" href="/teams">Full standings</Link>
        </>
      ),
    },
    {
      key: 'net',
      label: 'Net points',
      content: (
        <>
          <TwoCol
            left={<LeaderTable fighters={byNet.slice(0, 5)} label="Net pts" value={(f) => sign(f.netPts)} />}
            right={<LeaderTable fighters={byNet.slice(5, 10)} offset={5} label="Net pts" value={(f) => sign(f.netPts)} />}
          />
          <Link className="bc-panel__more" href="/fighters">Every fighter</Link>
        </>
      ),
    },
    {
      key: 'war',
      label: 'WAR',
      content: (
        <>
          <TwoCol
            left={<LeaderTable fighters={byWar.slice(0, 5)} label="WAR" value={(f) => f.war.toFixed(2)} />}
            right={<LeaderTable fighters={byWar.slice(5, 10)} offset={5} label="WAR" value={(f) => f.war.toFixed(2)} />}
          />
          <Link className="bc-panel__more" href="/stats#glossary">What WAR means</Link>
        </>
      ),
    },
    {
      key: 'results',
      label: 'Results',
      content: (
        <div style={{ padding: '0 20px' }}>
          <ResultsTable rows={results} />
          <Link className="bc-panel__more" style={{ padding: '10px 0 4px' }} href="/results">All results</Link>
        </div>
      ),
    },
  );
  if (awards.length > 0) {
    tabs.push({
      key: 'awards',
      label: 'Awards',
      content: (
        <div style={{ padding: '0 20px' }}>
          <AwardsTable awards={awards} />
          <Link className="bc-panel__more" style={{ padding: '10px 0 4px' }} href="/awards">Champions and awards</Link>
        </div>
      ),
    });
  }

  const jsonLd = {
    '@context': 'https://schema.org',
    '@graph': [
      {
        '@type': 'BreadcrumbList',
        itemListElement: [{ '@type': 'ListItem', position: 1, name: 'TBL Stats', item: SITE_URL }],
      },
      {
        '@type': 'WebSite',
        '@id': `${SITE_URL}/#website`,
        url: SITE_URL,
        name: 'TBL Stats',
        description: 'Independent stats, standings, and fight results for Team Boxing League.',
      },
      tblLeagueLd(),
    ],
  };

  const a = matchup ? toJumboFighter(matchup[0], fighterIds ?? {}) : null;
  const b = matchup ? toJumboFighter(matchup[1], fighterIds ?? {}) : null;

  return (
    <>
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd) }} />
      <h1 className="sr-only">TBL Stats: Team Boxing League stats, standings and results</h1>
      <div className="bc-page">
        {a && b && (
          <Jumbotron
            a={a}
            b={b}
            title={`${a.weightClass || 'Top'} showdown`}
            footer={
              <div className="bc-pick">
                <span>
                  {a.name}
                </span>
                <span>
                  {b.name}
                </span>
                <Link className="bc-pick__go" href={`/compare?a=${a.slug}&b=${b.slug}`}>
                  Compare any two
                </Link>
              </div>
            }
          />
        )}
        <TabbedPanel tabs={tabs} note="Regular season. Top 8 make the playoffs." />
        <GoldChampions champions={champions} />
      </div>
    </>
  );
}
