import { supabase, PHOTO_BUCKET } from './supabase';
import type { GroupBundle, LogEntry, Outcome, Settings, Stage } from './types';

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
  const [group, players, scores, nights, verdicts, settings] = await Promise.all([
    select(supabase.from('groups').select('*').eq('id', id).single()),
    select(supabase.from('players').select('*').eq('group_id', id).order('seat')),
    select(supabase.from('room_scores').select('*').eq('group_id', id).order('round')),
    select(supabase.from('nights').select('*').eq('group_id', id).order('round')),
    select(supabase.from('verdicts').select('*').eq('group_id', id).order('round')),
    select(supabase.from('settings').select('*').single()),
  ]);
  return { group, players, scores, nights, verdicts, settings } as GroupBundle;
}

export async function fetchAllBundles(): Promise<GroupBundle[]> {
  const [groups, players, scores, settings] = await Promise.all([
    select(supabase.from('groups').select('*').order('number')),
    select(supabase.from('players').select('*').order('seat')),
    select(supabase.from('room_scores').select('*')),
    select(supabase.from('settings').select('*').single()),
  ]);
  return (groups as GroupBundle['group'][]).map((group) => ({
    group,
    players: (players as GroupBundle['players']).filter((p) => p.group_id === group.id),
    scores: (scores as GroupBundle['scores']).filter((s) => s.group_id === group.id),
    nights: [],
    verdicts: [],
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

export const api = {
  createGroup: (number: number, name: string, roster: string[]) =>
    rpc<string>('create_group', { p_number: number, p_name: name, p_roster: roster }),
  setPhoto: (g: string, path: string, aspect: number) =>
    rpc<void>('set_photo', { p_group: g, p_path: path, p_aspect: aspect }),
  setMarkers: (g: string, markers: { id: string; x: number; y: number }[], size: number) =>
    rpc<void>('set_markers', { p_group: g, p_markers: markers, p_size: size }),
  logRoomPoints: (g: string, round: number, raw: number, marks?: number) =>
    rpc<void>('log_room_points', { p_group: g, p_round: round, p_raw: raw, p_marks: marks ?? null }),
  resolveNight: (g: string) => rpc<{ victims: string[]; chorus: boolean }>('resolve_night', { p_group: g }),
  beginVote: (g: string) => rpc<Stage>('begin_vote', { p_group: g }),
  castVote: (g: string, voter: string, suspect: string) =>
    rpc<void>('cast_vote', { p_group: g, p_voter: voter, p_suspect: suspect }),
  voteProgress: (g: string) => rpc<string[]>('vote_progress', { p_group: g }),
  closeVote: (g: string) => rpc<{ outcome: Outcome; accused: string | null }>('close_vote', { p_group: g }),
  skipVote: (g: string) => rpc<void>('skip_vote', { p_group: g }),
  voteTally: (g: string, round: number) =>
    rpc<{ suspect_id: string; votes: number }[]>('vote_tally', { p_group: g, p_round: round }),
  advanceRound: (g: string) => rpc<Stage>('advance_round', { p_group: g }),
  passportMarks: (g: string) => rpc<{ player_id: string; faded: boolean }[]>('passport_marks', { p_group: g }),
  finaleSummary: (g: string) => rpc<{ werewolves_at_large: number }>('finale_summary', { p_group: g }),

  renameGroup: (g: string, number: number, name: string) =>
    rpc<void>('rename_group', { p_group: g, p_number: number, p_name: name }),
  renamePlayer: (g: string, p: string, name: string) =>
    rpc<void>('rename_player', { p_group: g, p_player: p, p_name: name }),
  setPlayerAlive: (g: string, p: string, alive: boolean) =>
    rpc<void>('set_player_alive', { p_group: g, p_player: p, p_alive: alive }),
  adjustCurse: (g: string, delta: number) => rpc<void>('adjust_curse', { p_group: g, p_delta: delta }),
  setStage: (g: string, round: number, stage: 'room' | 'finale') =>
    rpc<void>('set_stage', { p_group: g, p_round: round, p_stage: stage }),

  excoVerify: (pin: string) => rpc<boolean>('exco_verify', { p_pin: pin }),
  excoWerewolves: (pin: string, g: string) => rpc<string[]>('exco_werewolves', { p_pin: pin, p_group: g }),
  excoReset: (pin: string, g: string) => rpc<void>('exco_reset', { p_pin: pin, p_group: g }),
  excoReroll: (pin: string, g: string) => rpc<void>('exco_reroll', { p_pin: pin, p_group: g }),
  excoDelete: (pin: string, g: string) => rpc<void>('exco_delete', { p_pin: pin, p_group: g }),
  excoSetSettings: (pin: string, s: Settings) =>
    rpc<void>('exco_set_settings', {
      p_pin: pin,
      p_mode: s.score_mode,
      p_flat: s.flat_per_mark,
      p_mult: s.mult_per_mark,
    }),
};
