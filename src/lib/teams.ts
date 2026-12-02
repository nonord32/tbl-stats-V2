// src/lib/teams.ts
// Central team metadata: full names, colors, logo paths.
// Keys are city slugs that match /public/logos/{city}.png filenames.
// Add/update TEAM_FULL_NAMES when team nicknames are confirmed.

interface TeamMeta {
  fullName: string;
  color: string;
}

const TEAMS: Record<string, TeamMeta> = {
  'atlanta':     { fullName: 'Atlanta Attack',      color: '#c8102e' },
  'boston':      { fullName: 'Boston Butchers',    color: '#ba0c2f' },
  'dallas':      { fullName: 'Dallas Enforcers',   color: '#003594' },
  'houston':     { fullName: 'Houston Hitmen',     color: '#ce1141' },
  'las-vegas':   { fullName: 'Las Vegas Hustle',   color: '#b4975a' },
  'los-angeles': { fullName: 'Los Angeles Elite',  color: '#552583' },
  'miami':       { fullName: 'Miami Assassins',    color: '#98002e' },
  'nashville':   { fullName: 'Nashville Smash',    color: '#ffb81c' },
  'nyc':         { fullName: 'NYC Attitude',       color: '#1a6b35' },
  'philadelphia':{ fullName: 'Philadelphia Smoke', color: '#6b2fa0' },
  'phoenix':     { fullName: 'Phoenix Fury',       color: '#e56020' },
  'san-antonio': { fullName: 'San Antonio Snipers',color: '#3d3d3d' },
};

/** Resolve city key from any slug (exact or prefix match). */
function cityKey(slug: string): string | undefined {
  if (TEAMS[slug]) return slug;
  return Object.keys(TEAMS).find((c) => slug.startsWith(c));
}

/** Full team name, e.g. "Las Vegas Hustle". Falls back to slug if unknown. */
export function getFullTeamName(slug: string): string {
  const key = cityKey(slug);
  return key ? TEAMS[key].fullName : slug;
}

/** Hex accent color for the team, or '' if unknown. */
export function getTeamColor(slug: string): string {
  const key = cityKey(slug);
  return key ? TEAMS[key].color : '';
}

/** Logo path using the city-slug filename convention. */
export function getTeamLogoPath(slug: string): string {
  const key = cityKey(slug);
  return key ? `/logos/${key}.png` : `/logos/${slug}.png`;
}

/** Resolve a key from either a full name ("Dallas Enforcers") or a short/raw
 *  name ("Dallas", "NYC") as stored in the CSV data. */
function nameKey(name: string): string | undefined {
  // 1. exact fullName match
  const exact = Object.keys(TEAMS).find((k) => TEAMS[k].fullName === name);
  if (exact) return exact;
  // 2. convert to slug and do prefix match (handles "Dallas" → "dallas")
  const slug = name.toLowerCase().replace(/\s+/g, '-').replace(/[^a-z0-9-]/g, '');
  return cityKey(slug);
}

/** Hex accent color looked up by team name (full or abbreviated). */
export function getTeamColorByName(name: string): string {
  const key = nameKey(name);
  return key ? TEAMS[key].color : '';
}

/** Logo path looked up by team name (full or abbreviated). */
export function getTeamLogoPathByName(name: string): string {
  const key = nameKey(name);
  return key ? `/logos/${key}.png` : '';
}

/** Canonical city slug for a team name (full, short, or city-only). Returns
 *  empty string if the team isn't recognized. */
export function getTeamSlugByName(name: string): string {
  return nameKey(name) ?? '';
}

/** Just the city portion of the team, with proper casing.
 *  "las vegas" / "Las Vegas Hustle" → "Las Vegas"; "nyc" → "NYC".
 *  Falls back to the input string when the team isn't recognized. */
export function getCityName(name: string): string {
  const key = nameKey(name);
  if (!key) return name;
  if (key === 'nyc') return 'NYC';
  return key
    .split('-')
    .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
    .join(' ');
}

const ABBR: Record<string, string> = {
  atlanta: 'ATL', boston: 'BOS', dallas: 'DAL', houston: 'HOU', 'las-vegas': 'LV',
  'los-angeles': 'LA', miami: 'MIA', nashville: 'NSH', nyc: 'NYC',
  philadelphia: 'PHI', phoenix: 'PHX', 'san-antonio': 'SA',
};

/** Scoreboard abbreviation, e.g. "Philadelphia Smoke" → "PHI". Falls back to
 *  the first three letters of the name. */
export function getTeamAbbr(name: string): string {
  const key = nameKey(name);
  if (key) return ABBR[key];
  return name.replace(/[^A-Za-z]/g, '').slice(0, 3).toUpperCase();
}
