import { useCallback, useEffect, useState } from 'react';
import { supabase } from './supabase';
import { roomName } from './scoring';
import type { Group, RoomName } from './types';
import type { MapMarker, PlaceKey } from './places';

/**
 * The event's three acts, and the trips between places on the city map.
 * Each phone plays an act's title card when its group enters that act, and a
 * travel trail whenever the group moves between the hotel and somewhere else.
 */

export type Act = 0 | 1 | 2 | 3;

export interface ActCard {
  numeral: string;
  title: string;
  /** Transparent PNG of the title text, in public/. Falls back to plain text until it exists. */
  image: string;
}

export const ACTS: Record<1 | 2 | 3, ActCard> = {
  1: { numeral: 'Act I', title: 'Hotel Monad', image: 'acts/act-1.png' },
  2: { numeral: 'Act II', title: 'The City of Monad', image: 'acts/act-2.png' },
  3: { numeral: 'Act III', title: 'The Grand Finale', image: 'acts/act-3.png' },
};

/**
 * Words shown under each day's title card in Act 2, one per room round,
 * all attributed to an unknown person. Days past the list wrap around.
 */
export const DAY_QUOTES: string[] = [
  "It is a strange feeling. I know the script by heart, its every twist and turn, but lately I can't seem to recognise it. Maybe I have been doing this for too long.",
  "The harbour wind carries my cues better than any stagehand. The tide keeps better time than the orchestra, too.",
  "She once asked why I linger by the green stone. Well, someone must keep the old tooth company. It has been waiting a long time for an audience, and lately it has been writing.",
  "The Moon is high and the stage is set. I will be waiting at the usual spot",
];

export function dayQuote(day: number): string {
  return DAY_QUOTES[(((day - 1) % DAY_QUOTES.length) + DAY_QUOTES.length) % DAY_QUOTES.length];
}

/** Lobby is before Act 1: guests are still checking in. */
export function actOf(g: Group): Act {
  switch (g.stage) {
    case 'lobby': return 0;
    case 'hotel': return 1;
    case 'finale': return 3;
    default: return 2;
  }
}

/** Places a route can lead to from the hotel. Museum / Library travels to the Museum. */
export type RouteKey = 'museum' | 'police' | 'casino' | 'promenade' | 'theatre';
export const ROUTE_KEYS: RouteKey[] = ['museum', 'police', 'casino', 'promenade', 'theatre'];

const ROOM_ROUTE: Record<RoomName, RouteKey> = {
  'Museum / Library': 'museum',
  'Police Station': 'police',
  Casino: 'casino',
  Promenade: 'promenade',
};

/** Where the group is standing, for travel: null while checking in. */
export function travelPlace(g: Group): 'hotel' | RouteKey | null {
  if (g.stage === 'lobby') return null;
  if (g.stage === 'room') return ROOM_ROUTE[roomName(g)];
  if (g.stage === 'finale') return 'theatre';
  return 'hotel';
}

/**
 * How far into the event a group is, as one number that only grows in normal play.
 * A phone plays a card or trail only when this moves forward, so overrides that jump
 * back (or a reset) play nothing.
 */
export function progressOf(g: Group): number {
  switch (g.stage) {
    case 'lobby': return 0;
    case 'hotel': return 100;
    case 'room': return 200 + g.round * 10;
    case 'finale': return 300;
    default: return 200 + g.round * 10 + 5; // night, vote, verdict: back at the hotel
  }
}

export type Point = [number, number];
export type Routes = Partial<Record<RouteKey, Point[]>>;

/** The full path of one trip, waypoint to waypoint. Null when a waypoint is missing. */
export function tripPath(
  from: 'hotel' | RouteKey,
  to: 'hotel' | RouteKey,
  routes: Routes,
  markers: MapMarker[],
): Point[] | null {
  const at = (p: PlaceKey): Point | null => {
    const m = markers.find((q) => q.place === p);
    return m ? [m.x, m.y] : null;
  };
  const leg = (dest: RouteKey): Point[] | null => {
    const a = at('hotel');
    const b = at(dest);
    return a && b ? [a, ...(routes[dest] ?? []), b] : null;
  };
  if (from === to) return null;
  if (from === 'hotel') return leg(to as RouteKey);
  if (to === 'hotel') return leg(from)?.reverse() ?? null;
  // Room to room, e.g. a phone that slept through the night: by way of the hotel.
  const back = leg(from)?.reverse();
  const out = leg(to);
  return back && out ? [...back, ...out.slice(1)] : null;
}

let cache: Routes | null = null;

/** Routes are read once per page load; they only change when EXCO redraws one. */
export function useMapRoutes() {
  const [routes, setRoutes] = useState<Routes>(cache ?? {});
  const [error, setError] = useState<string | null>(null);
  const [ready, setReady] = useState(!!cache);
  const load = useCallback(async () => {
    const { data, error } = await supabase.from('map_routes').select('place, points');
    setReady(true);
    if (error) return setError(error.message);
    setError(null);
    const next: Routes = Object.fromEntries((data ?? []).map((r) => [r.place, r.points as Point[]]));
    cache = next;
    setRoutes(next);
  }, []);
  useEffect(() => {
    if (!cache) load();
  }, [load]);
  return { routes, setRoutes, error, ready, reload: load };
}
