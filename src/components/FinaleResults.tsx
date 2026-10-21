import { useMapMarkers } from '../lib/places';
import type { GroupBundle } from '../lib/types';
import { Face } from './Face';

/** What the group's finale votes revealed so far: who they named, and where they sent Charon. */
export function FinaleResults({ bundle }: { bundle: GroupBundle }) {
  const { group: g, players, finale: f } = bundle;
  const { markers } = useMapMarkers();
  if (!f || g.finale_phase === 'start' || g.finale_phase === 'revenants') return null;

  const real = new Set(f.revenants ?? []);
  const picks = (f.revenant_picks ?? []).flatMap((id) => players.find((p) => p.id === id) ?? []);
  const caught = picks.filter((p) => real.has(p.id)).length;
  const name = (id: string | null) => markers.find((m) => m.id === id)?.name;
  const showCharon = g.finale_phase === 'charon_done';

  return (
    <>
      <section className="card">
        <h3>Your final answer</h3>
        <p className="muted">
          {picks.length ? `You caught ${caught} of ${real.size} revenant${real.size === 1 ? '' : 's'}.` : 'Nobody was named.'}
        </p>
        <ul className="list roster">
          {picks.map((p) => (
            <li key={p.id}>
              <Face group={g} player={p} className="thumb" />
              <span className="who">
                {p.name}
                <small>{real.has(p.id) ? 'A revenant' : 'Not a revenant'}</small>
              </span>
            </li>
          ))}
        </ul>
        <p className="hint">
          The revenants were {players.filter((p) => real.has(p.id)).map((p) => p.name).join(' and ')}.
        </p>
      </section>
      {showCharon && (
        <section className="card">
          <h3>Charon’s hiding place</h3>
          <p className="big-line">{f.charon_pick ? name(f.charon_pick) ?? '…' : 'No place was chosen'}</p>
          <p className="muted">
            {f.charon_pick && f.charon_pick === f.charon_answer
              ? 'Correct! Charon was there.'
              : `Wrong. Charon was at ${name(f.charon_answer) ?? 'another place'}.`}
          </p>
        </section>
      )}
    </>
  );
}
