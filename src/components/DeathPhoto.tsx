import type { Group, Player } from '../lib/types';
import { PhotoStage, type StageMarker } from './PhotoStage';

export const toMarker = (p: Player): StageMarker => ({ id: p.id, name: p.name, x: p.marker_x ?? 0, y: p.marker_y ?? 0 });
/** Every placed face on the photo, so the crosses' mist can leave them uncovered. */
export const facesOf = (players: Player[]) => players.filter((p) => p.marker_x != null && p.marker_y != null).map(toMarker);

/**
 * Deaths stay hidden until the Group Leader has revealed the night or verdict
 * they belong to, so no screen spoils anything ahead of time. `revealed` is
 * whether the current stage's reveal has happened.
 */
export function shownAlive(g: Group, p: Player, revealed = false) {
  if (p.alive || p.died_round !== g.round) return p.alive;
  if (g.stage === 'night') return !revealed && p.died_cause === 'night';
  if (g.stage === 'verdict') return !revealed && p.died_cause === 'vote';
  return false;
}

/** The group photo with every revealed death crossed out. Renders nothing until the photo is uploaded. */
export function DeathPhoto({ group: g, players, revealed }: { group: Group; players: Player[]; revealed?: boolean }) {
  const dead = players.filter((p) => p.marker_x != null && !shownAlive(g, p, revealed));
  return <PhotoStage group={g} crossed={dead.map(toMarker)} faces={facesOf(players)} />;
}
