import { useEffect, useState, type FormEvent } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import type { GroupPageProps } from '../App';
import { api } from '../lib/api';
import { useAction, useRejoinCodes } from '../lib/hooks';
import { adjustedPoints, formulaLabel, groupTitle, phaseLabel, roomName, totalPoints } from '../lib/scoring';
import { ROOMS, ROUNDS, type Group, type GroupBundle, type Player } from '../lib/types';
import { ACTS } from '../lib/journey';
import { isRevealed } from '../components/NightReveal';
import { currentVerdict } from '../components/VerdictReveal';
import { DeathPhoto } from '../components/DeathPhoto';
import { Face } from '../components/Face';
import { Back, ErrorLine } from '../components/ui';
import { NotesLink } from '../components/InvestigationNotes';
import { WhereNow } from '../components/WhereNow';

export function Dashboard({ bundle, reload }: GroupPageProps) {
  const { group: g, players, scores, settings, finale } = bundle;
  const living = players.filter((p) => p.alive).length;
  const { codes } = useRejoinCodes(g.id, players);

  return (
    <>
      <Back to="/">Home</Back>
      <h1>{groupTitle(g)}</h1>
      <div className="room-now">
        <p className="room-now__room">{whereLine(g)}</p>
        <p className="room-now__phase">{phaseLabel(g, players)}</p>
      </div>

      <div className="stats">
        <div className="stat"><b>{living}/{players.length}</b><span>Living</span></div>
        <div className="stat stat--curse"><b>{g.curse_marks}</b><span>Curse marks</span></div>
        <div className="stat"><b>{totalPoints(scores, settings, finale)}</b><span>Points</span></div>
      </div>

      {g.stage !== 'lobby' && <DeathPhoto group={g} players={players} revealed={stageRevealed(bundle)} />}

      <NextStep bundle={bundle} reload={reload} />

      <WhereNow group={g} base={`/g/${g.id}`} />
      <NotesLink group={g} base={`/g/${g.id}`} />

      {g.stage !== 'lobby' && <section>
        <h2>Roster</h2>
        <ul className="list roster">
          {players.map((p) => (
            <li key={p.id} className={p.alive ? '' : 'spirit'}>
              <Face group={g} player={p} className="thumb" />
              <span className="who">
                {p.name}
                <small>{statusLine(p)}</small>
              </span>
              {p.linked && codes[p.id] && <span className="chip" title="Rejoin code">{codes[p.id]}</span>}
            </li>
          ))}
        </ul>
      </section>}

      <LeaderRejoinCode groupId={g.id} />

      <section className="btn-row">
        <Link className="btn" to="passports">Passports</Link>
        <Link className="btn" to="calibrate">Face markers</Link>
        <Link className="btn" to="manage">Overrides</Link>
      </section>
    </>
  );
}

/** Whether the current night or verdict has been revealed, so the photo shows its deaths. */
function stageRevealed(bundle: GroupBundle) {
  const { group: g } = bundle;
  if (g.stage === 'night') return isRevealed(bundle.nights.find((n) => n.round === g.round));
  return g.stage === 'verdict' && currentVerdict(bundle).revealed;
}

function whereLine(g: Group) {
  if (g.stage === 'lobby') return 'Check-in · before Act I';
  if (g.stage === 'hotel') return `${ACTS[1].numeral} · ${ACTS[1].title}`;
  if (g.stage === 'finale') return `${ACTS[3].numeral} · ${ACTS[3].title}`;
  return `${ACTS[2].numeral} · Room ${g.round} of ${ROUNDS} · ${roomName(g)}`;
}

/** The Group Leader's own rejoin code, for a crashed app or a swapped device. */
function LeaderRejoinCode({ groupId }: { groupId: string }) {
  const [code, setCode] = useState<string | null>(null);
  const [shown, setShown] = useState(false);
  useEffect(() => {
    api.oglRejoinCode(groupId).then(setCode).catch(() => setCode(null));
  }, [groupId]);
  if (!code) return null;
  return (
    <p className="hint">
      {shown ? (
        <>Group Leader rejoin code: <b className="join-code">{code}</b><br />Keep it somewhere safe. “Rejoin with a code” on the home screen restores Group Leader access on any device.</>
      ) : (
        <button className="linkish" onClick={() => setShown(true)}>Show my Group Leader rejoin code</button>
      )}
    </p>
  );
}

function statusLine(p: Player) {
  const device = p.linked ? 'on their phone' : 'votes on your device';
  if (p.alive) return `Living · ${device}`;
  return `Spirit · since night ${p.died_round}`;
}

