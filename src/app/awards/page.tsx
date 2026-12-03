// src/app/awards/page.tsx
import type { Metadata } from 'next';
import Link from 'next/link';
import { getAllData, toSlug } from '@/lib/data';
import { getCityName, getTeamLogoPathByName, getTeamSlugByName } from '@/lib/teams';
import { DataUnavailable } from '@/components/DataUnavailable';
import {
  TEAM_AWARDS,
  TWO_TEAM_AWARDS,
  awardOrderIndex,
  normalizeAwardName,
} from '@/lib/awards';
import type { AwardEntry } from '@/types';
import { getChampions } from '@/lib/broadcast';
import { PageHeader } from '@/components/chrome/PageHeader';

export const metadata: Metadata = {
  title: 'Team Boxing League champions and awards',
  description:
    'Every Team Boxing League champion and season award winner (MVP, Rookie of the Year, Most Entertaining, Fight of the Year) across TBL history.',
  openGraph: {
    url: 'https://www.tblstats.com/awards',
    title: 'TBL champions and season awards',
    description:
      'TBL season awards and historical winners, including MVP and category honors.',
    images: [{ url: '/og-image.png', width: 1200, height: 630 }],
  },
  twitter: {
    card: 'summary_large_image',
    title: 'TBL Awards',
    description: 'Every past TBL season award winner.',
    images: ['/og-image.png'],
  },
};

export const revalidate = 300;

const BASE = 'https://www.tblstats.com';

function splitTeams(raw: string): string[] {
  return raw
    .split(/\s*(?:\/| vs\.? | & |,)\s*/i)
    .map((s) => s.trim())
    .filter(Boolean);
}

