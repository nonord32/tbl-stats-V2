// src/app/stats/glossary/page.tsx
// Every stat on the site, defined in one place. Linked from the homepage
// Advanced Stats section.
import Link from 'next/link';
import { SectionRule } from '@/components/chrome/SectionRule';
import { StatSection } from '../shared';

export interface Term {
  name: string;
  def: React.ReactNode;
}

export const TERMS: { section: string; terms: Term[] }[] = [
  {
    section: 'The basics',
    terms: [
      {
        name: 'Record',
        def: 'Rounds won and lost (W-L). Each round of a match is a bout between one fighter from each team; the round winner takes the W.',
      },
      {
        name: 'Win%',
        def: 'Round wins divided by decided rounds (wins + losses). Draws and disqualification rounds are not counted as wins or losses.',
      },
      {
        name: 'Rounds',
        def: 'Total rounds fought. Disqualification rounds are excluded from a fighter\'s statkeeping.',
      },
      {
        name: 'Streak / Form',
        def: 'Consecutive results, most recent first. W3 means the last three rounds were wins.',
      },
    ],
  },
  {
    section: 'Scoring',
    terms: [
      {
        name: 'Round scoring',
        def: 'Winning a round earns points on a fixed scale: a Decision is worth 1 point, a Knockdown (KD) 2, a Double Knockdown (2x KD) 3, and a KO/TKO 4. The match is decided by total points, not round count.',
      },
      {
        name: 'Points For / Points Against',
        def: 'Total points a fighter scored across their rounds, and total points their opponents scored on them.',
      },
      {
        name: 'Net Points',
        def: 'Points For minus Points Against: a fighter\'s total scoring margin.',
      },
      {
        name: 'NP/R (Net Points Per Round)',
        def: 'Net Points divided by rounds fought. It is the scoring-rate stat, so fighters with different workloads can be compared.',
      },
      {
        name: 'Extra Points / Extra Points Allowed',
        def: 'Points above the 1-point decision baseline, by finish: Decision 0, KD +1, 2x KD +2, KO/TKO +3. Extra Points sums over rounds won; Extra Points Allowed over rounds lost. It measures finishing power and finishing vulnerability.',
      },
    ],
  },
  {
    section: 'Finishing',
    terms: [
      {
        name: 'Knockdowns / Double KDs / KO-TKO',
        def: 'Counts of rounds won by each finishing method.',
      },
      {
        name: 'KO%',
        def: 'KO/TKO wins divided by total wins: the share of a fighter\'s victories that came by stoppage.',
      },
    ],
  },
  {
    section: 'Advanced',
    terms: [
      {
        name: 'WAR (Wins above replacement)',
        def: (
          <>
            How many wins a fighter added compared to the kind of fighter a team could easily
            find to replace them. Built from their scoring rate, how many rounds they fought, and
            what a win costs in points.{' '}
            <Link href="/stats#war" style={{ color: 'var(--tbl-accent)' }}>
              How WAR works →
            </Link>
          </>
        ),
      },
      {
        name: 'WPA (Win probability added)',
        def: (
          <>
            How much a round moved the team&apos;s chance of winning, credited to the fighter who
            caused it. A round won with the match on the line is worth far more than one won in a
            blowout.{' '}
            <Link href="/stats#wpa" style={{ color: 'var(--tbl-accent)' }}>
              How WPA works →
            </Link>{' '}
            ·{' '}
            <Link href="/advanced?view=fighters" style={{ color: 'var(--tbl-accent)' }}>
              Leaderboard →
            </Link>
          </>
        ),
      },
      {
        name: 'Schedule (strength of schedule)',
        def: (
          <>
            How good a fighter&apos;s opponents were over the whole season. Tough means the top
            third of the league, average the middle third, easy the bottom third. Rounds an
            opponent fought against this fighter are left out first, so beating someone four times
            doesn&apos;t make your own schedule look easy.{' '}
            <Link href="/advanced?view=fighters&amp;stat=schedule" style={{ color: 'var(--tbl-accent)' }}>
              Leaderboard →
            </Link>
          </>
        ),
      },
      {
        name: 'Comeback win / blown lead',
        def: (
          <>
            The lowest the eventual winner&apos;s chances ever fell during a match. Dip under 25%
            and it counts as a comeback win (and, from the other side, a blown lead for the team
            that let it slip). Draws do not count.{' '}
            <Link href="/stats#comebacks" style={{ color: 'var(--tbl-accent)' }}>
              How it works →
            </Link>{' '}
            ·{' '}
            <Link href="/advanced?view=matches" style={{ color: 'var(--tbl-accent)' }}>
              Biggest comebacks →
            </Link>
          </>
        ),
      },
    ],
  },
];

export function GlossarySection() {
  return (
    <StatSection
      id="glossary"
      title="Every stat, defined"
      standfirst="Every number on the site in one place, including the basics."
    >

      <div style={{ maxWidth: 720 }}>
        {TERMS.map((group) => (
          <section key={group.section} style={{ marginTop: 30 }}>
            <SectionRule left={group.section} />
            <dl style={{ margin: 0 }}>
              {group.terms.map((t) => (
                <div
                  key={t.name}
                  style={{ padding: '10px 0', borderBottom: '1px dotted rgba(255, 255, 255,0.3)' }}
                >
                  <dt
                    className="tbl-display"
                    style={{ fontSize: 17, fontWeight: 800, marginBottom: 4 }}
                  >
                    {t.name}
                  </dt>
                  <dd
                    style={{
                      margin: 0,
                      fontFamily: 'var(--tbl-font-body)',
                      fontSize: 14,
                      lineHeight: 1.7,
                      color: 'var(--tbl-ink-soft)',
                    }}
                  >
                    {t.def}
                  </dd>
                </div>
              ))}
            </dl>
          </section>
        ))}
      </div>
    </StatSection>
  );
}
