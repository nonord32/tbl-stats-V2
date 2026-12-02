// POST /api/mcp — read-only MCP server for TBL stats (see src/lib/mcp/core.ts).
// Add it to Claude, ChatGPT or any MCP client as a remote server:
//   https://www.tblstats.com/api/mcp
// Stateless: no sessions, no auth, JSON responses. Every tool calls the public
// /api/v1 endpoints on this same deployment, so answers match the API exactly
// and share its CDN cache.
import { NextResponse } from 'next/server';
import { handleRpc, type CallApi } from '@/lib/mcp/core';

export const dynamic = 'force-dynamic';
export const maxDuration = 30;

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'POST, GET, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type, Accept, Mcp-Session-Id, Mcp-Protocol-Version, Authorization',
  'Access-Control-Expose-Headers': 'Mcp-Session-Id',
};

function apiCaller(request: Request): CallApi {
  const origin = new URL(request.url).origin;
  return async (path, query = {}) => {
    const url = new URL(`/api/v1${path}`, origin);
    for (const [k, v] of Object.entries(query)) if (v) url.searchParams.set(k, v);
    const res = await fetch(url, { headers: { Accept: 'application/json' }, signal: AbortSignal.timeout(20_000) });
    let body: unknown = null;
    try {
      body = await res.json();
    } catch {
      body = null;
    }
    return { status: res.status, body };
  };
}

export async function POST(request: Request) {
  let payload: unknown;
  try {
    payload = await request.json();
  } catch {
    return NextResponse.json(
      { jsonrpc: '2.0', id: null, error: { code: -32700, message: 'Parse error' } },
      { status: 400, headers: CORS },
    );
  }
  const api = apiCaller(request);
  if (Array.isArray(payload)) {
    const replies = (await Promise.all(payload.map((m) => handleRpc(m, api)))).filter(Boolean);
    if (replies.length === 0) return new NextResponse(null, { status: 202, headers: CORS });
    return NextResponse.json(replies, { headers: CORS });
  }
  const reply = await handleRpc(payload, api);
  if (!reply) return new NextResponse(null, { status: 202, headers: CORS });
  return NextResponse.json(reply, { headers: CORS });
}

// No server-to-client stream: this server only answers requests.
export function GET() {
  return NextResponse.json(
    { error: 'This MCP server accepts JSON-RPC over POST. See https://www.tblstats.com/developers#mcp-server' },
    { status: 405, headers: { ...CORS, Allow: 'POST, OPTIONS' } },
  );
}

export function DELETE() {
  return new NextResponse(null, { status: 405, headers: { ...CORS, Allow: 'POST, OPTIONS' } });
}

export function OPTIONS() {
  return new NextResponse(null, { status: 204, headers: CORS });
}
