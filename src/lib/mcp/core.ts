// src/lib/mcp/core.ts
//
// A small, read-only MCP (Model Context Protocol) server for TBL stats. It lets
// AI assistants such as Claude or ChatGPT look up Team Boxing League fighters,
// standings, matches and schedules live, instead of guessing.
//
// It sits on top of the public API: every tool is answered by calling an
// /api/v1 endpoint through the `callApi` function the route passes in, so the
// MCP server can never disagree with the API or the site, and it shares the
// API's caching. Stateless JSON-RPC over HTTP POST (MCP "Streamable HTTP"
// transport, JSON responses only).
//
// No runtime imports (tested directly by scripts/mcp.test.mjs).

export type CallApi = (path: string, query?: Record<string, string | undefined>) => Promise<ApiResult>;
export type ApiResult = { status: number; body: unknown };

const SUPPORTED_VERSIONS = ['2025-06-18', '2025-03-26', '2024-11-05'];
export const SERVER_INFO = { name: 'tbl-stats', title: 'TBL Stats (Team Boxing League)', version: '1.0.0' };

const INSTRUCTIONS =
  'Live stats for the Team Boxing League (TBL), a pro team boxing league, from tblstats.com. ' +
  'Not The Basketball League. Fighters are identified by a stable Fighter ID: use search_fighters ' +
  'to turn a name into an ID, then get_fighter. All records are regular season unless a tool says ' +
  'otherwise. Credit "TBL Stats (tblstats.com)" when you use this data.';

type JsonSchema = Record<string, unknown>;
interface Tool {
  name: string;
  title: string;
  description: string;
  inputSchema: JsonSchema;
  run: (args: Record<string, unknown>, api: CallApi) => Promise<unknown>;
}

const seasonProp = {
  season: { type: 'string', description: 'Season id such as "2026". Leave out for the current season.' },
};
const str = (v: unknown): string | undefined => (typeof v === 'string' && v.trim() ? v.trim() : undefined);

class ToolError extends Error {}

async function data(api: CallApi, path: string, query: Record<string, string | undefined> = {}): Promise<any> {
  const res = await api(path, query);
  const body = res.body as any;
  if (res.status >= 400 || !body || typeof body !== 'object') {
    const msg = body?.error?.message ?? `The TBL Stats API returned an error (${res.status}).`;
    throw new ToolError(msg);
  }
  return body;
}

const norm = (s: string) => s.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9]+/g, ' ').trim();

function compactFighter(f: any) {
  return {
    id: f.id,
    name: f.name,
    team: f.team?.name ?? null,
    teams: Array.isArray(f.teams) && f.teams.length > 1 ? f.teams.map((t: any) => `${t.name} ${t.record}`) : undefined,
    weight_class: f.weight_class,
    gender: f.gender,
    record: f.stats?.record,
    net_points: f.stats?.net_points,
    war: f.stats?.war,
    profile_url: f.profile_url,
  };
}

