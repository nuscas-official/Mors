import type { Group } from './types';
import { roomName } from './scoring';

/** Pixel size of the base map image. Hotspot x/y below are in these pixels, origin top-left. */
export const MAP_SIZE = { width: 1700, height: 1000 };
export const MAP_IMAGE = `${import.meta.env.BASE_URL}map/monad-placeholder.svg`;

export type PlaceId = 'hotel' | 'museum-library' | 'police' | 'casino' | 'promenade' | 'theatre';

export interface Place {
  id: PlaceId;
  name: string;
  /** Short line under the name in the collapsed sheet. */
  kind: string;
  x: number;
  y: number;
  /** Illustration for the sheet; null until the art is ready. */
  image: string | null;
  blurb: string;
}

const LOREM =
  'Lorem ipsum dolor sit amet, consectetur adipiscing elit. Sed do eiusmod tempor incididunt ut labore et dolore magna aliqua. Ut enim ad minim veniam, quis nostrud exercitation ullamco laboris nisi ut aliquip ex ea commodo consequat.';

export const PLACES: Place[] = [
  { id: 'hotel', name: 'Hotel Monad', kind: 'Where every night ends', x: 143, y: 437, image: null, blurb: LOREM },
  { id: 'theatre', name: 'Theatre', kind: 'On the hill', x: 225, y: 195, image: null, blurb: LOREM },
  { id: 'casino', name: 'Casino', kind: 'Room', x: 300, y: 860, image: null, blurb: LOREM },
  { id: 'police', name: 'Police Station', kind: 'Room', x: 651, y: 782, image: null, blurb: LOREM },
  { id: 'promenade', name: 'Promenade', kind: 'Room', x: 900, y: 400, image: null, blurb: LOREM },
  { id: 'museum-library', name: 'Museum & Library', kind: 'Room', x: 1293, y: 688, image: null, blurb: LOREM },
];

/** Room names the game has used, mapped to a place on the map. */
const ROOM_PLACE: Record<string, PlaceId> = {
  Library: 'museum-library',
  Museum: 'museum-library',
  'Museum / Library': 'museum-library',
  'Police Station': 'police',
  Casino: 'casino',
  Promenade: 'promenade',
};

/** Where a group physically is right now: its room during play, the Theatre for the finale, otherwise the hotel. */
export function placeForGroup(g: Group): PlaceId | null {
  if (g.stage === 'finale') return 'theatre';
  if (g.stage === 'room') return ROOM_PLACE[roomName(g)] ?? null;
  return 'hotel';
}
