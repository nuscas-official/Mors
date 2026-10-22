import { useEffect, useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import type { GroupPageProps } from '../App';
import { api, fetchLog } from '../lib/api';
import { useAction, useRejoinCodes } from '../lib/hooks';
import { groupTitle, roomName } from '../lib/scoring';
import { ROUNDS, type LogEntry, type Player } from '../lib/types';
import { Back, ErrorLine } from '../components/ui';
import { FirstRoom } from './Dashboard';

/** Manual overrides for fixing mis-taps and data-entry mistakes live. */
export function Manage({ bundle, reload }: GroupPageProps) {
  const { group: g, players, scores } = bundle;
  const { busy, error, run } = useAction();
  const [log, setLog] = useState<LogEntry[]>([]);
  const { codes, error: codesError } = useRejoinCodes(g.id, players);

  useEffect(() => {
    fetchLog(g.id).then(setLog).catch(() => {});
  }, [g.id, g.updated_at]);

  const act = async (fn: () => Promise<unknown>) => {
    await run(fn);
    await reload();
  };

  const saveGroup = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    act(() => api.renameGroup(g.id, Number(f.get('number')), String(f.get('name') ?? '')));
  };

  const canEditRoster = g.stage === 'hotel' || g.stage === 'room';

  const addPlayer = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const form = e.currentTarget;
    const name = String(new FormData(form).get('name') ?? '').trim();
    if (!name) return;
    await act(() => api.addPlayer(g.id, name));
    form.reset();
  };

  const jump = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const v = String(new FormData(e.currentTarget).get('to'));
    const label = v === 'finale' ? 'the finale' : v === 'hotel' ? 'Act 1 at the hotel' : `room ${v}`;
    if (!confirm(`Jump this group to ${label}? Any night or vote in progress is abandoned.`)) return;
    act(() =>
      v === 'finale' ? api.setStage(g.id, g.round, 'finale')
      : v === 'hotel' ? api.setStage(g.id, 1, 'hotel')
      : api.setStage(g.id, Number(v), 'room'),
    );
  };

  return (
    <>
      <Back to={`/g/${g.id}`}>{groupTitle(g)}</Back>
      <h1>Overrides</h1>
      <p className="muted">For fixing mistakes during live play. Every change is logged.</p>
      <ErrorLine error={error ?? (codesError && `Rejoin codes: ${codesError}`)} />

      <section className="card">
        <h3>Group</h3>
        <form className="inline" onSubmit={saveGroup} key={g.updated_at}>
          <label>No.<input name="number" inputMode="numeric" defaultValue={g.number} /></label>
          <label>Name<input name="name" defaultValue={g.name} /></label>
          <button className="btn" disabled={busy}>Save</button>
        </form>
      </section>

      <section className="card">
        <h3>Curse marks</h3>
        <div className="counter">
          <button className="btn" onClick={() => act(() => api.adjustCurse(g.id, -1))} disabled={busy || g.curse_marks === 0}>−</button>
          <b>{g.curse_marks}</b>
          <button className="btn" onClick={() => act(() => api.adjustCurse(g.id, 1))} disabled={busy}>+</button>
        </div>
      </section>

      <section className="card">
        <h3>Players</h3>
        <ul className="list">
          {players.map((p) => (
            <PlayerRow key={`${p.id}-${p.name}-${p.alive}`} player={p} busy={busy} canRemove={canEditRoster} code={p.linked ? codes[p.id] : undefined}
              onRename={(name) => act(() => api.renamePlayer(g.id, p.id, name))}
              onUnlink={() => {
                if (confirm(`Unlink ${p.name}’s phone? They can then rejoin with code ${g.code} on another phone, or vote on yours.`)) {
                  act(() => api.unlinkPlayer(g.id, p.id));
                }
              }}
              onRemove={() => {
                if (confirm(`Remove ${p.name} from the group? This can’t be undone.`)) act(() => api.removePlayer(g.id, p.id));
              }}
              onToggle={() => {
                const to = p.alive ? 'a spirit' : 'living';
                if (confirm(`Mark ${p.name} as ${to}?`)) act(() => api.setPlayerAlive(g.id, p.id, !p.alive));
              }}
            />
          ))}
        </ul>
        {canEditRoster ? (
          <form className="inline mt" onSubmit={addPlayer}>
            <label>Add a player<input name="name" maxLength={40} autoComplete="off" /></label>
            <button className="btn" disabled={busy}>Add</button>
          </form>
        ) : (
          <p className="hint">Players can be added or removed between rooms, not during a night, vote or verdict.</p>
        )}
        <p className="hint"><Link to={`/g/${g.id}/calibrate`}>Fix face markers</Link> · <Link to={`/g/${g.id}/photo`}>Replace photo</Link></p>
      </section>

      <section className="card">
        <h3>Room points</h3>
        <table>
          <thead><tr><th>Room</th><th>Raw points</th><th>Marks at entry</th><th /></tr></thead>
          <tbody>
            {Array.from({ length: ROUNDS }, (_, i) => i + 1).map((round) => {
              const s = scores.find((x) => x.round === round);
              return (
                <ScoreRow key={`${round}-${s?.raw_points}-${s?.marks_at_entry}`} round={round}
                  raw={s?.raw_points} marks={s?.marks_at_entry ?? g.curse_marks} busy={busy}
                  onSave={(raw, marks) => act(() => api.logRoomPoints(g.id, round, raw, marks))} />
              );
            })}
          </tbody>
        </table>
      </section>

      <section className="card">
        <h3>Room order</h3>
        <FirstRoom bundle={bundle} reload={reload} />
      </section>

      <section className="card">
        <h3>Stage</h3>
        <p className="muted">Currently: {g.stage === 'finale' ? 'finale' : g.stage === 'hotel' ? 'Act 1, at the hotel' : `round ${g.round}, ${g.stage}`}</p>
        <form className="inline" onSubmit={jump}>
          <label>
            Jump to
            <select name="to" defaultValue={g.stage === 'hotel' ? 'hotel' : String(g.round)}>
              <option value="hotel">Act 1 · Hotel Monad</option>
              {Array.from({ length: ROUNDS }, (_, i) => <option key={i} value={i + 1}>Room {i + 1} · {roomName(g, i + 1)}</option>)}
              <option value="finale">Finale</option>
            </select>
          </label>
          <button className="btn" disabled={busy}>Jump</button>
        </form>
      </section>

      <section className="card">
        <h3>Log</h3>
        <ul className="list log">
          {log.map((l) => (
            <li key={l.id}>{new Date(l.at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })} · {l.message}</li>
          ))}
        </ul>
      </section>
    </>
  );
}