function NextStep({ bundle, reload }: GroupPageProps) {
  const { group: g, players } = bundle;
  const nav = useNavigate();
  const { busy, error, run } = useAction();

  if (g.stage === 'lobby') return <Lobby bundle={bundle} reload={reload} />;
  if (!g.photo_path) {
    return (
      <div className="card card--action">
        <h3>{g.stage === 'hotel' ? 'Act I · ' : ''}Take the group photo</h3>
        <p className="muted">Everyone in frame, faces visible. You’ll mark each face once afterwards.</p>
        {g.stage === 'hotel' && <p className="hint">Act II can’t start until the photo is up and every face is marked.</p>}
        <Link className="btn btn-primary btn-block" to="photo">Upload group photo</Link>
      </div>
    );
  }
  const unplaced = players.filter((p) => p.marker_x == null).length;
  if (unplaced) {
    return (
      <div className="card card--action">
        <h3>{g.stage === 'hotel' ? 'Act I · ' : ''}Mark each face</h3>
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

  const startActTwo = async () => {
    if (!confirm(`Start Act II? The group heads out to room 1, ${roomName(g, 1)}.`)) return;
    if (await run(async () => (await api.startActTwo(g.id), true))) await reload();
  };

  switch (g.stage) {
    case 'hotel':
      return (
        <div className="card card--action">
          <h3>Act I · Hotel Monad</h3>
          <p className="muted">The photo is up and every face is marked. When the group is ready to head out:</p>
          <p className="hint">First stop: {roomName(g, 1)}</p>
          <ErrorLine error={error} />
          <button className="btn btn-primary btn-block" onClick={startActTwo} disabled={busy}>
            Start Act II
          </button>
        </div>
      );
    case 'room':
      return (
        <div className="card card--action">
          <h3>Room {g.round} of {ROUNDS} · {roomName(g)}</h3>
          <div className="ic-callout">
            Tell the room IC: this group carries <b>{g.curse_marks}</b> curse mark{g.curse_marks === 1 ? '' : 's'}.
          </div>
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
      return <Continue title={`${ACTS[3].numeral} · ${ACTS[3].title}`} to="finale" label="Finale handoff" />;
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

/** Players join on their own phones with the code; the Group Leader starts the game once everyone is in. */
function Lobby({ bundle, reload }: GroupPageProps) {
  const { group: g, players } = bundle;
  const { busy, error, run, setError } = useAction();
  const [name, setName] = useState('');
  const { codes, error: codesError } = useRejoinCodes(g.id, players);
  const joinUrl = `${location.origin}${location.pathname}#/join/${g.code}`;
  const n = players.length;

  const act = async (fn: () => Promise<unknown>) => {
    await run(fn);
    await reload();
  };

  const add = async (e: FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return;
    await act(() => api.addPlayer(g.id, name));
    setName('');
  };

  const start = async () => {
    if (n < 4 || n > 16) return setError(`You need 4–16 players to start (have ${n}).`);
    const unlinked = players.filter((p) => !p.linked).length;
    const note = unlinked ? ` ${unlinked} without a phone will vote on this device.` : '';
    if (!confirm(`Lock in these ${n} players and begin Act I? Nobody can join on their own after this.${note}`)) return;
    await act(() => api.startGame(g.id));
  };

  return (
    <div className="card card--action">
      <h3>Check-in</h3>
      <p className="muted">Everyone opens Mors on their phone, taps <b>Join a group</b> and enters:</p>
      <p className="join-code">{g.code}</p>
      <p className="hint">Or share the link: <a href={joinUrl}>{joinUrl}</a></p>

      <h3 className="mt">{n} player{n === 1 ? '' : 's'} in</h3>
      {n === 0 && <p className="muted">Waiting for the first guest…</p>}
      <ul className="list">
        {players.map((p) => (
          <li key={p.id} className="player-row">
            <span className="who">
              {p.name}
              <small>{p.linked ? 'on their phone' : 'no phone · votes on your device'}</small>
            </span>
            {p.linked && codes[p.id] && <span className="chip" title="Rejoin code">{codes[p.id]}</span>}
            <button className="btn btn-ghost btn-sm" disabled={busy}
              onClick={() => confirm(`Remove ${p.name}?`) && act(() => api.removePlayer(g.id, p.id))}>
              Remove
            </button>
          </li>
        ))}
      </ul>
      <form className="inline mt" onSubmit={add}>
        <label>
          Add someone without a phone
          <input value={name} onChange={(e) => setName(e.target.value)} maxLength={40} autoComplete="off" />
        </label>
        <button className="btn" disabled={busy || !name.trim()}>Add</button>
      </form>
      <hr />
      <FirstRoom bundle={bundle} reload={reload} />
      <hr />
      <p className="hint">
        Mors will secretly pick the Dead when you start. Nobody sees who, including you.
      </p>
      <ErrorLine error={error ?? (codesError && `Rejoin codes: ${codesError}`)} />
      <button className="btn btn-primary btn-block" onClick={start} disabled={busy}>
        Lock in {n} player{n === 1 ? '' : 's'} · begin Act I
      </button>
    </div>
  );
}

/** The group tours the rooms in a fixed circular order; the Group Leader picks where it starts. */
export function FirstRoom({ bundle, reload }: GroupPageProps) {
  const { group: g } = bundle;
  const { busy, error, run } = useAction();

  const pick = async (room: number) => {
    await run(() => api.setFirstRoom(g.id, room));
    await reload();
  };

  return (
    <>
      <label>
        First room
        <select value={g.first_room ?? 0} disabled={busy} onChange={(e) => pick(Number(e.target.value))}>
          {ROOMS.map((name, i) => <option key={name} value={i}>{name}</option>)}
        </select>
      </label>
      <p className="hint">
        Route: {Array.from({ length: ROUNDS }, (_, i) => `${i + 1}. ${roomName(g, i + 1)}`).join(' → ')}
      </p>
      <ErrorLine error={error} />
    </>
  );
}
