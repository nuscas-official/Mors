import { useId, type CSSProperties, type PointerEvent } from 'react';
import mistUrl from '../assets/elim-mist.webp';
import stroke1Url from '../assets/elim-cross-1.webp';
import stroke2Url from '../assets/elim-cross-2.webp';
import { photoUrl } from '../lib/supabase';
import type { Group } from '../lib/types';

export interface StageMarker {
  id: string;
  name: string;
  x: number;
  y: number;
}

interface Props {
  group: Group;
  markerSize?: number;
  /** Calibration markers (outlined circles with name tags). */
  markers?: StageMarker[];
  selectedId?: string | null;
  onPlace?: (x: number, y: number) => void;
  /** Faces already crossed out, drawn statically. */
  crossed?: StageMarker[];
  /** Faces to cross out now, animated one after another. */
  animate?: StageMarker[];
  /** Everyone's face on the photo; a cross's mist leaves these uncovered. */
  faces?: Face[];
}

export function PhotoStage({ group, markerSize, markers = [], selectedId, onPlace, crossed = [], animate = [], faces }: Props) {
  const src = photoUrl(group.photo_path);
  if (!src) return null;
  const ms = markerSize ?? group.marker_size;

  const handle = (e: PointerEvent<HTMLDivElement>) => {
    if (!onPlace) return;
    const r = e.currentTarget.getBoundingClientRect();
    onPlace((e.clientX - r.left) / r.width, (e.clientY - r.top) / r.height);
  };

  return (
    <div
      className={`stage${onPlace ? ' placing' : ''}`}
      style={{ '--ms': ms } as CSSProperties}
      onPointerUp={handle}
    >
      <img src={src} alt="Group photo" draggable={false} />
      {crossed.map((m) => <Cross key={m.id} m={m} spare={spare(group, faces, ms)} />)}
      {animate.map((m, i) => <Cross key={m.id} m={m} delay={0.6 + i * 1.3} spare={spare(group, faces, ms)} />)}
      {markers.map((m) => (
        <div key={m.id} className={`mk${m.id === selectedId ? ' sel' : ''}`} style={pos(m)}>
          <span>{m.name}</span>
        </div>
      ))}
    </div>
  );
}

function pos(m: { x: number; y: number }): CSSProperties {
  return { left: `${m.x * 100}%`, top: `${m.y * 100}%` };
}

type Face = { x: number; y: number };
/** Faces a cross's mist should leave uncovered, with what it needs to place them. */
interface Spare { faces: Face[]; ms: number; aspect: number }

/** `faces` is optional for callers, and without the photo's aspect there's no way to place them. */
export function spare(group: Group, faces: Face[] | undefined, ms = group.marker_size): Spare | undefined {
  return faces && group.photo_aspect ? { faces, ms, aspect: group.photo_aspect } : undefined;
}

export function Cross({ m, delay, spare }: { m: Face; delay?: number; spare?: Spare }) {
  const animated = delay != null;
  return (
    <div
      className={`xo${animated ? ' xo--anim' : ''}`}
      style={{ ...pos(m), ...(animated ? ({ '--d': `${delay}s` } as CSSProperties) : {}) }}
    >
      <CrossSvg holes={spare && holes(m, spare)} />
    </div>
  );
}

// Where the crossing sits in the art, and how big the art is: .xo-art is 200% of the
// .xo box (one marker wide), so 785 art units span two marker widths.
const CX = 362;
const CY = 392;
/** Other faces in the art's own coordinates, keeping only those the mist could reach. */
function holes(m: Face, { faces, ms, aspect }: Spare): Face[] {
  const k = 785 / (2 * ms);
  return faces
    .filter((f) => f.x !== m.x || f.y !== m.y)
    .map((f) => ({ x: CX + (f.x - m.x) * k, y: CY + (f.y - m.y) * aspect * k }))
    .filter((h) => h.x > -HOLE && h.x < 785 + HOLE && h.y > -HOLE && h.y < 1080 + HOLE);
}
// A face is about 1/2.3 of a marker across (see preparePhoto), so ~170 units in radius;
// the hole is solid over the face and feathers out past it.
const HOLE = 240;

/**
 * The black mist with a painted red X, drawn in three layers so it can be
 * animated: each stroke is wiped on by a mask line running along it while the
 * cross drops onto the face, and the mist fades in behind it as it lands. Coordinates are the source art's pixels (785 × 1080);
 * the art is placed so the crossing, not the image centre, sits on the face.
 * Without `mist` it is just the red X (as on a passport photo). `holes` (in art units)
 * are other guests' faces, which the mist fades away from so it never hides them.
 */
export function CrossSvg({ mist = true, holes }: { mist?: boolean; holes?: Face[] }) {
  const id = `xo${useId().replace(/\W/g, '')}`;
  const holed = !!holes?.length;
  return (
    <svg className="xo-art" viewBox="0 0 785 1080" aria-hidden>
      <defs>
        <mask id={`${id}a`} maskUnits="userSpaceOnUse">
          <line x1="286" y1="213" x2="539" y2="587" pathLength={100} />
        </mask>
        <mask id={`${id}b`} maskUnits="userSpaceOnUse">
          <line x1="612" y1="167" x2="218" y2="593" pathLength={100} />
        </mask>
        {holed && (
          <>
            <radialGradient id={`${id}g`}>
              <stop offset=".7" stopColor="#000" />
              <stop offset="1" stopColor="#000" stopOpacity={0} />
            </radialGradient>
            <mask id={`${id}h`} maskUnits="userSpaceOnUse" x="0" y="0" width="785" height="1080">
              <rect width="785" height="1080" fill="#fff" />
              {holes.map((h, i) => <circle key={i} cx={h.x} cy={h.y} r={HOLE} fill={`url(#${id}g)`} />)}
            </mask>
          </>
        )}
      </defs>
      {mist && <image className="xo-mist" href={mistUrl} width="785" height="1080" mask={holed ? `url(#${id}h)` : undefined} />}
      <g className="xo-cross">
        <image href={stroke1Url} width="785" height="1080" mask={`url(#${id}a)`} />
        <image href={stroke2Url} width="785" height="1080" mask={`url(#${id}b)`} />
      </g>
    </svg>
  );
}