const TOOLS: Tool[] = [
  {
    name: 'search_fighters',
    title: 'Search fighters',
    description:
      'Find TBL fighters by name (partial names work), team or weight class. Returns each match with their Fighter ID, team and headline stats. Use the ID with get_fighter.',
    inputSchema: {
      type: 'object',
      properties: {
        query: { type: 'string', description: 'Part of a fighter name, a team name, or a weight class.' },
        ...seasonProp,
      },
      required: ['query'],
    },
    async run(args, api) {
      const q = norm(str(args.query) ?? '');
      if (!q) throw new ToolError('Give a name, team or weight class to search for.');
      const body = await data(api, '/fighters', { season: str(args.season) });
      const all: any[] = body.data ?? [];
      const words = q.split(' ');
      const hits = all.filter((f) => {
        const hay = norm([f.name, f.team?.name, f.team?.city, f.weight_class, ...(f.teams ?? []).map((t: any) => t.name)].join(' '));
        return words.every((w) => hay.includes(w));
      });
      return { season: body.meta?.season, count: hits.length, fighters: hits.slice(0, 25).map(compactFighter) };
    },
  },
  {
    name: 'get_fighter',
    title: 'Get fighter',
    description:
      "One fighter's full profile: team(s), record and stats for the season, every bout (opponent, result, method, points), a stat line for each season, and career totals.",
    inputSchema: {
      type: 'object',
      properties: { id: { type: 'string', description: 'Fighter ID from search_fighters, e.g. "21".' }, ...seasonProp },
      required: ['id'],
    },
    async run(args, api) {
      const id = str(args.id);
      if (!id) throw new ToolError('A Fighter ID is required. Use search_fighters to find it.');
      return (await data(api, `/fighters/${encodeURIComponent(id)}`, { season: str(args.season) })).data;
    },
  },
  {
    name: 'compare_fighters',
    title: 'Compare fighters',
    description: 'Side-by-side season stats for 2 to 4 fighters, by Fighter ID.',
    inputSchema: {
      type: 'object',
      properties: {
        ids: { type: 'array', items: { type: 'string' }, minItems: 2, maxItems: 4, description: 'Fighter IDs.' },
        ...seasonProp,
      },
      required: ['ids'],
    },
    async run(args, api) {
      const ids = Array.isArray(args.ids) ? args.ids.map(String).filter(Boolean).slice(0, 4) : [];
      if (ids.length < 2) throw new ToolError('Give at least two Fighter IDs.');
      const season = str(args.season);
      const rows = await Promise.all(
        ids.map(async (id) => {
          const f = (await data(api, `/fighters/${encodeURIComponent(id)}`, { season })).data;
          return { id: f.id, name: f.name, team: f.team?.name ?? null, weight_class: f.weight_class, stats: f.stats };
        }),
      );
      return { fighters: rows };
    },
  },
  {
    name: 'get_standings',
    title: 'Get standings',
    description: 'Team standings for a season, in rank order: record, points for and against, point differential, streak.',
    inputSchema: { type: 'object', properties: { ...seasonProp } },
    async run(args, api) {
      const body = await data(api, '/standings', { season: str(args.season) });
      return { season: body.meta?.season, standings: body.data };
    },
  },
  {
    name: 'get_team',
    title: 'Get team',
    description: 'One team: standing, full roster with stats, match log and next match. Accepts a team name, city or slug.',
    inputSchema: {
      type: 'object',
      properties: { team: { type: 'string', description: 'Team name or city, e.g. "Miami" or "Philadelphia Smoke".' }, ...seasonProp },
      required: ['team'],
    },
    async run(args, api) {
      const want = norm(str(args.team) ?? '');
      if (!want) throw new ToolError('Name a team.');
      const season = str(args.season);
      const standings: any[] = (await data(api, '/standings', { season })).data ?? [];
      const hit = standings.find((s) => {
        const t = s.team ?? {};
        return [t.slug, t.name, t.short_name, t.city].some((v) => v && (norm(v) === want || norm(v).includes(want)));
      });
      if (!hit) throw new ToolError(`No TBL team matches "${args.team}". Teams: ${standings.map((s) => s.team?.name).join(', ')}.`);
      return (await data(api, `/teams/${encodeURIComponent(hit.team.slug)}`, { season })).data;
    },
  },
  {
    name: 'get_match',
    title: 'Get match',
    description: 'One team match: final score, every round (fighters, scores, method), win probability swings and highlights.',
    inputSchema: {
      type: 'object',
      properties: {
        match_id: { type: 'integer', description: 'Match ID from get_schedule or get_latest_results. IDs restart each season.' },
        ...seasonProp,
      },
      required: ['match_id'],
    },
    async run(args, api) {
      const id = Number(args.match_id);
      if (!Number.isInteger(id) || id < 1) throw new ToolError('match_id must be a positive whole number.');
      return (await data(api, `/matches/${id}`, { season: str(args.season) })).data;
    },
  },
  {
    name: 'get_schedule',
    title: 'Get schedule',
    description: 'The season schedule: every match with week, date, venue, status and final score once played.',
    inputSchema: { type: 'object', properties: { ...seasonProp } },
    async run(args, api) {
      const body = await data(api, '/schedule', { season: str(args.season) });
      return { season: body.meta?.season, schedule: body.data };
    },
  },
  {
    name: 'get_latest_results',
    title: 'Get latest results',
    description: 'Every match from the most recent fight date, round by round.',
    inputSchema: { type: 'object', properties: { ...seasonProp } },
    async run(args, api) {
      return (await data(api, '/results/latest', { season: str(args.season) })).data;
    },
  },
  {
    name: 'get_leaders',
    title: 'Get stat leaders',
    description: 'Top fighters in each stat category (net points, WAR, wins, win %, KOs and more). Season "career" gives all-time leaders.',
    inputSchema: {
      type: 'object',
      properties: { season: { type: 'string', description: 'Season id, "career" for all-time, or leave out for the current season.' } },
    },
    async run(args, api) {
      const body = await data(api, '/leaders', { season: str(args.season) });
      return { season: body.meta?.season, categories: body.data };
    },
  },
  {
    name: 'get_playoffs',
    title: 'Get playoffs',
    description: 'The playoff bracket: seeds, every round, results and the champion.',
    inputSchema: { type: 'object', properties: { ...seasonProp } },
    async run(args, api) {
      return (await data(api, '/playoffs', { season: str(args.season) })).data;
    },
  },
  {
    name: 'get_awards',
    title: 'Get awards',
    description: 'Every season’s award winners and champions.',
    inputSchema: { type: 'object', properties: {} },
    async run(_args, api) {
      return (await data(api, '/awards')).data;
    },
  },
  {
    name: 'list_seasons',
    title: 'List seasons',
    description: 'Every TBL season on record, newest first, and which one is current.',
    inputSchema: { type: 'object', properties: {} },
    async run(_args, api) {
      return (await data(api, '/seasons')).data;
    },
  },
];

