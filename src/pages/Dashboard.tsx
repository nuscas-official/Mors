import { useState, type FormEvent } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import type { GroupPageProps } from '../App';
import { api } from '../lib/api';
import { useAction } from '../lib/hooks';
import { adjustedPoints, formulaLabel, groupTitle, stageLabel, totalPoints } from '../lib/scoring';
import { ROUNDS, type GroupBundle, type Player } from '../lib/types';
import { Face } from '../components/Face';
import { Back, ErrorLine } from '../components/ui';

export function Dashboard({ bundle, reload }: GroupPageProps) {
  const { group: g, players, scores, settings } = bundle;
  const living = players.filter((p) => p.alive).length;

  return (
    <>
      <Back to="/">Groups</Back>
      <div className="row-between">
        <h1>{groupTitle(g)}</h1>
        <span className="chip chip--red">{stageLabel(g, players)}</span>
      </div>

      <div className="stats">
        <div className="stat"><b>{living}/{players.length}</b><span>Living</span></div>
        <div className="stat stat--curse"><b>{g.curse_marks}</b><span>Curse marks</span></div>
        <div className="stat"><b>{totalPoints(scores, settings)}</b><span>Points</span></div>
      </div>

      <NextStep bundle={bundle} reload={reload} />

      <section>
        <h2>Roster</h2>
        <ul className="list roster">
          {players.map((p) => (
            <li key={p.id} className={p.alive ? '' : 'spirit'}>
              <Face group={g} player={p} className="thumb" />
              <span className="who">
                {p.name}
                <small>{statusLine(p)}</small>
              </span>
            </li>
          ))}
        </ul>
      </section>

      <section className="btn-row">
        <Link className="btn" to="passports">Passports</Link>
        <Link className="btn" to="calibrate">Face markers</Link>
        <Link className="btn" to="manage">Overrides</Link>
      </section>
    </>
  );
}

function statusLine(p: Player) {
  if (p.alive) return 'Living';
  return `Spirit · since night ${p.died_round}`;
}

function NextStep({ bundle, reload }: GroupPageProps) {
  const { group: g, players } = bundle;
  const nav = useNavigate();
  const { busy, error, run } = useAction();

  if (!g.photo_path) {
    return (
      <div className="card card--action">
        <h3>Take the group photo</h3>
        <p className="muted">Everyone in frame, faces visible. You’ll mark each face once afterwards.</p>
        <Link className="btn btn-primary btn-block" to="photo">Upload group photo</Link>
      </div>
    );
  }
  const unplaced = players.filter((p) => p.marker_x == null).length;
  if (unplaced) {
    return (
      <div className="card card--action">
        <h3>Mark each face</h3>
        <p className="muted">{unplaced} player{unplaced === 1 ? '' : 's'} still need a face marker.</p>
        <Link className="btn btn-primary btn-block" to="calibrate">Place face markers</Link>
      </div>
    );
  }

  const resolveNight = async () => {
    if (!confirm(`Resolve Night ${g.round}? This can’t be undone without an EXCO reset.`)) return;
    const res = await run(() => api.resolveNight(g.id));
    if (res) {
      await reload();
      nav('night');
    }
  };

  switch (g.stage) {
    case 'room':
      return (
        <div className="card card--action">
          <h3>Room {g.round} of {ROUNDS}</h3>
          <div className="ic-callout">
            Tell the room IC: this group carries <b>{g.curse_marks}</b> curse mark{g.curse_marks === 1 ? '' : 's'}.
          </div>
          {g.chorus && (
            <p className="muted">
              This group is the chorus: every player is a spirit and attends as an observer. No answers, no votes.
            </p>
          )}
          <RoomPoints bundle={bundle} reload={reload} />
          <hr />
          <p className="muted">When the group is back in the Hotel Lobby:</p>
          <ErrorLine error={error} />
          <button className="btn btn-primary btn-block" onClick={resolveNight} disabled={busy}>
            Resolve Night {g.round}
          </button>
        </div>
      );
    case 'night':
      return <Continue title={`Night ${g.round} reveal`} to="night" label="Continue the reveal" />;
    case 'vote':
      return <Continue title={`Vote ${g.round} in progress`} to="vote" label="Continue the vote" />;
    case 'verdict':
      return <Continue title={`Verdict ${g.round}`} to="verdict" label="Show the verdict" />;
    case 'finale':
      return <Continue title="All four nights are done" to="finale" label="Finale handoff" />;
  }
}

function Continue({ title, to, label }: { title: string; to: string; label: string }) {
  return (
    <div className="card card--action">
      <h3>{title}</h3>
      <Link className="btn btn-primary btn-block" to={to}>{label}</Link>
    </div>
  );
}

function RoomPoints({ bundle, reload }: { bundle: GroupBundle; reload: () => Promise<void> }) {
  const { group: g, scores, settings } = bundle;
  const existing = scores.find((s) => s.round === g.round);
  const [value, setValue] = useState(existing ? String(existing.raw_points) : '');
  const { busy, error, run, setError } = useAction();
  const raw = Number(value);
  const marks = existing?.marks_at_entry ?? g.curse_marks;

  const save = async (e: FormEvent) => {
    e.preventDefault();
    if (value.trim() === '' || !Number.isInteger(raw) || raw < 0) return setError('Enter a whole number of points.');
    await run(() => api.logRoomPoints(g.id, g.round, raw));
    await reload();
  };

  return (
    <form onSubmit={save}>
      <div className="inline">
        <label>
          Room {g.round} points <span className="opt">before curse</span>
          <input inputMode="numeric" value={value} onChange={(e) => setValue(e.target.value)} />
        </label>
        <button className="btn" disabled={busy}>{existing ? 'Update' : 'Save'}</button>
      </div>
      {value.trim() !== '' && Number.isFinite(raw) && (
        <p className="hint">
          Counts as {adjustedPoints(raw, marks, settings)} after {marks} mark{marks === 1 ? '' : 's'} ({formulaLabel(settings)}).
          {existing && ` Saved: ${existing.raw_points}.`}
        </p>
      )}
      <ErrorLine error={error} />
    </form>
  );
}
