import { useState } from 'react';
import { Link, Navigate, useNavigate } from 'react-router-dom';
import { api } from '../lib/api';
import { saveSeat, seat as readSeat, type Seat } from '../lib/device';
import { useAction, useGroupBundle } from '../lib/hooks';
import { groupTitle } from '../lib/scoring';
import { ROUNDS, type Group, type GroupBundle, type Player } from '../lib/types';
import { Face } from '../components/Face';
import { ErrorLine, Loading } from '../components/ui';
import { PassportDetail, Passports } from './Passports';

/**
 * A player's own phone. It follows the group's stage live, and during a vote
 * it shows this player's private ballot. It never shows roles or results
 * ahead of the Group Leader's reveal.
 */
export function Play() {
  const s = readSeat();
  if (!s) return <Navigate to="/join" replace />;
  return <PlayFor seat={s} />;
}

function PlayFor({ seat }: { seat: Seat }) {
  const nav = useNavigate();
  const { data, error } = useGroupBundle(seat.groupId);

  const leave = () => {
    if (!confirm('Leave this group on this phone? You can rejoin with the code if your Group Leader unlinks you.')) return;
    saveSeat(null);
    nav('/', { replace: true });
  };

  if (!data) {
    // .single() on a deleted group
    if (error && /single JSON object|no\) rows/i.test(error)) return <Gone />;
    return <Loading error={error} />;
  }
  const me = data.players.find((p) => p.id === seat.playerId);
  if (!me) return <Gone />;

  const { group: g } = data;
  return (
    <div className="show">
      <p className="chip">{groupTitle(g)}</p>
      <div className="me">
        <Face group={g} player={me} className="me-face" />
        <p className="name">{me.name}</p>
        <p className="muted">{shownAlive(g, me) ? 'Living guest' : 'Spirit'}</p>
      </div>
      <StageView bundle={data} me={me} seat={seat} />
      {g.stage !== 'lobby' && <Link className="btn btn-block mt" to="/play/passports">Passports</Link>}
      <p className="hint ogl-link">
        <button className="linkish" onClick={leave}>Leave group</button>
      </p>
    </div>
  );
}

/**
 * Deaths stay hidden on phones until the Group Leader has moved past the reveal they
 * belong to, so a victim's own screen doesn't spoil the night or the verdict.
 */
function shownAlive(g: Group, p: Player) {
  if (p.alive || p.died_round !== g.round) return p.alive;
  if (g.stage === 'night') return p.died_cause === 'night' || p.died_cause === 'chorus';
  if (g.stage === 'verdict') return p.died_cause === 'vote';
  return false;
}

function StageView({ bundle, me, seat }: { bundle: GroupBundle; me: Player; seat: Seat }) {
  const { group: g, players } = bundle;
  switch (g.stage) {
    case 'lobby':
      return (
        <>
          <p className="big-line">You’re checked in. Waiting for your Group Leader to begin.</p>
          <p className="muted">{players.length} guest{players.length === 1 ? '' : 's'}: {players.map((p) => p.name).join(', ')}</p>
        </>
      );
    case 'room':
      return (
        <>
          <p className="big-line">Room {g.round} of {ROUNDS}</p>
          <p className="muted">
            {me.alive ? 'Stay with your group.' : 'You may watch, but not answer.'} Your group carries{' '}
            {g.curse_marks} curse mark{g.curse_marks === 1 ? '' : 's'}.
          </p>
        </>
      );
    case 'night':
      return <p className="big-line">Night {g.round} falls on the Hotel Lobby. Look to your Group Leader.</p>;
    case 'vote':
      if (!me.alive) return <p className="big-line">Spirits cannot vote. Watch the living decide.</p>;
      if (me.voted_round === g.round) {
        const living = players.filter((p) => p.alive);
        const sealed = living.filter((p) => p.voted_round === g.round).length;
        return (
          <>
            <p className="big-line">Your vote is sealed.</p>
            <p className="muted">{sealed} of {living.length} votes are in.</p>
          </>
        );
      }
      return <Ballot bundle={bundle} me={me} seat={seat} />;
    case 'verdict':
      return <p className="big-line">The votes are counted. Your Group Leader will reveal the verdict.</p>;
    case 'finale':
      return <p className="big-line">All four nights are over. Follow your Group Leader to the finale.</p>;
  }
}

function Ballot({ bundle, me, seat }: { bundle: GroupBundle; me: Player; seat: Seat }) {
  const { group: g, players } = bundle;
  const [choice, setChoice] = useState<string | null>(null);
  const { busy, error, run } = useAction();
  const candidates = players.filter((p) => p.alive && p.id !== me.id);

  const seal = async () => {
    if (!choice) return;
    const who = players.find((p) => p.id === choice)?.name;
    if (!confirm(`Seal your vote for ${who}? You can’t change it.`)) return;
    // The realtime update to voted_round swaps this ballot out.
    await run(() => api.castVote(g.id, me.id, choice, seat.token));
  };

  return (
    <>
      <h1>Who do you suspect?</h1>
      <p className="muted">Your vote is secret. Keep your screen to yourself.</p>
      <div className="ballot">
        {candidates.map((p) => (
          <button key={p.id} className={choice === p.id ? 'sel' : ''} onClick={() => setChoice(p.id)}>
            <Face group={g} player={p} className="ballot-face" />
            {p.name}
          </button>
        ))}
      </div>
      <ErrorLine error={error} />
      <button className="btn btn-primary btn-block" onClick={seal} disabled={!choice || busy}>
        Seal my vote
      </button>
    </>
  );
}

/** Every player can study the whole group's passports: they are the main clue. */
function withSeat(Page: typeof Passports | typeof PassportDetail) {
  return function PassportRoute() {
    const s = readSeat();
    if (!s) return <Navigate to="/join" replace />;
    return <PassportLoader seat={s} Page={Page} />;
  };
}

function PassportLoader({ seat, Page }: { seat: Seat; Page: typeof Passports | typeof PassportDetail }) {
  const { data, error } = useGroupBundle(seat.groupId);
  if (!data) return <Loading error={error} />;
  if (data.group.stage === 'lobby') return <Navigate to="/play" replace />;
  return <Page bundle={data} base="/play" token={seat.token} />;
}

export const PlayPassports = withSeat(Passports);
export const PlayPassportDetail = withSeat(PassportDetail);

function Gone() {
  return (
    <div className="show">
      <div className="pass">
        <p className="big-line">This phone is no longer part of that group.</p>
        <p className="muted">Your Group Leader may have removed you, or the group was deleted.</p>
        <Link className="btn btn-primary" to="/join" onClick={() => saveSeat(null)}>Join with a code</Link>
      </div>
    </div>
  );
}
