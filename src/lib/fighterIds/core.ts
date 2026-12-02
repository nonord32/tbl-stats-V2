// src/lib/fighterIds/core.ts
//
// Fighter identity from the Data tab's "Fighter ID" column.
//
// The rest of the site keys fighters by a URL slug. This module makes that slug
// come from the fighter's ID, not from whatever name was typed on a row:
//
//   - Every row with an ID is shown under that ID's one official name (the
//     name typed most often with that ID). So a typo or a different spelling on
//     one row no longer splits a fighter in two.
//   - Two different IDs never share a slug. If they share a name, the second
//     one gets its ID added to its display name ("Jane Doe (#12)").
//   - Rows without an ID fall back to the typed name. That is the only place a
//     name still decides identity, and checkFighterIds() lists every such row
//     so they can be filled in.
//
// No runtime imports (tested directly by scripts/fighter-ids.test.mjs). The
// slug function is passed in so this file stays dependency-free.

export type Slugify = (name: string) => string;

/** One fighter's row on the Data tab, reduced to what identity needs. */
export interface IdRow {
  /** Sheet row number (1-based, as shown in Google Sheets). */
  row: number;
  name: string;
  id: string;
  matchId: string;
  roundId: string;
  /** The "Opponent Name" column, if the sheet has one. Only used for checks. */
  opponentName: string;
}

/** Blank, "N/A" and "#N/A" all mean "no ID". */
export function normalizeId(raw: string | null | undefined): string {
  const v = (raw ?? "").trim();
  if (!v) return "";
  const up = v.toUpperCase();
  if (up === "N/A" || up === "#N/A" || up === "NA" || up === "-") return "";
  return v;
}

function isRealName(name: string): boolean {
  const n = name.trim();
  return !!n && n.toUpperCase() !== "N/A";
}

export interface FighterIdentities {
  /** The name a row should be shown and keyed under. */
  nameFor(typedName: string, rawId: string): string;
  /** Final slug → stable ID, for every fighter that has one. */
  idBySlug: Record<string, string>;
  /** Slug of any other spelling seen with an ID → that fighter's slug. */
  aliasSlugs: Record<string, string>;
}

/**
 * Names a fighter used to have on the sheet, by Fighter ID. When a name is
 * corrected on the sheet the old spelling disappears from the Data tab, so
 * without this list its old links (/fighters/<old-slug>, /api/v1/fighters/<old-slug>)
 * would 404. Add an entry whenever an official name changes.
 */
export const FORMER_NAMES: Readonly<Record<string, readonly string[]>> = {
  // 2026-12-02: spellings corrected to match BoxRec (Noah).
  "21": ["Florencia Parajes Britos"],
  "42": ["Dislan Rivaux Gainza"],
  "77": ["Travorus Vigne"],
  "106": ["Keandrae Leatherwood"],
  "121": ["Jannat Rafeq"],
  "132": ["Abimola Osundairo"],
  "138": ["Jack Sambiakuu"],
  "224": ["Lionel Omar Colon Santana"],
  "230": ["Jeremey Hill"],
  "261": ["Henri Cedeno"],
};

export function resolveFighterIdentities(
  rows: readonly IdRow[],
  slugify: Slugify,
  formerNames: Readonly<Record<string, readonly string[]>> = FORMER_NAMES,
): FighterIdentities {
  // 1. Count the names typed with each ID, in first-seen order.
  const namesById = new Map<string, Map<string, number>>();
  for (const r of rows) {
    const id = normalizeId(r.id);
    const name = r.name.trim();
    if (!id || !isRealName(name)) continue;
    const counts = namesById.get(id) ?? new Map<string, number>();
    counts.set(name, (counts.get(name) ?? 0) + 1);
    namesById.set(id, counts);
  }

  // 2. Official name per ID = most common spelling (ties: first seen).
  //    Give each ID a slug no other ID has.
  const nameById = new Map<string, string>();
  const slugOwner = new Map<string, string>(); // slug → id
  for (const [id, counts] of namesById) {
    let best = "";
    let bestN = -1;
    for (const [name, n] of counts) {
      if (n > bestN) {
        best = name;
        bestN = n;
      }
    }
    let display = best;
    if (slugOwner.has(slugify(display))) display = `${best} (#${id})`;
    nameById.set(id, display);
    slugOwner.set(slugify(display), id);
  }

  const idBySlug: Record<string, string> = {};
  for (const [slug, id] of slugOwner) idBySlug[slug] = id;

  const aliasSlugs: Record<string, string> = {};
  for (const [id, counts] of namesById) {
    const official = slugify(nameById.get(id)!);
    for (const name of counts.keys()) {
      const s = slugify(name);
      if (s !== official && !slugOwner.has(s)) aliasSlugs[s] = official;
    }
  }
  // Old names that are no longer on the sheet keep their links working.
  for (const [rawId, names] of Object.entries(formerNames)) {
    const id = normalizeId(rawId);
    if (!nameById.has(id)) continue;
    const official = slugify(nameById.get(id)!);
    for (const name of names) {
      const s = slugify(name);
      if (s && s !== official && !slugOwner.has(s) && !(s in aliasSlugs)) aliasSlugs[s] = official;
    }
  }

  return {
    nameFor(typedName: string, rawId: string): string {
      const id = normalizeId(rawId);
      if (id && nameById.has(id)) return nameById.get(id)!;
      return typedName.trim();
    },
    idBySlug,
    aliasSlugs,
  };
}

