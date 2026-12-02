// GET /api/v1/openapi.json — a machine-readable description of the public API
// (OpenAPI 3.1), so tools, code generators and AI assistants can discover the
// endpoints. Field-by-field detail lives in API.md (/developers); keep the two
// in step when adding an endpoint or parameter.
import { jsonOk, preflight } from '@/lib/api/http';

const season = {
  name: 'season',
  in: 'query',
  required: false,
  description: 'Season id from /seasons, e.g. "2026". Defaults to the current season.',
  schema: { type: 'string' },
};
const phase = {
  name: 'phase',
  in: 'query',
  required: false,
  description: 'Season phase. Only "regular" is available; all records are regular season.',
  schema: { type: 'string', enum: ['regular'] },
};
const ok = (description: string) => ({
  '200': {
    description,
    content: { 'application/json': { schema: { $ref: '#/components/schemas/Envelope' } } },
  },
  '400': { $ref: '#/components/responses/Error' },
  '404': { $ref: '#/components/responses/Error' },
  '503': { $ref: '#/components/responses/Error' },
});
const get = (summary: string, parameters: object[], description: string) => ({
  get: { summary, parameters, responses: ok(description) },
});
const pathParam = (name: string, description: string) => ({
  name,
  in: 'path',
  required: true,
  description,
  schema: { type: 'string' },
});

const SPEC = {
  openapi: '3.1.0',
  info: {
    title: 'TBL Stats API',
    version: '1',
    summary: 'Free, public, read-only JSON for Team Boxing League stats.',
    description:
      'Standings, fighters, matches, schedule, playoffs, awards and advanced stats for the Team Boxing League, from tblstats.com. No key needed. Full field reference: https://www.tblstats.com/developers',
    termsOfService: 'https://www.tblstats.com/developers/terms',
  },
  externalDocs: { url: 'https://www.tblstats.com/developers', description: 'Field-by-field reference' },
  servers: [{ url: 'https://www.tblstats.com/api/v1' }],
  paths: {
    '/standings': get('Team standings, ordered by rank', [season, phase], 'Every team with its record'),
    '/leaders': get(
      'Top fighters in each stat category',
      [{ ...season, description: 'Season id, or "career" for all seasons combined.' }, phase],
      'Leaders per category',
    ),
    '/results/latest': get('Every match from the most recent fight date', [season, phase], 'Latest results'),
    '/matches/{id}': get(
      'One match: box score, rounds, win probability, comeback, highlights, YouTube video',
      [pathParam('id', 'Match ID. Match IDs restart each season, so pass ?season= too.'), season],
      'One match',
    ),
    '/schedule': get('The season schedule with results', [season], 'Schedule entries'),
    '/teams/{slug}': get(
      'One team: standing, roster, match log, next match',
      [pathParam('slug', 'Team slug, e.g. "philly-smoke". See /standings for every slug.'), season, phase],
      'One team',
    ),
    '/fighters': get('Every fighter in a season with stats', [season, phase], 'Fighter directory'),
    '/fighters/{id}': get(
      'One fighter: profile, fight history, season lines and career totals',
      [pathParam('id', 'Stable Fighter ID, e.g. "21". A name slug also works.'), season, phase],
      'One fighter',
    ),
    '/seasons': get('Every league season, newest first', [], 'Seasons'),
    '/playoffs': get('The playoff bracket', [season], 'Bracket'),
    '/awards': get('Every season’s awards and champions', [], 'Awards'),
    '/advanced': get(
      'Win probability added, leverage, opponent-adjusted ratings, comebacks',
      [season, phase],
      'Advanced stats',
    ),
  },
  components: {
    schemas: {
      Envelope: {
        type: 'object',
        required: ['data', 'meta'],
        properties: {
          data: { description: 'The result. Shape per endpoint: see https://www.tblstats.com/developers' },
          meta: {
            type: 'object',
            properties: {
              season: { type: 'string' },
              phase: { type: 'string' },
              sheet_last_updated: { type: ['string', 'null'], format: 'date-time' },
              generated_at: { type: 'string', format: 'date-time' },
            },
          },
        },
      },
      Error: {
        type: 'object',
        properties: {
          error: {
            type: 'object',
            properties: {
              status: { type: 'integer' },
              code: { type: 'string' },
              message: { type: 'string' },
            },
          },
        },
      },
    },
    responses: {
      Error: {
        description: 'Error with a machine-readable code',
        content: { 'application/json': { schema: { $ref: '#/components/schemas/Error' } } },
      },
    },
  },
};

export const dynamic = 'force-static';

export function GET(request: Request) {
  return jsonOk(request, SPEC);
}

export function OPTIONS(request: Request) {
  return preflight(request);
}
