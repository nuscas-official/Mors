import type { CSSProperties, PointerEvent } from 'react';
import { photoUrl } from '../lib/supabase';
import type { Group } from '../lib/types';
import { initials } from './Face';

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
          <span>{initials(m.name)}</span>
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

export function CrossSvg() {
  return (
    <svg viewBox="0 0 100 100" aria-hidden>
      <line x1="12" y1="12" x2="88" y2="88" pathLength={100} />
      <line x1="88" y1="12" x2="12" y2="88" pathLength={100} />
    </svg>
  );
}
