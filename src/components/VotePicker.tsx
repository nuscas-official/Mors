import type { CSSProperties, MouseEvent } from 'react';
import { photoUrl } from '../lib/supabase';
import type { Group, Player } from '../lib/types';
import { Face } from './Face';
import { Cross } from './PhotoStage';

interface Props {
  group: Group;
  players: Player[];
  choice: string | null;
  onChoose: (id: string) => void;
}

/**
 * Picks a suspect on the group photo: the stage goes dark and a spotlight falls
 * on whoever is chosen. Tap a face (or body) to aim it, or step through the
 * living with the arrows. Falls back to a grid of faces when the photo or a
 * living player's marker is missing.
 */
export function VotePicker({ group: g, players, choice, onChoose }: Props) {
  const src = photoUrl(g.photo_path);
  const living = players.filter((p) => p.alive);
  if (!src || living.some((p) => p.marker_x == null || p.marker_y == null)) {
    return <FaceGrid group={g} candidates={living} choice={choice} onChoose={onChoose} />;
  }

  // Arrows step left to right across the photo.
  const order = [...living].sort((a, b) => a.marker_x! - b.marker_x!);
  const at = order.findIndex((p) => p.id === choice);
  const chosen = order[at];
  const step = (d: number) => {
    const i = at < 0 ? (d > 0 ? 0 : order.length - 1) : (at + d + order.length) % order.length;
    onChoose(order[i].id);
  };

  const ms = g.marker_size;
  const tap = (e: MouseEvent<HTMLDivElement>) => {
    const r = e.currentTarget.getBoundingClientRect();
    const px = e.clientX - r.left;
    const py = e.clientY - r.top;
    let best: Player | null = null;
    let bestD = Infinity;
    for (const p of order) {
      const dx = px - p.marker_x! * r.width;
      let dy = py - p.marker_y! * r.height;
      // A tap on someone's body, below their face, still counts as them.
      if (dy > 0) dy = Math.max(0, dy - ms * r.width * 2);
      const d = Math.hypot(dx, dy);
      if (d < bestD) { bestD = d; best = p; }
    }
    if (best) onChoose(best.id);
  };

  const dead = players.filter((p) => !p.alive && p.marker_x != null);
  const style = {
    '--ms': ms,
    ...(chosen ? { '--sx': `${chosen.marker_x! * 100}%`, '--sy': `${chosen.marker_y! * 100}%` } : {}),
  } as CSSProperties;

  return (
    <div className="vpick">
      <div className={`stage vstage${chosen ? ' lit' : ''}`} style={style} onClick={tap}>
        <img src={src} alt="Group photo" draggable={false} />
        <img className="vstage-lit" src={src} alt="" draggable={false} aria-hidden />
        {dead.map((p) => <Cross key={p.id} m={{ x: p.marker_x!, y: p.marker_y! }} />)}
        <div className="vbeam" aria-hidden />
      </div>
      <div className="vpick-bar">
        <button type="button" className="vpick-arrow" onClick={() => step(-1)} aria-label="Previous guest">‹</button>
        <p className="vpick-name" aria-live="polite">{chosen ? chosen.name : 'Tap a face'}</p>
        <button type="button" className="vpick-arrow" onClick={() => step(1)} aria-label="Next guest">›</button>
      </div>
    </div>
  );
}

function FaceGrid({ group: g, candidates, choice, onChoose }: {
  group: Group; candidates: Player[]; choice: string | null; onChoose: (id: string) => void;
}) {
  return (
    <div className="ballot">
      {candidates.map((p) => (
        <button key={p.id} className={choice === p.id ? 'sel' : ''} onClick={() => onChoose(p.id)}>
          <Face group={g} player={p} className="ballot-face" />
          {p.name}
        </button>
      ))}
    </div>
  );
}
