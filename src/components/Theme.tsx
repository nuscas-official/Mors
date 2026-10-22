import { useEffect, type CSSProperties } from 'react';
import type { GroupBundle } from '../lib/types';
import { shownAlive } from './DeathPhoto';
import { isRevealed } from './NightReveal';
import { currentVerdict } from './VerdictReveal';

/**
 * The app is autumn purple and orange until a group's first death is revealed,
 * then black and red for the rest of the night. Deaths the Group Leader hasn't
 * revealed yet don't count, so the colours never spoil a reveal.
 */
export function GroupTheme({ bundle }: { bundle: GroupBundle }) {
  const { group: g, players } = bundle;
  const revealed = g.stage === 'night'
    ? isRevealed(bundle.nights.find((n) => n.round === g.round))
    : g.stage === 'verdict' && currentVerdict(bundle).revealed;
  const mors = players.some((p) => !shownAlive(g, p, revealed));
  useEffect(() => {
    const root = document.documentElement;
    if (mors) root.dataset.theme = 'mors';
    else delete root.dataset.theme;
    document.querySelector('meta[name=theme-color]')?.setAttribute('content', mors ? '#0d0909' : '#170e22');
  }, [mors]);
  // Leaving the group's screens goes back to autumn.
  useEffect(() => () => {
    delete document.documentElement.dataset.theme;
    document.querySelector('meta[name=theme-color]')?.setAttribute('content', '#170e22');
  }, []);
  return null;
}

const LEAF_COLOURS = ['#e8620f', '#ff8a3a', '#c2410c', '#d9302b', '#f59e0b'];
// Fixed scatter, so the leaves don't jump around between renders.
const LEAVES = Array.from({ length: 16 }, (_, i) => ({
  '--x': `${(i * 37 + 11) % 100}%`,
  '--s': `${14 + ((i * 7) % 4) * 5}px`,
  '--c': LEAF_COLOURS[i % LEAF_COLOURS.length],
  '--t': `${14 + ((i * 5) % 9)}s`,
  '--d': `${-((i * 13) % 20)}s`,
  '--r': `${(i % 2 ? 1 : -1) * (240 + i * 30)}deg`,
}) as CSSProperties);

/** Maple leaves drifting down behind the page. Hidden once the theme turns to Mors. */
export function Leaves() {
  return (
    <div className="leaves" aria-hidden>
      {LEAVES.map((style, i) => (
        <span key={i} className="leaf" style={style}>
          <svg viewBox="0 0 24 24" fill="currentColor">
            <path d="M12 1.5l1.7 3.9 2.7-1.1-.6 4.1 3.6-1.3-1.5 3.4 3.6 1.1-4.3 2.8.9 2.3-4.5-.9-1.1 3.4V23h-1v-3.8l-1.1-3.4-4.5.9.9-2.3-4.3-2.8 3.6-1.1-1.5-3.4 3.6 1.3-.6-4.1 2.7 1.1z" />
          </svg>
        </span>
      ))}
    </div>
  );
}
