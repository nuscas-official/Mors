export type Stage = 'lobby' | 'hotel' | 'room' | 'night' | 'vote' | 'verdict' | 'finale';
export type DeathCause = 'night' | 'vote' | 'chorus' | 'override';
export type FinalePhase = 'start' | 'revenants' | 'revenants_done' | 'charon' | 'charon_done';
export type Outcome = 'correct' | 'incorrect' | 'tie' | 'skipped';

export interface Group {
  id: string;
  number: number;
  name: string;
  code: string;
  photo_path: string | null;
  photo_aspect: number | null;
  marker_size: number;
  round: number;
  stage: Stage;
  curse_marks: number;
  /** Index into ROOMS of this group's room 1. */
  first_room: number;
  chorus: boolean;
  wolf_count: number | null;
  finale_phase: FinalePhase;
  /** Choices each player makes in the finale vote that is open (revenants named, or 1 location). */
  finale_picks: number;
  created_at: string;
  updated_at: string;
}

export interface Player {
  id: string;
  group_id: string;
  seat: number;
  name: string;
  alive: boolean;
  died_round: number | null;
  died_cause: DeathCause | null;
  marker_x: number | null;
  marker_y: number | null;
  linked: boolean;
  voted_round: number | null;
  /** The finale phase this player last sealed a ballot in. */
  finale_voted: FinalePhase | null;
}

export interface RoomScore {
  group_id: string;
  round: number;
  raw_points: number;
  marks_at_entry: number;
}

export interface Night {
  group_id: string;
  round: number;
  victim_ids: string[];
  chorus_triggered: boolean;
  created_at: string;
  /** When the Group Leader tapped Reveal. Stale once older than created_at (a re-resolved night). */
  revealed_at: string | null;
}

export interface Verdict {
  group_id: string;
  round: number;
  outcome: Outcome;
  accused_id: string | null;
  created_at: string;
  /** When the Group Leader tapped Reveal. Stale once older than created_at (a re-closed vote). */
  revealed_at: string | null;
}

/** Filled in as each finale vote closes, so nothing here is readable before its reveal. */
export interface FinaleResult {
  group_id: string;
  /** The group's final revenant submission. */
  revenant_picks: string[] | null;
  /** The real revenants. */
  revenants: string[] | null;
  /** Map marker the group chose as Charon's location. */
  charon_pick: string | null;
  charon_answer: string | null;
}

export interface DeadTier {
  min_players: number;
  wolves: number;
}

export interface Settings {
  score_mode: 'flat' | 'multiplier';
  flat_per_mark: number;
  mult_per_mark: number;
  wolf_tiers: DeadTier[];
  /** Act 3: points when the revenant vote catches 1, or 2, revenants. */
  finale_pts_one: number;
  finale_pts_two: number;
  /** Act 3: points when the location vote finds Charon. */
  finale_pts_charon: number;
}

export interface LogEntry {
  id: number;
  group_id: string;
  at: string;
  message: string;
}

export interface GroupBundle {
  group: Group;
  players: Player[];
  scores: RoomScore[];
  nights: Night[];
  verdicts: Verdict[];
  finale: FinaleResult | null;
  settings: Settings;
}

export const ROUNDS = 4;

/**
 * Every group visits these in this circular order, starting from its own first_room.
 * The database only stores that index, so names can change freely; each name needs
 * a place on the city map (ROOM_PLACES in places.ts), which the compiler checks.
 */
export const ROOMS = ['Museum / Library', 'Police Station', 'Casino', 'Promenade'] as const;
export type RoomName = (typeof ROOMS)[number];
