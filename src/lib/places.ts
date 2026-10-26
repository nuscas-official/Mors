import { useCallback, useEffect, useState } from 'react';
import { supabase } from './supabase';
import type { Group, RoomName } from './types';
import { roomName } from './scoring';

/** Pixel size of the base map image (the art on its parchment, see scripts/parchment-map.py). Marker x/y are in these pixels, origin top-left. */
export const MAP_SIZE = { width: 4000, height: 2800 };
export const MAP_IMAGE = `${import.meta.env.BASE_URL}map/map-of-monad.webp`;
export const WAYPOINT_IMAGE = `${import.meta.env.BASE_URL}map/T_waypoint.webp`;

/** Locations the game sends groups to. "You are here" follows these, never a marker's name or position. */
export type PlaceKey = 'hotel' | 'theatre' | 'museum' | 'library' | 'police' | 'casino' | 'promenade';

export interface MapMarker {
  id: string;
  /** The game location this marker stands for; null for extra points of interest. */
  place: PlaceKey | null;
  name: string;
  blurb: string;
  /** Illustration for the sheet, e.g. "map/casino.webp"; null until the art is ready. */
  image: string | null;
  x: number;
  y: number;
}

/** Used until the map_markers table answers, or if it can't be reached. Mirrors the migration's seed rows. */
export const DEFAULT_MARKERS: MapMarker[] = [
  { place: 'hotel', name: 'The Baron (Hotel)', x: 1620, y: 1600 },
  { place: 'theatre', name: 'La Stella Opera House', x: 530, y: 630 },
  { place: 'museum', name: 'Level B1 - Archives ', x: 3110, y: 1280 },
  { place: 'library', name: 'Sanbria Library for Higher Learning', x: 3640, y: 1620 },
  { place: 'police', name: '3 Victor Street Police Station ', x: 2260, y: 2476 },
  { place: 'casino', name: 'Spirits By the Bay', x: 770, y: 2320 },
  { place: 'promenade', name: 'Bayfront Promenade', x: 2975, y: 2060 },
].map((m) => ({ ...m, id: m.place, place: m.place as PlaceKey, blurb: '', image: null }));

const KIND: Record<PlaceKey, string> = {
  hotel: 'Your stay for the trip.',
  theatre: 'The Grand Finale',
  museum: 'Landmark of Monad',
  library: 'Landmark of Monad',
  police: 'Landmark of Monad',
  casino: 'Landmark of Monad',
  promenade: 'Landmark of Monad',
};
export const markerKind = (m: MapMarker) => (m.place ? KIND[m.place] : 'Point of interest');

/** Image paths are stored relative to the site root, like the rest of public/. */
export const assetUrl = (path: string) => (/^(https?:)?\/\//.test(path) ? path : `${import.meta.env.BASE_URL}${path.replace(/^\//, '')}`);

/** Where each game room is on the map. Museum and Library are one room with two buildings, so both light up. */
const ROOM_PLACES: Record<RoomName, PlaceKey[]> = {
  'Museum / Library': ['museum', 'library'],
  'Police Station': ['police'],
  Casino: ['casino'],
  Promenade: ['promenade'],
};

/** The map's names for a group's room on a given day, e.g. both buildings of the Museum / Library. */
export function roomPlaceNames(g: Group, round: number, markers: MapMarker[]): string[] {
  return ROOM_PLACES[roomName(g, round)].map((key) => markers.find((m) => m.place === key)?.name.trim() ?? key);
}

/** Where a group physically is right now: its room during play, the Theatre for the finale, otherwise the hotel. */
export function placesForGroup(g: Group): PlaceKey[] {
  if (g.stage === 'finale') return ['theatre'];
  if (g.stage === 'room') return ROOM_PLACES[roomName(g)];
  return ['hotel'];
}

/** The name of where a group is right now, for showing without opening the map. */
export function locationName(g: Group): string {
  if (g.stage === 'finale') return 'Theatre';
  if (g.stage === 'room') return roomName(g);
  return 'Hotel Monad';
}

/** Read once per visit: markers rarely change, so the map holds no live connection for them. */
export function useMapMarkers() {
  const [markers, setMarkers] = useState<MapMarker[]>(DEFAULT_MARKERS);
  const [error, setError] = useState<string | null>(null);
  /** True once the table has answered (or failed to), so `markers` is as good as it gets. */
  const [ready, setReady] = useState(false);
  const load = useCallback(async () => {
    const { data, error } = await supabase.from('map_markers').select('id, place, name, blurb, image, x, y').order('created_at');
    setReady(true);
    if (error) return setError(error.message);
    setError(null);
    if (data?.length) setMarkers(data as MapMarker[]);
  }, []);
  useEffect(() => {
    load();
  }, [load]);
  return { markers, setMarkers, error, ready, reload: load };
}
