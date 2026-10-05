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
}

export function PhotoStage({ group, markerSize, markers = [], selectedId, onPlace, crossed = [], animate = [] }: Props) {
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
      {crossed.map((m) => <Cross key={m.id} m={m} />)}
      {animate.map((m, i) => <Cross key={m.id} m={m} delay={0.6 + i * 1.3} />)}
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

export function Cross({ m, delay }: { m: { x: number; y: number }; delay?: number }) {
  const animated = delay != null;
  return (
    <div
      className={`xo${animated ? ' xo--anim' : ''}`}
      style={{ ...pos(m), ...(animated ? ({ '--d': `${delay}s` } as CSSProperties) : {}) }}
    >
      <CrossSvg />
    </div>
  );
}

/**
 * The black mist with a painted red X, drawn in three layers so it can be
 * animated: each stroke is wiped on by a mask line running along it while the
 * cross drops onto the face, and the mist fades in behind it as it lands. Coordinates are the source art's pixels (785 × 1080);
 * the art is placed so the crossing, not the image centre, sits on the face.
 * Without `mist` it is just the red X (as on a passport photo).
 */
export function CrossSvg({ mist = true }: { mist?: boolean }) {
  const id = `xo${useId().replace(/\W/g, '')}`;
  return (
    <svg className="xo-art" viewBox="0 0 785 1080" aria-hidden>
      <defs>
        <mask id={`${id}a`} maskUnits="userSpaceOnUse">
          <line x1="286" y1="213" x2="539" y2="587" pathLength={100} />
        </mask>
        <mask id={`${id}b`} maskUnits="userSpaceOnUse">
          <line x1="612" y1="167" x2="218" y2="593" pathLength={100} />
        </mask>
      </defs>
      {mist && <image className="xo-mist" href={mistUrl} width="785" height="1080" />}
      <g className="xo-cross">
        <image href={stroke1Url} width="785" height="1080" mask={`url(#${id}a)`} />
        <image href={stroke2Url} width="785" height="1080" mask={`url(#${id}b)`} />
      </g>
    </svg>
  );
}
