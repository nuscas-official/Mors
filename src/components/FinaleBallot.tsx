import { lazy, Suspense, useState } from 'react';
import { useAction } from '../lib/hooks';
import { useMapMarkers } from '../lib/places';
import type { GroupBundle } from '../lib/types';
import { VotePicker } from './VotePicker';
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
  // Revenant vote: the spotlight is aimed, then locked in, one suspect at a time.
  const [aim, setAim] = useState<string | null>(null);
  const [mapOpen, setMapOpen] = useState(false);
  const { markers } = useMapMarkers();
  const revenants = g.finale_phase === 'revenants';
  const need = g.finale_picks;

  const nameOf = (id: string | null) => players.find((p) => p.id === id)?.name;
  const lockIn = () => {
    if (!aim || picked.length >= need) return;
    setPicked((cur) => [...cur, aim]);
    setAim(null);
  };
  const undo = () => setPicked((cur) => cur.slice(0, -1));

  const seal = async () => {
    const names = revenants
      ? picked.map(nameOf).join(' and ')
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
          <VotePicker
            group={g}
            players={players}
            candidates={players}
            choice={picked.length < need ? aim : null}
            onChoose={(id) => picked.length < need && setAim(id)}
            locked={picked}
          />
          <div className="lockins" aria-live="polite">
            {Array.from({ length: need }, (_, i) => (
              <span key={i} className={`lockin${picked[i] ? '' : ' is-empty'}`}>
                <b>{i + 1}</b>{picked[i] ? nameOf(picked[i]) : i === picked.length ? 'Choose…' : '—'}
              </span>
            ))}
          </div>
          {picked.length < need && (
            <button className="btn btn-block" onClick={lockIn} disabled={!aim}>
              {aim ? `Lock in ${nameOf(aim)}` : `Aim the light at suspect ${picked.length + 1}`}
            </button>
          )}
          {picked.length > 0 && (
            <button className="btn btn-ghost btn-block mt" onClick={undo} disabled={busy}>
              Undo {nameOf(picked[picked.length - 1])}
            </button>
          )}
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
