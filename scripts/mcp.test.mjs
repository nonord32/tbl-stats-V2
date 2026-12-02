// scripts/mcp.test.mjs
// The MCP server's JSON-RPC handling and tools, against a fake API.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { handleRpc, listTools } from '../src/lib/mcp/core.ts';

const FIGHTERS = [
  { id: '21', name: 'Florencia Parajes Britos', team: { name: 'Las Vegas Hustle', city: 'Las Vegas' }, teams: [{ name: 'Las Vegas Hustle', record: '8-5-0' }, { name: 'NYC Attitude', record: '0-2-0' }], weight_class: 'Featherweight', stats: { record: '8-7-0' } },
  { id: '1', name: 'Nataly Zempoaltecatl', team: { name: 'NYC Attitude', city: 'NYC' }, teams: [], weight_class: 'Bantamweight', stats: { record: '10-5-0' } },
];
const calls = [];
const api = async (path, query = {}) => {
  calls.push([path, query]);
  if (path === '/fighters') return { status: 200, body: { data: FIGHTERS, meta: { season: '2026' } } };
  if (path === '/fighters/21') return { status: 200, body: { data: { id: '21', name: 'Florencia Parajes Britos', stats: { wins: 8 } } } };
  if (path === '/standings') return { status: 200, body: { data: [{ team: { slug: 'miami-assassins', name: 'Miami Assassins', city: 'Miami' } }], meta: { season: '2026' } } };
  if (path === '/teams/miami-assassins') return { status: 200, body: { data: { name: 'Miami Assassins' } } };
  return { status: 404, body: { error: { message: `No fighter with id "${path.split('/').pop()}".` } } };
};
const call = (method, params, id = 1) => handleRpc({ jsonrpc: '2.0', id, method, params }, api);
const tool = async (name, args) => (await call('tools/call', { name, arguments: args })).result;

test('initialize negotiates a supported protocol version', async () => {
  const r = await call('initialize', { protocolVersion: '2025-03-26', capabilities: {}, clientInfo: { name: 't', version: '1' } });
  assert.equal(r.result.protocolVersion, '2025-03-26');
  assert.ok(r.result.capabilities.tools);
  assert.equal(r.result.serverInfo.name, 'tbl-stats');
  const r2 = await call('initialize', { protocolVersion: '1999-01-01' });
  assert.equal(r2.result.protocolVersion, '2025-06-18');
});

test('notifications get no reply; unknown methods are errors', async () => {
  assert.equal(await handleRpc({ jsonrpc: '2.0', method: 'notifications/initialized' }, api), null);
  const r = await call('nope', {});
  assert.equal(r.error.code, -32601);
  const bad = await handleRpc({ hello: 1 }, api);
  assert.equal(bad.error.code, -32600);
});

test('tools/list lists read-only tools with schemas', async () => {
  const r = await call('tools/list', {});
  const names = r.result.tools.map((t) => t.name);
  assert.ok(names.includes('search_fighters') && names.includes('get_fighter') && names.includes('get_standings'));
  for (const t of listTools()) {
    assert.equal(t.inputSchema.type, 'object');
    assert.equal(t.annotations.readOnlyHint, true);
  }
});

test('search_fighters matches partial names and other teams, and returns IDs', async () => {
  const r = await tool('search_fighters', { query: 'parajes' });
  assert.equal(r.isError, false);
  const out = JSON.parse(r.content[0].text);
  assert.equal(out.count, 1);
  assert.equal(out.fighters[0].id, '21');
  assert.deepEqual(out.fighters[0].teams, ['Las Vegas Hustle 8-5-0', 'NYC Attitude 0-2-0']);
  const byTeam = JSON.parse((await tool('search_fighters', { query: 'nyc' })).content[0].text);
  assert.equal(byTeam.count, 2);
});

test('get_fighter passes the season through and reports API errors as tool errors', async () => {
  const ok = await tool('get_fighter', { id: '21', season: '2026' });
  assert.equal(JSON.parse(ok.content[0].text).name, 'Florencia Parajes Britos');
  assert.deepEqual(calls.at(-1), ['/fighters/21', { season: '2026' }]);
  const missing = await tool('get_fighter', { id: '999' });
  assert.equal(missing.isError, true);
  assert.match(missing.content[0].text, /No fighter/);
});

test('get_team resolves a city to the team slug', async () => {
  const r = await tool('get_team', { team: 'miami' });
  assert.equal(JSON.parse(r.content[0].text).name, 'Miami Assassins');
  const none = await tool('get_team', { team: 'Chicago' });
  assert.equal(none.isError, true);
});

test('unknown tool is a protocol error', async () => {
  const r = await call('tools/call', { name: 'delete_everything', arguments: {} });
  assert.equal(r.error.code, -32602);
});
