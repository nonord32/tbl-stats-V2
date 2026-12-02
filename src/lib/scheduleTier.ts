// Strength of schedule as a plain label. The raw number (average opponent
// quality, in net points per round) is hard to read, so fans see a tier: the
// top third of qualified fighters by SOS faced a "Tough" schedule, the bottom
// third an "Easy" one. No runtime imports, so it can be used anywhere.

export type ScheduleTier = 'Tough' | 'Average' | 'Easy';

/** The two cut points (bottom-third and top-third boundaries). */
export function scheduleCutoffs(values: number[]): [number, number] {
  const v = values.filter((x) => Number.isFinite(x)).sort((a, b) => a - b);
  if (v.length === 0) return [0, 0];
  const at = (q: number) => v[Math.min(v.length - 1, Math.max(0, Math.floor(q * v.length)))];
  return [at(1 / 3), at(2 / 3)];
}

export function scheduleTier(sos: number, [lo, hi]: [number, number]): ScheduleTier {
  if (sos >= hi) return 'Tough';
  if (sos < lo) return 'Easy';
  return 'Average';
}
