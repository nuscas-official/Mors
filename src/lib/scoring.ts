import type { Group, Player, RoomScore, Settings, DeadTier } from './types';

// The curse-mark formula is still TBD with the activities team; EXCO can switch
// between a flat deduction and a multiplier from the EXCO view.
export function adjustedPoints(raw: number, marks: number, s: Settings): number {
  if (s.score_mode === 'multiplier') return Math.round(raw * Math.max(0, 1 - marks * s.mult_per_mark));
  return Math.max(0, raw - marks * s.flat_per_mark);
}

export function totalPoints(scores: RoomScore[], s: Settings): number {
  return scores.reduce((sum, r) => sum + adjustedPoints(r.raw_points, r.marks_at_entry, s), 0);
}

export function formulaLabel(s: Settings): string {
  return s.score_mode === 'multiplier'
    ? `−${Math.round(s.mult_per_mark * 100)}% per mark`
    : `−${s.flat_per_mark} pts per mark`;
}

export function groupTitle(g: Group): string {
  return `Group ${g.number}${g.name ? ` · ${g.name}` : ''}`;
}

export function stageLabel(g: Group, players?: Player[]): string {
  if (g.stage === 'lobby') return 'Lobby';
  if (!g.photo_path || players?.some((p) => p.marker_x == null)) return 'Setup';
  switch (g.stage) {
    case 'room': return `Room ${g.round}`;
    case 'night': return `Night ${g.round}`;
    case 'vote': return `Vote ${g.round}`;
    case 'verdict': return `Verdict ${g.round}`;
    case 'finale': return 'Finale';
  }
}

/** Mirrors `_assign_wolves`: the group's override, else the highest tier its roster size reaches. */
export function deadCountFor(n: number, tiers: DeadTier[], override: number | null): number {
  const tier = tiers.filter((t) => t.min_players <= n).sort((a, b) => b.min_players - a.min_players)[0];
  return Math.max(1, Math.min(override ?? tier?.wolves ?? 1, n - 1));
}
