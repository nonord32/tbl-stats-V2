// src/app/sitemap.ts
import { MetadataRoute } from 'next';
import { getAllData, extractUniqueMatches } from '@/lib/data';

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const data = await getAllData();
  const base = 'https://www.tblstats.com';
  // Only claim a change date we actually know: when Google says the Data tab
  // was last edited. A date that is always "now" teaches search engines to
  // ignore the field. With no known date the field is left out.
  const known =
    data.dataUpdated?.source === 'sheet_modified' && data.dataUpdated.at
      ? new Date(data.dataUpdated.at)
      : undefined;
  const lastModified = known && !isNaN(known.getTime()) ? known : undefined;

  const fighterUrls = data.fighters.map((f) => ({
    url: `${base}/fighters/${f.slug}`,
    lastModified,
    changeFrequency: 'weekly' as const,
    priority: 0.7,
  }));

  const teamUrls = data.teams.map((t) => ({
    url: `${base}/teams/${t.slug}`,
    lastModified,
    changeFrequency: 'weekly' as const,
    priority: 0.7,
  }));

  const matchUrls = extractUniqueMatches(data.teamMatches).map((m) => ({
    url: `${base}/matches/${m.matchIndex}`,
    lastModified,
    changeFrequency: 'weekly' as const,
    priority: 0.6,
  }));

  // The advanced stats: one leaderboard page with three views, and one
  // explainer page with a section per stat.
  const statPages = [
    { path: '/advanced', freq: 'daily' as const, priority: 0.8 },
    { path: '/stats', freq: 'weekly' as const, priority: 0.7 },
    { path: '/developers', freq: 'monthly' as const, priority: 0.5 },
  ].map((p) => ({
    url: `${base}${p.path}`,
    lastModified,
    changeFrequency: p.freq,
    priority: p.priority,
  }));

  return [
    { url: base,                    lastModified, changeFrequency: 'daily',  priority: 1   },
    { url: `${base}/fighters`,      lastModified, changeFrequency: 'daily',  priority: 0.9 },
    { url: `${base}/teams`,         lastModified, changeFrequency: 'daily',  priority: 0.9 },
    { url: `${base}/results`,       lastModified, changeFrequency: 'daily',  priority: 0.8 },
    { url: `${base}/schedule`,      lastModified, changeFrequency: 'daily',  priority: 0.8 },
    { url: `${base}/playoffs`,      lastModified, changeFrequency: 'daily',  priority: 0.7 },
    { url: `${base}/awards`,        lastModified, changeFrequency: 'monthly', priority: 0.6 },
    ...statPages,
    ...fighterUrls,
    ...teamUrls,
    ...matchUrls,
  ];
}
