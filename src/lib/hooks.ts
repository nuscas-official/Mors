import { useCallback, useEffect, useRef, useState } from 'react';
import { supabase } from './supabase';
import { api, fetchAllBundles, fetchGroupBundle } from './api';
import type { GroupBundle } from './types';

const GROUP_TABLES = ['players', 'room_scores', 'nights', 'verdicts', 'finale_results'] as const;

/** Loads a value and re-loads it whenever any watched table changes (debounced). */
function useLive<T>(load: () => Promise<T>, channelName: string, subscribe: (ch: ReturnType<typeof supabase.channel>, onChange: () => void) => void) {
  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState<string | null>(null);
  const timer = useRef<number | undefined>(undefined);

  const reload = useCallback(async () => {
    try {
      setData(await load());
      setError(null);
    } catch (e) {
      setError((e as Error).message);
    }
  }, [load]);

  useEffect(() => {
    reload();
    const onChange = () => {
      window.clearTimeout(timer.current);
      timer.current = window.setTimeout(reload, 150);
    };
    // Unique per mount: StrictMode remounts before the old channel is torn down.
    const ch = supabase.channel(`${channelName}-${crypto.randomUUID()}`);
    subscribe(ch, onChange);
    ch.subscribe();
    return () => {
      window.clearTimeout(timer.current);
      supabase.removeChannel(ch);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [reload, channelName]);

  return { data, error, reload };
}

export function useGroupBundle(id: string) {
  const load = useCallback(() => fetchGroupBundle(id), [id]);
  return useLive<GroupBundle>(load, `group-${id}`, (ch, onChange) => {
    ch.on('postgres_changes', { event: '*', schema: 'public', table: 'groups', filter: `id=eq.${id}` }, onChange);
    for (const table of GROUP_TABLES) {
      ch.on('postgres_changes', { event: '*', schema: 'public', table, filter: `group_id=eq.${id}` }, onChange);
    }
  });
}

/** Every group, or just the given ones (e.g. the groups this device runs). */
export function useAllGroups(ids?: string[]) {
  const idKey = ids?.join(',');
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const load = useCallback(() => fetchAllBundles(ids), [idKey]);
  return useLive<GroupBundle[]>(load, `groups-${idKey ?? 'all'}`, (ch, onChange) => {
    for (const table of ['groups', 'players', 'room_scores', 'finale_results'] as const) {
      ch.on('postgres_changes', { event: '*', schema: 'public', table }, onChange);
    }
  });
}

/** Wraps an async action with busy + error state for buttons. */
export function useAction() {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const run = useCallback(async <T,>(fn: () => Promise<T>): Promise<T | undefined> => {
    setBusy(true);
    setError(null);
    try {
      return await fn();
    } catch (e) {
      setError((e as Error).message);
      return undefined;
    } finally {
      setBusy(false);
    }
  }, []);
  return { busy, error, run, setError };
}

/** The Group Leader's view of each linked player's rejoin code, refreshed when phone links change. */
export function useRejoinCodes(groupId: string, players: { id: string; linked: boolean }[]) {
  const [codes, setCodes] = useState<Record<string, string>>({});
  const [error, setError] = useState<string | null>(null);
  const phoneKey = players.map((p) => `${p.id}${p.linked ? 1 : 0}`).join();
  useEffect(() => {
    api.playerRejoinCodes(groupId)
      .then((rows) => {
        setCodes(Object.fromEntries(rows.map((r) => [r.player_id, r.rejoin_code])));
        setError(null);
      })
      .catch((e: Error) => setError(e.message));
  }, [groupId, phoneKey]);
  return { codes, error };
}
