import type { Group, Player } from '../lib/types';
import { PhotoStage, type StageMarker } from './PhotoStage';

export const toMarker = (p: Player): StageMarker => ({ id: p.id, name: p.name, x: p.marker_x ?? 0, y: p.marker_y ?? 0 });

/**
 * Deaths stay hidden until the Group Leader has revealed them (the night) or
 * moved past the reveal they belong to (the verdict), so no screen spoils
 * anything ahead of time.
 */
export function shownAlive(g: Group, p: Player, nightRevealed = false) {
  if (p.alive || p.died_round !== g.round) return p.alive;
  if (g.stage === 'night') return !nightRevealed && (p.died_cause === 'night' || p.died_cause === 'chorus');
  if (g.stage === 'verdict') return p.died_cause === 'vote' || p.died_cause === 'chorus';
  return false;
}

/** The group photo with every revealed death crossed out. Renders nothing until the photo is uploaded. */
export function DeathPhoto({ group: g, players, nightRevealed }: { group: Group; players: Player[]; nightRevealed?: boolean }) {
  const dead = players.filter((p) => p.marker_x != null && !shownAlive(g, p, nightRevealed));
  return <PhotoStage group={g} crossed={dead.map(toMarker)} />;
}
