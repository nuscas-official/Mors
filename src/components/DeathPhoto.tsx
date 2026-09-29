import type { Group, Player } from '../lib/types';
import { PhotoStage, type StageMarker } from './PhotoStage';

export const toMarker = (p: Player): StageMarker => ({ id: p.id, name: p.name, x: p.marker_x ?? 0, y: p.marker_y ?? 0 });

/**
 * Deaths stay hidden until the Group Leader has moved past the reveal they
 * belong to, so no screen spoils the night or the verdict ahead of time.
 */
export function shownAlive(g: Group, p: Player) {
  if (p.alive || p.died_round !== g.round) return p.alive;
  if (g.stage === 'night') return p.died_cause === 'night' || p.died_cause === 'chorus';
  if (g.stage === 'verdict') return p.died_cause === 'vote' || p.died_cause === 'chorus';
  return false;
}

/** The group photo with every revealed death crossed out. Renders nothing until the photo is uploaded. */
export function DeathPhoto({ group: g, players }: { group: Group; players: Player[] }) {
  const dead = players.filter((p) => p.marker_x != null && !shownAlive(g, p));
  return <PhotoStage group={g} crossed={dead.map(toMarker)} />;
}