function AwardSection({
  award,
  entries,
  fighterSlugs,
}: {
  award: string;
  entries: AwardEntry[];
  fighterSlugs: Set<string>;
}) {
  const sorted = [...entries].sort((a, b) => b.season - a.season);
  const latestSeason = sorted[0]?.season;
  const isTeamAward = TEAM_AWARDS.has(award);

  return (
    <section style={{ marginBottom: 32 }}>
      <div
        style={{
          borderTop: '1.5px solid var(--tbl-rule)',
          display: 'flex',
          alignItems: 'baseline',
          justifyContent: 'space-between',
          padding: '14px 4px 12px',
          gap: 16,
        }}
      >
        <h2 className="tbl-display" style={{ fontSize: 22, margin: 0, lineHeight: 1 }}>
          {award}
        </h2>
        <span
          style={{
            fontFamily: 'var(--tbl-font-mono)',
            fontSize: 10,
            letterSpacing: '0.22em',
            textTransform: 'uppercase',
            color: 'var(--tbl-ink-soft)',
            fontWeight: 700,
          }}
        >
          {sorted.length} {sorted.length === 1 ? 'Season' : 'Seasons'}
        </span>
      </div>

      <div>
        {sorted.map((a) => {
          const isLatest = a.season === latestSeason;
          const slug = toSlug(a.winner);
          const linkable = !isTeamAward && fighterSlugs.has(slug);
          const isTwoTeam = TWO_TEAM_AWARDS.has(award);
          const teamList = isTwoTeam ? splitTeams(a.team) : [a.team];
          const primaryLogo = getTeamLogoPathByName(teamList[0] || a.team);
          const city = getCityName(a.team) || a.team;
          // For team awards the winner *is* a team — resolve the slug from
          // the winner name first, falling back to the team field.
          const winnerTeamSlug =
            getTeamSlugByName(a.winner) ||
            getTeamSlugByName(a.team) ||
            toSlug(a.team);

          return (
            <div
              key={`${a.season}-${a.winner}`}
              style={{
                display: 'grid',
                gridTemplateColumns: '72px 1fr auto',
                alignItems: 'center',
                gap: 16,
                padding: '14px 12px',
                background: isLatest ? 'rgba(255, 255, 255,0.04)' : 'transparent',
                borderBottom: '1px dotted rgba(255, 255, 255,0.18)',
              }}
            >
              {/* Season year */}
              <div
                className="tbl-mono"
                style={{
                  fontFamily: 'var(--tbl-font-mono)',
                  fontSize: 13,
                  fontWeight: 700,
                  letterSpacing: '0.05em',
                  color: isLatest ? 'var(--tbl-accent)' : 'var(--tbl-ink-soft)',
                }}
              >
                {a.season}
              </div>

              {/* Winner + LATEST badge */}
              <div style={{ display: 'flex', alignItems: 'center', gap: 12, minWidth: 0 }}>
                <span
                  className="tbl-display"
                  style={{
                    fontSize: 19,
                    fontWeight: isLatest ? 900 : 700,
                    color: isLatest ? 'var(--tbl-ink)' : 'var(--tbl-ink-soft)',
                    whiteSpace: 'nowrap',
                    overflow: 'hidden',
                    textOverflow: 'ellipsis',
                  }}
                >
                  {linkable ? (
                    <Link
                      href={`/fighters/${slug}`}
                      style={{ color: 'inherit', textDecoration: 'none' }}
                    >
                      {a.winner}
                    </Link>
                  ) : isTeamAward && winnerTeamSlug ? (
                    <Link
                      href={`/teams/${winnerTeamSlug}`}
                      style={{ color: 'inherit', textDecoration: 'none' }}
                    >
                      {a.winner}
                    </Link>
                  ) : (
                    a.winner
                  )}
                </span>
              </div>

              {/* Team logo(s) + meta */}
              <div
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: 14,
                  fontFamily: 'var(--tbl-font-mono)',
                  fontSize: 12,
                  color: 'var(--tbl-ink-soft)',
                  whiteSpace: 'nowrap',
                }}
              >
                {isTwoTeam ? (
                  <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                    {teamList.map((t, i) => {
                      const tLogo = getTeamLogoPathByName(t);
                      const tCity = getCityName(t) || t;
                      return (
                        <span
                          key={`${t}-${i}`}
                          style={{ display: 'flex', alignItems: 'center', gap: 8 }}
                        >
                          {i > 0 && (
                            <span style={{ color: 'var(--tbl-ink-mute)', fontStyle: 'italic' }}>
                              vs
                            </span>
                          )}
                          <Link
                            href={`/teams/${getTeamSlugByName(t) || toSlug(t)}`}
                            style={{
                              display: 'flex',
                              alignItems: 'center',
                              gap: 6,
                              color: 'var(--tbl-ink)',
                              textDecoration: 'none',
                              fontWeight: 700,
                            }}
                          >
                            {tLogo && (
                              // eslint-disable-next-line @next/next/no-img-element
                              <img
                                src={tLogo}
                                alt=""
                                style={{ width: 20, height: 20, objectFit: 'contain' }}
                              />
                            )}
                            <span>{tCity}</span>
                          </Link>
                        </span>
                      );
                    })}
                  </div>
                ) : !isTeamAward ? (
                  <Link
                    href={`/teams/${getTeamSlugByName(a.team) || toSlug(a.team)}`}
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      gap: 6,
                      color: 'var(--tbl-ink)',
                      textDecoration: 'none',
                      fontWeight: 700,
                    }}
                  >
                    {primaryLogo && (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img
                        src={primaryLogo}
                        alt=""
                        style={{ width: 20, height: 20, objectFit: 'contain' }}
                      />
                    )}
                    <span>{city}</span>
                  </Link>
                ) : winnerTeamSlug ? (
                  <Link
                    href={`/teams/${winnerTeamSlug}`}
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      gap: 6,
                      color: 'var(--tbl-ink)',
                      textDecoration: 'none',
                      fontWeight: 700,
                    }}
                  >
                    {primaryLogo && (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img
                        src={primaryLogo}
                        alt=""
                        style={{ width: 20, height: 20, objectFit: 'contain' }}
                      />
                    )}
                    <span>{city}</span>
                  </Link>
                ) : (
                  <span style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                    {primaryLogo && (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img
                        src={primaryLogo}
                        alt=""
                        style={{ width: 20, height: 20, objectFit: 'contain' }}
                      />
                    )}
                    <span style={{ color: 'var(--tbl-ink)', fontWeight: 700 }}>{city}</span>
                  </span>
                )}
                {a.notes && <span>{a.notes}</span>}
              </div>
            </div>
          );
        })}
      </div>
    </section>
  );
}

