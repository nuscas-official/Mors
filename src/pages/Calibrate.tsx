import { useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import type { GroupPageProps } from '../App';
import { api } from '../lib/api';
import { useAction } from '../lib/hooks';
import { groupTitle } from '../lib/scoring';
import { PhotoStage } from '../components/PhotoStage';
import { Back, ErrorLine } from '../components/ui';

type Draft = Record<string, { x: number; y: number }>;

export function Calibrate({ bundle, reload }: GroupPageProps) {
  const { group: g, players } = bundle;
  const nav = useNavigate();
  const { busy, error, run } = useAction();

  const [draft, setDraft] = useState<Draft>(() =>
    Object.fromEntries(
      players.filter((p) => p.marker_x != null).map((p) => [p.id, { x: p.marker_x!, y: p.marker_y! }]),
    ),
  );
  const [size, setSize] = useState(g.marker_size);
  const [selected, setSelected] = useState<string | null>(
    () => players.find((p) => p.marker_x == null)?.id ?? players[0]?.id ?? null,
  );

  const markers = useMemo(
    () => players.filter((p) => draft[p.id]).map((p) => ({ id: p.id, name: p.name, ...draft[p.id]! })),
    [players, draft],
  );
  const remaining = players.filter((p) => !draft[p.id]).length;

  if (!g.photo_path) {
    return (
      <>
        <Back to={`/g/${g.id}`}>{groupTitle(g)}</Back>
        <p>Upload the group photo first.</p>
        <Link className="btn btn-primary" to={`/g/${g.id}/photo`}>Upload photo</Link>
      </>
    );
  }

  const place = (x: number, y: number) => {
    if (!selected) return;
    const next = { ...draft, [selected]: { x, y } };
    setDraft(next);
    // Move on to the next player without a marker, if any.
    setSelected(players.find((p) => !next[p.id])?.id ?? null);
  };

  const save = async () => {
    const ok = await run(async () => {
      await api.setMarkers(g.id, markers.map(({ id, x, y }) => ({ id, x, y })), size);
      return true;
    });
    if (ok) {
      await reload();
      nav(`/g/${g.id}`, { replace: true });
    }
  };

  const selName = players.find((p) => p.id === selected)?.name;

  return (
    <>
      <Back to={`/g/${g.id}`}>{groupTitle(g)}</Back>
      <h1>Face markers</h1>
      <p className="muted">
        {selName ? <>Tap <strong className="hl">{selName}</strong>’s face in the photo.</> : 'All faces marked. Tap a name to move their marker.'}
      </p>

      <PhotoStage group={g} markerSize={size} markers={markers} selectedId={selected} onPlace={place} />

      <div className="chips">
        {players.map((p) => (
          <button
            key={p.id}
            type="button"
            className={`${draft[p.id] ? 'done' : ''} ${p.id === selected ? 'sel' : ''}`}
            onClick={() => setSelected(p.id)}
          >
            {p.name}
          </button>
        ))}
      </div>

      <label className="form-row">
        Marker size <span className="opt">match it to a face</span>
        <input
          type="range"
          min={0.03}
          max={0.25}
          step={0.005}
          value={size}
          onChange={(e) => setSize(Number(e.target.value))}
        />
      </label>

      <ErrorLine error={error} />
      <button className="btn btn-primary btn-block" onClick={save} disabled={busy || remaining > 0}>
        {remaining > 0 ? `${remaining} face${remaining === 1 ? '' : 's'} left` : busy ? 'Saving…' : 'Save markers'}
      </button>
      <p className="hint">
        <Link to={`/g/${g.id}/photo`}>Replace the photo instead</Link>
      </p>
    </>
  );
}
