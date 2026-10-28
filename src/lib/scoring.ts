import { ROOMS, type RoomName, type Group, type Player, type RoomScore, type Settings, type DeadTier, type FinaleResult } from './types';

// The curse-mark formula is still TBD with the activities team; EXCO can switch
// between a flat deduction and a multiplier from the EXCO view.
export function adjustedPoints(raw: number, marks: number, s: Settings): number {
  if (s.score_mode === 'multiplier') return Math.round(raw * Math.max(0, 1 - marks * s.mult_per_mark));
  return Math.max(0, raw - marks * s.flat_per_mark);
}

/** Act 3 points from the finale votes revealed so far. */
export function finalePoints(f: FinaleResult | null, s: Settings): { revenants: number; charon: number } {
  const real = new Set(f?.revenants ?? []);
  const caught = (f?.revenant_picks ?? []).filter((id) => real.has(id)).length;
  return {
    revenants: caught >= 2 ? s.finale_pts_two : caught === 1 ? s.finale_pts_one : 0,
    charon: f?.charon_pick && f.charon_pick === f.charon_answer ? s.finale_pts_charon : 0,
  };
}

export function totalPoints(scores: RoomScore[], s: Settings, finale: FinaleResult | null = null): number {
  const f = finalePoints(finale, s);
  return scores.reduce((sum, r) => sum + adjustedPoints(r.raw_points, r.marks_at_entry, s), 0) + f.revenants + f.charon;
}

export function formulaLabel(s: Settings): string {
  return s.score_mode === 'multiplier'
    ? `−${Math.round(s.mult_per_mark * 100)}% per mark`
    : `−${s.flat_per_mark} pts per mark`;
}

export function groupTitle(g: Group): string {
  return `Group ${g.number}${g.name ? ` · ${g.name}` : ''}`;
}

/** The named room a group is in for a given round, following its circular order. */
export function roomName(g: Group, round = g.round): RoomName {
  return ROOMS[(((g.first_room ?? 0) + round - 1) % ROOMS.length + ROOMS.length) % ROOMS.length];
}

/** What the group is doing right now within its current room. */
export function phaseLabel(g: Group, players?: Player[]): string {
  if (g.stage === 'lobby') return 'Check-in';
  if (g.stage === 'hotel') return 'Act 1 · Hotel Monad';
  if (!g.photo_path || players?.some((p) => p.marker_x == null)) return 'Setup';
  switch (g.stage) {
    case 'room': return 'Day · before resolving the night';
    case 'night': return 'Night reveal';
    case 'vote': return 'Voting';
    case 'verdict': return 'Verdict';
    case 'finale': return 'Finale';
  }
}

export function stageLabel(g: Group, players?: Player[]): string {
  if (g.stage === 'lobby') return 'Lobby';
  if (g.stage === 'hotel') return 'Act 1';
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
