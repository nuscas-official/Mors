import type { CSSProperties, MouseEvent } from 'react';
import { photoUrl } from '../lib/supabase';
import type { Group, Player } from '../lib/types';
import { Face } from './Face';
import { facesOf } from './DeathPhoto';
import { Cross, spare } from './PhotoStage';

interface Props {
  group: Group;
  players: Player[];
  choice: string | null;
  onChoose: (id: string) => void;
  /** Who can be picked; the living by default. */
  candidates?: Player[];
  /** Already locked in, in order: each keeps its own light and a numbered badge, and can't be picked again. */
  locked?: string[];
}

/**
 * Picks a suspect on the group photo: the stage goes dark and a spotlight falls
 * on whoever is chosen. Tap a face (or body) to aim it, or step through the
 * living with the arrows. Falls back to a grid of faces when the photo or a
 * living player's marker is missing.
 */
export function VotePicker({ group: g, players, choice, onChoose, candidates, locked = [] }: Props) {
  const src = photoUrl(g.photo_path);
  const pool = candidates ?? players.filter((p) => p.alive);
  if (!src || pool.some((p) => p.marker_x == null || p.marker_y == null)) {
    return <FaceGrid group={g} candidates={pool} choice={choice} onChoose={onChoose} locked={locked} />;
  }

  // Arrows step left to right across the photo, past anyone already locked in.
  const order = pool.filter((p) => !locked.includes(p.id)).sort((a, b) => a.marker_x! - b.marker_x!);
  const pinned = locked.flatMap((id) => pool.find((p) => p.id === id) ?? []);
  const at = order.findIndex((p) => p.id === choice);
  const chosen = order[at];
  const step = (d: number) => {
    if (!order.length) return;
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
    // Locked-in guests count when finding the nearest face, so a tap on one doesn't aim at a neighbour.
    for (const p of [...order, ...pinned]) {
      const dx = px - p.marker_x! * r.width;
      let dy = py - p.marker_y! * r.height;
      // A tap on someone's body, below their face, still counts as them.
      if (dy > 0) dy = Math.max(0, dy - ms * r.width * 2);
      const d = Math.hypot(dx, dy);
      if (d < bestD) { bestD = d; best = p; }
    }
    if (best && !locked.includes(best.id)) onChoose(best.id);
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
        <span className="vstage-lit" aria-hidden><img src={src} alt="" draggable={false} /></span>
        {pinned.map((p) => {
          const at = { '--sx': `${p.marker_x! * 100}%`, '--sy': `${p.marker_y! * 100}%` } as CSSProperties;
          return (
            <span key={p.id} className="vstage-pin" aria-hidden>
              <span className="vstage-lit vstage-lit--pinned" style={at}><img src={src} alt="" draggable={false} /></span>
              <span className="vbeam vbeam--pinned" style={at} />
            </span>
          );
        })}
        {dead.map((p) => <Cross key={p.id} m={{ x: p.marker_x!, y: p.marker_y! }} spare={spare(g, facesOf(players))} />)}
        {pinned.map((p, i) => (
          <span key={p.id} className="vstage-badge" style={{ left: `${p.marker_x! * 100}%`, top: `${p.marker_y! * 100}%` }}>{i + 1}</span>
        ))}
        <div className="vbeam" aria-hidden />
        <span className="vmark" aria-hidden>
          <svg viewBox="0 0 24 16"><path d="M3 3l9 9 9-9" /></svg>
        </span>
      </div>
      <div className="vpick-bar">
        <button type="button" className="vpick-arrow" onClick={() => step(-1)} aria-label="Previous guest">‹</button>
        <p className="vpick-name" aria-live="polite">{chosen ? chosen.name : 'Tap a face'}</p>
        <button type="button" className="vpick-arrow" onClick={() => step(1)} aria-label="Next guest">›</button>
      </div>
    </div>
  );
}

function FaceGrid({ group: g, candidates, choice, onChoose, locked }: {
  group: Group; candidates: Player[]; choice: string | null; onChoose: (id: string) => void; locked: string[];
}) {
  return (
    <div className="ballot">
      {candidates.map((p) => {
        const n = locked.indexOf(p.id);
        return (
          <button key={p.id} className={n >= 0 ? 'sel locked' : choice === p.id ? 'sel' : ''} disabled={n >= 0} onClick={() => onChoose(p.id)}>
            <Face group={g} player={p} className="ballot-face" />
            {p.name}
            {n >= 0 && <span className="ballot-badge">{n + 1}</span>}
          </button>
        );
      })}
    </div>
  );
}
