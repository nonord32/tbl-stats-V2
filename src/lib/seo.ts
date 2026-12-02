// Shared values for search engines: the site's own address and the
// structured-data (JSON-LD) description of Team Boxing League itself.

/** The address the site is served from. The bare tblstats.com redirects here,
 *  so canonical links, the sitemap and structured data all use this one. */
export const SITE_URL = 'https://www.tblstats.com';

/** TBL's Wikidata item (e.g. 'Q123456'). Set it once the item exists; it is
 *  then added to every page's league data so search engines can tie
 *  "TBL" to this league rather than another one. */
export const TBL_WIKIDATA_ID: string | null = 'Q142361547';

const TBL_SOCIALS = [
  'https://x.com/tblboxing',
  'https://www.facebook.com/teamboxingleague',
  'https://www.instagram.com/teamboxingleague',
  'https://www.tiktok.com/@teamboxingleague',
  'https://www.youtube.com/@teamboxingleague',
];

/** The league as a schema.org SportsOrganization. */
export function tblLeagueLd() {
  return {
    '@type': 'SportsOrganization',
    '@id': `${SITE_URL}/#organization`,
    name: 'Team Boxing League',
    alternateName: ['TBL', 'Team Combat League'],
    sport: 'Boxing',
    url: 'https://www.teamboxingleague.com',
    sameAs: [
      ...TBL_SOCIALS,
      ...(TBL_WIKIDATA_ID ? [`https://www.wikidata.org/wiki/${TBL_WIKIDATA_ID}`] : []),
    ],
  };
}
