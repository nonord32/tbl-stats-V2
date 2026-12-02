// scripts/fighter-ids.test.mjs
// Fighter identity from the Data tab's "Fighter ID" column.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  normalizeId,
  resolveFighterIdentities,
  checkFighterIds,
} from '../src/lib/fighterIds/core.ts';

// Same rules as toSlug in src/lib/data.ts.
const slug = (n) => n.toLowerCase().replace(/[^a-z0-9\s-]/g, '').trim().replace(/\s+/g, '-');

let rowNo = 2;
const row = (name, id, matchId = '1', roundId = String(rowNo), opponentName = '') => ({
  row: rowNo++,
  name,
  id,
  matchId,
  roundId,
  opponentName,
});

test('normalizeId treats blank and N/A as no ID', () => {
  assert.equal(normalizeId(''), '');
  assert.equal(normalizeId('  '), '');
  assert.equal(normalizeId('N/A'), '');
  assert.equal(normalizeId('#N/A'), '');
  assert.equal(normalizeId(' 12 '), '12');
});

test('one ID with two spellings becomes one fighter under the most common name', () => {
  const ident = resolveFighterIdentities(
    [row('Jordan Reyes', '7'), row('Jordan Reyes', '7'), row('Jordon Reyes', '7')],
    slug,
  );
  assert.equal(ident.nameFor('Jordon Reyes', '7'), 'Jordan Reyes');
  assert.equal(ident.nameFor('Jordan Reyes', '7'), 'Jordan Reyes');
  assert.deepEqual(ident.idBySlug, { 'jordan-reyes': '7' });
  assert.deepEqual(ident.aliasSlugs, { 'jordon-reyes': 'jordan-reyes' });
});

test('former names still resolve to the fighter after a rename', () => {
  const ident = resolveFighterIdentities(
    [row('Travorus Barnes', '77'), row('Sam Lee', '1')],
    slug,
    { '77': ['Travorus Vigne'], '1': ['Sam Lee'], '999': ['Nobody Here'] },
  );
  assert.deepEqual(ident.aliasSlugs, { 'travorus-vigne': 'travorus-barnes' });
});

test('two people with the same name but different IDs stay apart', () => {
  const ident = resolveFighterIdentities([row('Sam Lee', '1'), row('Sam Lee', '2')], slug);
  const a = ident.nameFor('Sam Lee', '1');
  const b = ident.nameFor('Sam Lee', '2');
  assert.equal(a, 'Sam Lee');
  assert.equal(b, 'Sam Lee (#2)');
  assert.notEqual(slug(a), slug(b));
  assert.deepEqual(ident.idBySlug, { 'sam-lee': '1', 'sam-lee-2': '2' });
});

test('rows without an ID keep the typed name', () => {
  const ident = resolveFighterIdentities([row('Ana Cruz', '')], slug);
  assert.equal(ident.nameFor(' Ana Cruz ', ''), 'Ana Cruz');
  assert.deepEqual(ident.idBySlug, {});
});

test('check: a clean sheet is ok', () => {
  const r = checkFighterIds(
    [
      row('A One', '1', '1', '10', 'B Two'),
      row('B Two', '2', '1', '10', 'A One'),
    ],
    slug,
  );
  assert.equal(r.ok, true);
  assert.equal(r.totals.fighters, 2);
  assert.equal(r.totals.fighters_with_id, 2);
});

test('check: lists missing, partly filled and conflicting IDs', () => {
  rowNo = 2;
  const rows = [
    row('No Id', ''), // row 2
    row('Half Filled', '5'), // row 3
    row('Half Filled', ''), // row 4
    row('Typo Name', '6'),
    row('Typo Nmae', '6'),
    row('Same Name', '8'),
    row('Same Name', '9'),
    row('N/A', ''), // placeholder, ignored
  ];
  const r = checkFighterIds(rows, slug);
  assert.equal(r.ok, false);
  assert.deepEqual(r.missing_ids, [{ name: 'No Id', rows: [2] }]);
  assert.deepEqual(r.partly_filled, [{ name: 'Half Filled', id: '5', rows_without_id: [4] }]);
  assert.deepEqual(r.id_with_several_names, [{ id: '6', names: ['Typo Name', 'Typo Nmae'] }]);
  assert.deepEqual(r.name_with_several_ids, [{ name: 'Same Name', ids: ['8', '9'] }]);
  assert.equal(r.totals.rows, 7);
});

test('check: flags an Opponent Name that does not match the other row of the bout', () => {
  rowNo = 2;
  const r = checkFighterIds(
    [
      row('A One', '1', '3', '20', 'Someone Else'),
      row('B Two', '2', '3', '20', 'A One'),
    ],
    slug,
  );
  assert.deepEqual(r.opponent_mismatches, [
    { row: 2, fighter: 'A One', opponent_name_column: 'Someone Else', other_row_fighter: 'B Two' },
  ]);
});

test('check: an opponent spelled like a known alias is not a mismatch', () => {
  const r = checkFighterIds(
    [
      row('Jordan Reyes', '7', '4', '30', 'B Two'),
      row('B Two', '2', '4', '30', 'Jordon Reyes'),
      row('Jordon Reyes', '7', '5', '31', ''),
    ],
    slug,
  );
  assert.deepEqual(r.opponent_mismatches, []);
});
