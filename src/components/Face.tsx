import { photoUrl } from '../lib/supabase';
import type { Group, Player } from '../lib/types';

/**
 * A headshot cropped from the group photo around the player's face marker,
 * using CSS positioning only (no extra uploads; recalibration is instant).
 * The box is 4:5; the face sits slightly above centre.
 */
export function Face({ group, player, className = '' }: { group: Group; player: Player; className?: string }) {
  const src = photoUrl(group.photo_path);
  if (!src || player.marker_x == null || player.marker_y == null || !group.photo_aspect) {
    return <div className={`face face--empty ${className}`} aria-hidden>{initials(player.name)}</div>;
  }
  const k = 1 / (1.9 * group.marker_size); // photo width in container widths
  const style = {
    width: `${k * 100}%`,
    left: `${50 - player.marker_x * k * 100}%`,
    top: `${45 - (player.marker_y * k * group.photo_aspect * 100) / 1.25}%`,
  };
  return (
    <div className={`face ${className}`}>
      <img src={src} alt={player.name} style={style} draggable={false} />
    </div>
  );
}

export function initials(name: string) {
  return name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0]!.toUpperCase())
    .join('');
}