// ─── Data check ────────────────────────────────────────────────────────────────

export interface FighterIdReport {
  ok: boolean;
  totals: {
    rows: number;
    rows_with_id: number;
    rows_without_id: number;
    fighters: number;
    fighters_with_id: number;
    fighters_without_id: number;
  };
  /** Fighters with no ID on any row. */
  missing_ids: { name: string; rows: number[] }[];
  /** Fighters with an ID on some rows but blank on others. */
  partly_filled: { name: string; id: string; rows_without_id: number[] }[];
  /** One ID typed with more than one name. */
  id_with_several_names: { id: string; names: string[] }[];
  /** One name typed with more than one ID. Fine only if they really are two people. */
  name_with_several_ids: { name: string; ids: string[] }[];
  /** Rows where "Opponent Name" doesn't match who the other row of the same bout says. */
  opponent_mismatches: {
    row: number;
    fighter: string;
    opponent_name_column: string;
    other_row_fighter: string;
  }[];
}

export function checkFighterIds(
  rows: readonly IdRow[],
  slugify: Slugify,
): FighterIdReport {
  const real = rows.filter((r) => isRealName(r.name));
  const ident = resolveFighterIdentities(real, slugify);

  const idsByNameSlug = new Map<
    string,
    { name: string; ids: Set<string>; blankRows: number[] }
  >();
  const namesById = new Map<string, Set<string>>();
  let withId = 0;
  for (const r of real) {
    const id = normalizeId(r.id);
    const name = r.name.trim();
    const s = slugify(name);
    const e = idsByNameSlug.get(s) ?? {
      name,
      ids: new Set<string>(),
      blankRows: [],
    };
    if (id) {
      withId++;
      e.ids.add(id);
      const names = namesById.get(id) ?? new Set<string>();
      names.add(name);
      namesById.set(id, names);
    } else {
      e.blankRows.push(r.row);
    }
    idsByNameSlug.set(s, e);
  }

  const missing_ids: FighterIdReport["missing_ids"] = [];
  const partly_filled: FighterIdReport["partly_filled"] = [];
  const name_with_several_ids: FighterIdReport["name_with_several_ids"] = [];
  for (const e of idsByNameSlug.values()) {
    if (e.ids.size === 0) {
      // A name with no ID that is only another spelling of an ID'd fighter
      // still counts as missing: the row itself needs the ID.
      missing_ids.push({ name: e.name, rows: e.blankRows });
    } else if (e.blankRows.length > 0) {
      partly_filled.push({
        name: e.name,
        id: [...e.ids][0],
        rows_without_id: e.blankRows,
      });
    }
    if (e.ids.size > 1)
      name_with_several_ids.push({ name: e.name, ids: [...e.ids] });
  }

  const id_with_several_names: FighterIdReport["id_with_several_names"] = [];
  for (const [id, names] of namesById) {
    const distinct = new Set([...names].map(slugify));
    if (distinct.size > 1)
      id_with_several_names.push({ id, names: [...names] });
  }

  // Opponent check: the two rows of a bout share Match ID + Round ID.
  const opponent_mismatches: FighterIdReport["opponent_mismatches"] = [];
  const byBout = new Map<string, IdRow[]>();
  for (const r of real) {
    if (!r.matchId || !r.roundId) continue;
    const k = `${r.matchId}|${r.roundId}`;
    const list = byBout.get(k) ?? [];
    list.push(r);
    byBout.set(k, list);
  }
  for (const pair of byBout.values()) {
    if (pair.length !== 2) continue;
    for (const [me, other] of [
      [pair[0], pair[1]],
      [pair[1], pair[0]],
    ] as const) {
      if (!me.opponentName.trim()) continue;
      const typed = slugify(me.opponentName);
      const actual = slugify(other.name);
      const actualOfficial = slugify(ident.nameFor(other.name, other.id));
      const typedOfficial = ident.aliasSlugs[typed] ?? typed;
      if (typed !== actual && typedOfficial !== actualOfficial) {
        opponent_mismatches.push({
          row: me.row,
          fighter: me.name.trim(),
          opponent_name_column: me.opponentName.trim(),
          other_row_fighter: other.name.trim(),
        });
      }
    }
  }

  // Count people, not spellings: every row resolved to its official name.
  const fighters = new Set(
    real.map((r) => slugify(ident.nameFor(r.name, r.id))),
  ).size;
  const fightersWithId = namesById.size;
  const byRow = (a: { rows?: number[] }, b: { rows?: number[] }) =>
    (a.rows?.[0] ?? 0) - (b.rows?.[0] ?? 0);
  missing_ids.sort(byRow);

  return {
    ok:
      missing_ids.length === 0 &&
      partly_filled.length === 0 &&
      id_with_several_names.length === 0 &&
      name_with_several_ids.length === 0 &&
      opponent_mismatches.length === 0,
    totals: {
      rows: real.length,
      rows_with_id: withId,
      rows_without_id: real.length - withId,
      fighters,
      fighters_with_id: fightersWithId,
      fighters_without_id: fighters - fightersWithId,
    },
    missing_ids,
    partly_filled,
    id_with_several_names,
    name_with_several_ids,
    opponent_mismatches,
  };
}
