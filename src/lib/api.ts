import { supabase, PHOTO_BUCKET } from './supabase';
import { keyFor } from './device';
import type { FinaleResult, GroupBundle, LogEntry, Outcome, Settings, Stage, DeadTier } from './types';

async function rpc<T>(fn: string, args: Record<string, unknown>): Promise<T> {
  const { data, error } = await supabase.rpc(fn, args);
  if (error) throw new Error(error.message);
  return data as T;
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
async function select<T = any>(query: PromiseLike<{ data: unknown; error: { message: string } | null }>): Promise<T> {
  const { data, error } = await query;
  if (error) throw new Error(error.message);
  return data as T;
}

export async function fetchGroupBundle(id: string): Promise<GroupBundle> {
  const [group, players, scores, nights, verdicts, finale, settings] = await Promise.all([
    select(supabase.from('groups').select('*').eq('id', id).single()),
    select(supabase.from('players').select('*').eq('group_id', id).order('seat')),
    select(supabase.from('room_scores').select('*').eq('group_id', id).order('round')),
    select(supabase.from('nights').select('*').eq('group_id', id).order('round')),
    select(supabase.from('verdicts').select('*').eq('group_id', id).order('round')),
    select(supabase.from('finale_results').select('*').eq('group_id', id).maybeSingle()),
    select(supabase.from('settings').select('*').single()),
  ]);
  return { group, players, scores, nights, verdicts, finale, settings } as GroupBundle;
}

/** Every group, or just the given ones. */
export async function fetchAllBundles(ids?: string[]): Promise<GroupBundle[]> {
  if (ids?.length === 0) return [];
  const groups = supabase.from('groups').select('*').order('number');
  const players = supabase.from('players').select('*').order('seat');
  const scores = supabase.from('room_scores').select('*');
  const finales = supabase.from('finale_results').select('*');
  const [gs, ps, ss, fs, settings] = await Promise.all([
    select(ids ? groups.in('id', ids) : groups),
    select(ids ? players.in('group_id', ids) : players),
    select(ids ? scores.in('group_id', ids) : scores),
    select(ids ? finales.in('group_id', ids) : finales),
    select(supabase.from('settings').select('*').single()),
  ]);
  return (gs as GroupBundle['group'][]).map((group) => ({
    group,
    players: (ps as GroupBundle['players']).filter((p) => p.group_id === group.id),
    scores: (ss as GroupBundle['scores']).filter((s) => s.group_id === group.id),
    nights: [],
    verdicts: [],
    finale: (fs as FinaleResult[]).find((f) => f.group_id === group.id) ?? null,
    settings: settings as Settings,
  }));
}

export const fetchLog = (id: string) =>
  select<LogEntry[]>(
    supabase.from('event_log').select('*').eq('group_id', id).order('at', { ascending: false }).limit(100),
  );

export async function uploadPhoto(groupId: string, blob: Blob): Promise<string> {
  const path = `${groupId}/${crypto.randomUUID()}.jpg`;
  const { error } = await supabase.storage.from(PHOTO_BUCKET).upload(path, blob, { contentType: 'image/jpeg' });
  if (error) throw new Error(error.message);
  return path;
}

/** This device's Group Leader key for a group. Group Leader-only calls fail without one. */
function k(g: string): string {
  const key = keyFor(g);
  if (!key) throw new Error('This device isn’t the Group Leader for this group.');
  return key;
}

export const api = {
  createGroup: (number: number, name: string) =>
    rpc<{ id: string; code: string; key: string }>('create_group', { p_number: number, p_name: name }),
  joinGroup: (code: string, name: string) =>
    rpc<{ group_id: string; player_id: string; token: string }>('join_group', { p_code: code, p_name: name }),
  rejoin: (code: string) =>
    rpc<{ kind: 'player'; group_id: string; player_id: string; token: string } | { kind: 'ogl'; group_id: string; key: string }>(
      'rejoin', { p_code: code },
    ),
  myRejoinCode: (g: string, token: string) => rpc<string>('my_rejoin_code', { p_group: g, p_token: token }),
  oglRejoinCode: (g: string) => rpc<string>('ogl_rejoin_code', { p_group: g, p_key: k(g) }),
  playerRejoinCodes: (g: string) =>
    rpc<{ player_id: string; rejoin_code: string }[]>('player_rejoin_codes', { p_group: g, p_key: k(g) }),
  addPlayer: (g: string, name: string) => rpc<void>('add_player', { p_group: g, p_key: k(g), p_name: name }),
  removePlayer: (g: string, p: string) => rpc<void>('remove_player', { p_group: g, p_key: k(g), p_player: p }),
  unlinkPlayer: (g: string, p: string) => rpc<void>('unlink_player', { p_group: g, p_key: k(g), p_player: p }),
  startGame: (g: string) => rpc<void>('start_game', { p_group: g, p_key: k(g) }),
  startActTwo: (g: string) => rpc<void>('start_act_two', { p_group: g, p_key: k(g) }),

  setPhoto: (g: string, path: string, aspect: number) =>
    rpc<void>('set_photo', { p_group: g, p_key: k(g), p_path: path, p_aspect: aspect }),
  setMarkers: (g: string, markers: { id: string; x: number; y: number }[], size: number) =>
    rpc<void>('set_markers', { p_group: g, p_key: k(g), p_markers: markers, p_size: size }),
  logRoomPoints: (g: string, round: number, raw: number, marks?: number) =>
    rpc<void>('log_room_points', { p_group: g, p_key: k(g), p_round: round, p_raw: raw, p_marks: marks ?? null }),
  resolveNight: (g: string) =>
    rpc<{ victims: string[] }>('resolve_night', { p_group: g, p_key: k(g) }),
  revealNight: (g: string) => rpc<void>('reveal_night', { p_group: g, p_key: k(g) }),
  beginVote: (g: string) => rpc<Stage>('begin_vote', { p_group: g, p_key: k(g) }),
  /** `token` is the player's phone token; omit it to vote on the Group Leader's device. */
  castVote: (g: string, voter: string, suspect: string, token?: string) =>
    rpc<void>('cast_vote', { p_group: g, p_voter: voter, p_suspect: suspect, p_token: token ?? k(g) }),
  closeVote: (g: string) =>
    rpc<{ outcome: Outcome; accused: string | null }>('close_vote', { p_group: g, p_key: k(g) }),
  skipVote: (g: string) => rpc<void>('skip_vote', { p_group: g, p_key: k(g) }),
  revealVerdict: (g: string) => rpc<void>('reveal_verdict', { p_group: g, p_key: k(g) }),
  voteTally: (g: string, round: number) =>
    rpc<{ suspect_id: string; votes: number }[]>('vote_tally', { p_group: g, p_key: k(g), p_round: round }),
  advanceRound: (g: string) => rpc<Stage>('advance_round', { p_group: g, p_key: k(g) }),
  /** `token` is a player's phone token; omit it to read as the Group Leader. */
  passportMarks: (g: string, token?: string) =>
    rpc<{ player_id: string; faded: boolean }[]>('passport_marks', { p_group: g, p_key: token ?? k(g) }),
  /** `code` is the two-digit boxes run together. `token` as in castVote. */
  openGuardSafe: (g: string, code: string, token?: string) =>
    rpc<boolean>('open_guard_safe', { p_group: g, p_key: token ?? k(g), p_code: code }),
  finaleSummary: (g: string) =>
    rpc<{ werewolves_at_large: number }>('finale_summary', { p_group: g, p_key: k(g) }),

  beginRevenantVote: (g: string) => rpc<void>('begin_revenant_vote', { p_group: g, p_key: k(g) }),
  closeRevenantVote: (g: string) => rpc<void>('close_revenant_vote', { p_group: g, p_key: k(g) }),
  beginCharonVote: (g: string) => rpc<void>('begin_charon_vote', { p_group: g, p_key: k(g) }),
  closeCharonVote: (g: string) => rpc<void>('close_charon_vote', { p_group: g, p_key: k(g) }),
  /** `targets` are player ids (revenants) or one map marker id (Charon). `token` as in castVote. */
  castFinaleVote: (g: string, voter: string, targets: string[], token?: string) =>
    rpc<void>('cast_finale_vote', { p_group: g, p_voter: voter, p_targets: targets, p_token: token ?? k(g) }),

  renameGroup: (g: string, number: number, name: string) =>
    rpc<void>('rename_group', { p_group: g, p_key: k(g), p_number: number, p_name: name }),
  renamePlayer: (g: string, p: string, name: string) =>
    rpc<void>('rename_player', { p_group: g, p_key: k(g), p_player: p, p_name: name }),
  setPlayerAlive: (g: string, p: string, alive: boolean) =>
    rpc<void>('set_player_alive', { p_group: g, p_key: k(g), p_player: p, p_alive: alive }),
  setFirstRoom: (g: string, room: number) =>
    rpc<void>('set_first_room', { p_group: g, p_key: k(g), p_room: room }),
  adjustCurse: (g: string, delta: number) => rpc<void>('adjust_curse', { p_group: g, p_key: k(g), p_delta: delta }),
  setStage: (g: string, round: number, stage: 'hotel' | 'room' | 'finale') =>
    rpc<void>('set_stage', { p_group: g, p_key: k(g), p_round: round, p_stage: stage }),

  excoVerify: (pin: string) => rpc<boolean>('exco_verify', { p_pin: pin }),
  excoTheDead: (pin: string, g: string) => rpc<string[]>('exco_werewolves', { p_pin: pin, p_group: g }),
  excoReset: (pin: string, g: string) => rpc<void>('exco_reset', { p_pin: pin, p_group: g }),
  excoReroll: (pin: string, g: string) => rpc<void>('exco_reroll', { p_pin: pin, p_group: g }),
  excoDelete: (pin: string, g: string) => rpc<void>('exco_delete', { p_pin: pin, p_group: g }),
  excoSetDeadTiers: (pin: string, tiers: DeadTier[]) => rpc<void>('exco_set_wolf_tiers', { p_pin: pin, p_tiers: tiers }),
  excoSetDeadCount: (pin: string, g: string, count: number | null) =>
    rpc<void>('exco_set_wolf_count', { p_pin: pin, p_group: g, p_count: count }),
  excoSetSettings: (pin: string, s: Settings) =>
    rpc<void>('exco_set_settings', {
      p_pin: pin,
      p_mode: s.score_mode,
      p_flat: s.flat_per_mark,
      p_mult: s.mult_per_mark,
    }),
  excoSetFinalePoints: (pin: string, s: Settings) =>
    rpc<void>('exco_set_finale_points', {
      p_pin: pin,
      p_one: s.finale_pts_one,
      p_two: s.finale_pts_two,
      p_charon: s.finale_pts_charon,
    }),
  /** Creates a point of interest when `m.id` is null; returns the marker's id. */
  excoCharon: (pin: string) => rpc<string | null>('exco_charon', { p_pin: pin }),
  excoSetCharon: (pin: string, marker: string | null) => rpc<void>('exco_set_charon', { p_pin: pin, p_marker: marker }),
  excoGuardSafe: (pin: string) => rpc<string | null>('exco_guard_safe', { p_pin: pin }),
  excoSetGuardSafe: (pin: string, code: string | null) => rpc<void>('exco_set_guard_safe', { p_pin: pin, p_code: code }),
  excoSaveMarker: (pin: string, m: { id: string | null; name: string; blurb: string; image: string | null; x: number; y: number }) =>
    rpc<string>('exco_save_marker', {
      p_pin: pin,
      p_id: m.id,
      p_name: m.name,
      p_blurb: m.blurb,
      p_image: m.image ?? '',
      p_x: Math.round(m.x),
      p_y: Math.round(m.y),
    }),
  excoDeleteMarker: (pin: string, id: string) => rpc<void>('exco_delete_marker', { p_pin: pin, p_id: id }),
  excoSaveRoute: (pin: string, place: string, points: [number, number][]) =>
    rpc<void>('exco_save_route', { p_pin: pin, p_place: place, p_points: points }),
};