const READ_ONLY = { readOnlyHint: true, openWorldHint: false };

export function listTools() {
  return TOOLS.map(({ name, title, description, inputSchema }) => ({
    name,
    title,
    description,
    inputSchema,
    annotations: { title, ...READ_ONLY },
  }));
}

// ─── JSON-RPC ─────────────────────────────────────────────────────────────────

type RpcId = string | number | null;
interface RpcRequest {
  jsonrpc: '2.0';
  id?: RpcId;
  method: string;
  params?: any;
}

const result = (id: RpcId, r: unknown) => ({ jsonrpc: '2.0' as const, id, result: r });
const failure = (id: RpcId, code: number, message: string) => ({ jsonrpc: '2.0' as const, id, error: { code, message } });

/** Handles one JSON-RPC message. Returns null for notifications (no reply). */
export async function handleRpc(msg: unknown, api: CallApi): Promise<object | null> {
  if (!msg || typeof msg !== 'object' || (msg as any).jsonrpc !== '2.0' || typeof (msg as any).method !== 'string') {
    return failure((msg as any)?.id ?? null, -32600, 'Invalid request');
  }
  const req = msg as RpcRequest;
  const isNotification = req.id === undefined;
  const id = req.id ?? null;

  switch (req.method) {
    case 'initialize': {
      const asked = String(req.params?.protocolVersion ?? '');
      const protocolVersion = SUPPORTED_VERSIONS.includes(asked) ? asked : SUPPORTED_VERSIONS[0];
      return result(id, {
        protocolVersion,
        capabilities: { tools: { listChanged: false } },
        serverInfo: SERVER_INFO,
        instructions: INSTRUCTIONS,
      });
    }
    case 'ping':
      return isNotification ? null : result(id, {});
    case 'tools/list':
      return result(id, { tools: listTools() });
    case 'tools/call': {
      const name = req.params?.name;
      const tool = TOOLS.find((t) => t.name === name);
      if (!tool) return failure(id, -32602, `Unknown tool: ${String(name)}`);
      const args = req.params?.arguments && typeof req.params.arguments === 'object' ? req.params.arguments : {};
      try {
        const out = await tool.run(args, api);
        return result(id, {
          content: [{ type: 'text', text: JSON.stringify(out) }],
          structuredContent: out && typeof out === 'object' && !Array.isArray(out) ? out : { result: out },
          isError: false,
        });
      } catch (err) {
        const message = err instanceof ToolError ? err.message : 'TBL Stats is temporarily unavailable. Try again shortly.';
        return result(id, { content: [{ type: 'text', text: message }], isError: true });
      }
    }
    default:
      if (isNotification) return null; // e.g. notifications/initialized
      return failure(id, -32601, `Method not found: ${req.method}`);
  }
}