export default async function AwardsPage() {
  const data = await getAllData();
  const { awards, fighters } = data;
  const fighterSlugs = new Set(fighters.map((f) => f.slug));

  const byAward = new Map<string, AwardEntry[]>();
  for (const a of awards) {
    const key = normalizeAwardName(a.award);
    if (!byAward.has(key)) byAward.set(key, []);
    byAward.get(key)!.push(a);
  }

  const champions = getChampions(data);
  const BANNER_AWARDS: [RegExp, string][] = [
    [/most valuable|^mvp$|season mvp/i, 'MVP'],
    [/rookie/i, 'Rookie'],
    [/entertaining/i, 'Entertaining'],
    [/fight of the year/i, 'Fight of the Year'],
  ];
  const bannerRows = (year: number) =>
    BANNER_AWARDS.map(([re, label]) => {
      const a = awards.find((x) => x.season === year && re.test(x.award));
      return a ? { label, winner: a.winner.trim() } : null;
    }).filter((x): x is { label: string; winner: string } => x !== null);

  const awardGroups = [...byAward.entries()].sort(([a], [b]) => {
    const oa = awardOrderIndex(a);
    const ob = awardOrderIndex(b);
    if (oa !== ob) return oa - ob;
    return a.localeCompare(b);
  });

  const jsonLd = {
    '@context': 'https://schema.org',
    '@graph': [
      {
        '@type': 'BreadcrumbList',
        itemListElement: [
          { '@type': 'ListItem', position: 1, name: 'TBL Stats', item: BASE },
          { '@type': 'ListItem', position: 2, name: 'Awards', item: `${BASE}/awards` },
        ],
      },
      {
        '@type': 'CollectionPage',
        '@id': `${BASE}/awards`,
        name: 'TBL Awards',
        description: 'TBL season awards and historical winners.',
        isPartOf: { '@id': `${BASE}/#website` },
      },
    ],
  };

  return (
    <>
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd) }}
      />
      <div className="bc-page">
        <PageHeader
          variant="plain"
          eyebrow="Hall of champions"
          title="Champions and awards"
          subtitle="Every MegaBrawl champion and every season award, from Season 1 to now."
        />

        {champions.length > 0 && (
          <section className="bc-banners" aria-label="MegaBrawl champions">
            {champions.map((c) => {
              const rows = bannerRows(c.year);
              return (
                <div
                  key={c.year}
                  className="bc-banner"
                  style={{ background: `linear-gradient(170deg, ${c.color}, #050c22 95%)` }}
                >
                  <small>
                    Season {c.season}, {c.year}
                  </small>
                  <div className="bc-banner__team">
                    {c.slug ? <Link href={`/teams/${c.slug}`}>{c.team}</Link> : c.team}
                  </div>
                  <div className="bc-banner__final">{c.final} champions</div>
                  <dl>
                    {rows.length > 0 ? (
                      rows.map((r) => (
                        <div key={r.label}>
                          <dt>{r.label}</dt>
                          <dd>
                            {fighterSlugs.has(toSlug(r.winner)) ? (
                              <Link href={`/fighters/${toSlug(r.winner)}`}>{r.winner}</Link>
                            ) : (
                              r.winner
                            )}
                          </dd>
                        </div>
                      ))
                    ) : (
                      <div>
                        <dt>Awards</dt>
                        <dd>To be announced</dd>
                      </div>
                    )}
                  </dl>
                </div>
              );
            })}
          </section>
        )}

        <h2 className="bc-h2" style={{ marginBottom: 0 }}>Every award by category</h2>
          {awardGroups.length === 0 ? (
            <DataUnavailable
              title="Awards are temporarily unavailable"
              description="We couldn't load awards from the source. Try again in a minute."
            />
          ) : (
            awardGroups.map(([award, entries]) => (
              <AwardSection
                key={award}
                award={award}
                entries={entries}
                fighterSlugs={fighterSlugs}
              />
            ))
          )}
      </div>
    </>
  );
}
