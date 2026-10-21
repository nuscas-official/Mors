import { lazy, Suspense, useState } from 'react';
import { useAction } from '../lib/hooks';
import { useMapMarkers } from '../lib/places';
import type { GroupBundle } from '../lib/types';
import { Face } from './Face';
import { ErrorLine } from './ui';

// Leaflet only loads once a player opens the map.
const CharonMap = lazy(() => import('./CharonMap').then((m) => ({ default: m.CharonMap })));

/** How many ballots are sealed in the finale vote that is open. */
export function finaleTurnout(bundle: GroupBundle) {
  const { group: g, players } = bundle;
  return { sealed: players.filter((p) => p.finale_voted === g.finale_phase).length, total: players.length };
}

/**
 * One player's secret finale ballot: the revenants (name as many as the group has,
 * everyone is a candidate) or Charon's location (picked on the city map).
 * `onSeal` casts it; the caller's realtime update swaps this screen out.
 */
export function FinaleBallot({ bundle, onSeal }: { bundle: GroupBundle; onSeal: (targets: string[]) => Promise<unknown> }) {
  const { group: g, players } = bundle;
  const { busy, error, run } = useAction();
  const [picked, setPicked] = useState<string[]>([]);
  const [mapOpen, setMapOpen] = useState(false);
  const { markers } = useMapMarkers();
  const revenants = g.finale_phase === 'revenants';
  const need = g.finale_picks;

  const toggle = (id: string) =>
    setPicked((cur) => (cur.includes(id) ? cur.filter((x) => x !== id) : cur.length >= need ? [...cur.slice(1), id] : [...cur, id]));

  const seal = async () => {
    const names = revenants
      ? picked.map((id) => players.find((p) => p.id === id)?.name).join(' and ')
      : markers.find((m) => m.id === picked[0])?.name;
    if (!confirm(`Seal your vote for ${names}? You can’t change it.`)) return;
    await run(() => onSeal(picked));
  };

  return (
    <>
      <p className="text-crimson">
        {revenants
          ? `Who ${need === 1 ? 'is the revenant' : `are the ${need} revenants`} hiding in your group? Everyone can be named, and the dead too.`
          : 'Where is Charon really hiding?'}
      </p>
      <p className="muted" style={{ fontSize: '0.8rem' }}>Your vote is secret. Keep your screen to yourself.</p>

      {revenants ? (
        <>
          <div className="ballot">
            {players.map((p) => (
              <button key={p.id} className={picked.includes(p.id) ? 'sel' : ''} onClick={() => toggle(p.id)}>
                <Face group={g} player={p} className="ballot-face" />
                {p.name}
              </button>
            ))}
          </div>
          <p className="muted">{picked.length} of {need} chosen</p>
        </>
      ) : (
        <div className="charon-pick">
          <p className="big-line">{markers.find((m) => m.id === picked[0])?.name ?? 'No place chosen'}</p>
          <button className="btn btn-block" onClick={() => setMapOpen(true)}>
            {picked.length ? 'Change on the map' : 'Open the map'}
          </button>
          {mapOpen && (
            <Suspense fallback={null}>
              <CharonMap choice={picked[0] ?? null} onChoose={(id) => setPicked([id])} onClose={() => setMapOpen(false)} />
            </Suspense>
          )}
        </div>
      )}

      <ErrorLine error={error} />
      <button className="btn btn-primary btn-block" onClick={seal} disabled={picked.length !== need || busy}>
        Seal my vote
      </button>
    </>
  );
}