function PlayerRow({ player: p, busy, onRename, onUnlink, onRemove, onToggle, canRemove, code }: {
  player: Player; busy: boolean; onRename: (n: string) => void; onUnlink: () => void; onRemove: () => void; onToggle: () => void; canRemove: boolean; code?: string;
}) {
  const [name, setName] = useState(p.name);
  return (
    <li className="player-row">
      <input value={name} onChange={(e) => setName(e.target.value)} onBlur={() => name.trim() && name !== p.name && onRename(name)} />
      {code && <span className="chip" title="Rejoin code">{code}</span>}
      {p.linked && <button className="btn btn-sm btn-ghost" onClick={onUnlink} disabled={busy}>Unlink phone</button>}
      <button className={`btn btn-sm ${p.alive ? 'btn-ghost' : 'btn-danger'}`} onClick={onToggle} disabled={busy}>
        {p.alive ? 'Living' : 'Spirit'}
      </button>
      {canRemove && <button className="btn btn-sm btn-ghost" onClick={onRemove} disabled={busy}>Remove</button>}
    </li>
  );
}

function ScoreRow({ round, raw, marks, busy, onSave }: {
  round: number; raw?: number; marks: number; busy: boolean; onSave: (raw: number, marks: number) => void;
}) {
  const [r, setR] = useState(raw == null ? '' : String(raw));
  const [m, setM] = useState(String(marks));
  const valid = r.trim() !== '' && Number.isInteger(Number(r)) && Number.isInteger(Number(m)) && Number(m) >= 0;
  return (
    <tr>
      <td>{round}</td>
      <td><input inputMode="numeric" value={r} onChange={(e) => setR(e.target.value)} /></td>
      <td><input inputMode="numeric" value={m} onChange={(e) => setM(e.target.value)} /></td>
      <td><button className="btn btn-sm" disabled={busy || !valid} onClick={() => onSave(Number(r), Number(m))}>Save</button></td>
    </tr>
  );
}
