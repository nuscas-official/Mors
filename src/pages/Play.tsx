import { useState } from 'react';
import { Link, Navigate, useLocation, useNavigate } from 'react-router-dom';
import { api } from '../lib/api';
import { saveSeat, seat as readSeat, type Seat } from '../lib/device';
import { useAction, useGroupBundle } from '../lib/hooks';
import { groupTitle, roomName, totalPoints } from '../lib/scoring';
import { GuardSafe } from '../components/GuardSafe';
import { ROUNDS, type Group, type GroupBundle, type Player } from '../lib/types';
import { DeathPhoto, shownAlive } from '../components/DeathPhoto';
import { CurseStat } from '../components/CurseInfo';
import { Face } from '../components/Face';
import { FinaleBallot, finaleTurnout } from '../components/FinaleBallot';
import { FinaleResults } from '../components/FinaleResults';
import { FinaleReveal } from '../components/FinaleReveal';
import { VotePicker } from '../components/VotePicker';
import { isRevealed, NightLightbox, NightNews, nightDeaths } from '../components/NightReveal';
import { currentVerdict, VerdictBody, VerdictLightbox } from '../components/VerdictReveal';
import { Passport } from '../components/Passport';
import { WhereNow } from '../components/WhereNow';
import { Chronicles, ChroniclesLink } from '../components/Chronicles';
import { JourneyWatch } from '../components/Journey';
import { GroupTheme } from '../components/Theme';
import { ErrorLine, Loading } from '../components/ui';
import { usePassportMarks } from './Passports';

/**
 * A player's own phone. It follows the group's stage live, and during a vote
 * it shows this player's private ballot. It never shows roles or results
 * ahead of the Group Leader's reveal.
 *
 * Once the game starts the phone always shows the group photo with the revealed
 * deaths crossed out, and this player's own passport. Only their own: to compare
 * passports, players look at each other's phones.
 */
export function Play() {
  const s = readSeat();
  const { pathname } = useLocation();
  if (!s) return <Navigate to="/join" replace />;
  if (!['/play', '/play/map', '/play/chronicles'].includes(pathname)) return <Navigate to="/play" replace />;
  return <PlayFor seat={s} notebook={pathname === '/play/chronicles'} />;
}

function PlayFor({ seat, notebook }: { seat: Seat; notebook: boolean }) {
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
  // Whether the current night or verdict has been revealed by the Group Leader.
  const revealed = g.stage === 'night'
    ? isRevealed(data.nights.find((n) => n.round === g.round))
    : g.stage === 'verdict' && currentVerdict(data).revealed;
  // The ballot has its own darkened photo, so the plain one steps aside.
  const balloting = g.stage === 'vote' && me.alive && me.voted_round !== g.round;
  if (notebook) {
    return (
      <>
        <JourneyWatch group={g} />
        <GroupTheme bundle={data} />
        <Chronicles group={g} back="/play" />
      </>
    );
  }
  return (
    <div className="show">
      <JourneyWatch group={g} />
      <GroupTheme bundle={data} />
      <p className="chip">{groupTitle(g)}</p>
      {g.stage === 'lobby' ? (
        <div className="me">
          <Face group={g} player={me} className="me-face" />
          <p className="name">{me.name}</p>
        </div>
      ) : (
        <>
          <GroupStats bundle={data} revealed={revealed} />
          {!balloting && <DeathPhoto group={g} players={data.players} revealed={revealed} />}
          <OwnPassport group={g} me={me} token={seat.token} revealed={revealed} />
        </>
      )}
      <StageView bundle={data} me={me} seat={seat} />
      <WhereNow group={g} base="/play" />
      <ChroniclesLink group={g} base="/play" />
      <NightLightbox bundle={data} />
      <FinaleReveal bundle={data} />
      <VerdictLightbox bundle={data} />
      <RejoinCode seat={seat} />
      <p className="hint ogl-link">
        <button className="linkish" onClick={leave}>Leave group</button>
      </p>
    </div>
  );
}

function StageView({ bundle, me, seat }: { bundle: GroupBundle; me: Player; seat: Seat }) {
  const { group: g, players } = bundle;
  switch (g.stage) {
    case 'lobby':
      return (
        <>
          <p className="big-line">You’re on your way to Monad. Waiting for your Tour Guide to lock in the group.</p>
          <p className="muted">{players.length} guest{players.length === 1 ? '' : 's'}: {players.map((p) => p.name).join(', ')}</p>
        </>
      );
    case 'hotel':
      return (
        <>
          <p className="big-line">Welcome to Hotel Monad.</p>
          <p className="muted">Settle in with your group. Your Tour Guide will lead you out into the city soon.</p>
        </>
      );
    case 'room':
      return (
        <>
          <p className="big-line">Room {g.round} of {ROUNDS}</p>
          <p className="muted">
            {me.alive ? 'Stay with your group.' : 'You may watch, but not answer.'}
            {g.round > 1 && <> Your group carries {g.curse_marks} curse mark{g.curse_marks === 1 ? '' : 's'}.</>}
          </p>
          {me.alive && roomName(g) === 'Museum / Library' && <GuardSafe key={g.round} groupId={g.id} token={seat.token} />}
        </>
      );
    case 'night': {
      // "Night falls" waits for the trip back to the hotel, which plays over this screen first.
      const { night, victims } = nightDeaths(bundle);
      if (!isRevealed(night)) return <p className="big-line">Night {g.round} falls on Monad...</p>;
      return <NightNews victims={victims} />;
    }
    case 'vote':
      if (!me.alive) return <p className="big-line">Spirits cannot vote.</p>;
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
    case 'verdict': {
      const { verdict, revealed } = currentVerdict(bundle);
      if (!verdict || !revealed) return <p className="big-line">The votes are counted. Your Tour Guide will reveal the verdict.</p>;
      return <VerdictBody group={g} players={players} verdict={verdict} revealed />;
    }
    case 'finale':
      return <FinaleView bundle={bundle} me={me} seat={seat} />;
  }
}

function FinaleView({ bundle, me, seat }: { bundle: GroupBundle; me: Player; seat: Seat }) {
  const { group: g } = bundle;
  const voting = g.finale_phase === 'revenants' || g.finale_phase === 'charon';
  let main;
  if (g.finale_phase === 'start') {
    main = <p className="big-line">It is the day of The Grand Finale.</p>;
  } else if (voting && me.finale_voted === g.finale_phase) {
    const { sealed, total } = finaleTurnout(bundle);
    main = (
      <>
        <p className="big-line">Your vote is sealed.</p>
        <p className="muted">{sealed} of {total} votes are in.</p>
      </>
    );
  } else if (voting) {
    main = <FinaleBallot bundle={bundle} onSeal={(targets) => api.castFinaleVote(g.id, me.id, targets, seat.token)} />;
  } else {
    main = <p className="big-line">{g.finale_phase === 'charon_done' ? 'The truth is out.' : 'The revenants are revealed.'}</p>;
  }
  return (
    <>
      {main}
      <FinaleResults bundle={bundle} />
    </>
  );
}

function Ballot({ bundle, me, seat }: { bundle: GroupBundle; me: Player; seat: Seat }) {
  const { group: g, players } = bundle;
  const [choice, setChoice] = useState<string | null>(null);
  const { busy, error, run } = useAction();

  const seal = async () => {
    if (!choice) return;
    const who = players.find((p) => p.id === choice)?.name;
    if (!confirm(`Seal your vote for ${who}? You can’t change it.`)) return;
    // The realtime update to voted_round swaps this ballot out.
    await run(() => api.castVote(g.id, me.id, choice, seat.token));
  };

  return (
    <>
      <p className='text-crimson'>The most likely "extra person" who came to Monad without an invite is...</p>
      <p className="muted" style={{ fontSize: '0.8rem' }}>Your vote is secret. Keep your screen to yourself.</p>
      <VotePicker group={g} players={players} choice={choice} onChoose={setChoice} />
      <ErrorLine error={error} />
      <button className="btn btn-primary btn-block" onClick={seal} disabled={!choice || busy}>
        Seal my vote
      </button>
    </>
  );
}

/** The same headline numbers the Group Leader's dashboard shows, without spoiling unrevealed deaths. */
function GroupStats({ bundle, revealed }: { bundle: GroupBundle; revealed: boolean }) {
  const { group: g, players, scores, settings } = bundle;
  const living = players.filter((p) => shownAlive(g, p, revealed)).length;
  // Until Night 1 is revealed, the deaths and the curse are still a surprise.
  const beforeFirstNight = g.stage === 'hotel' || (g.round === 1 && (g.stage === 'room' || (g.stage === 'night' && !revealed)));
  if (beforeFirstNight) {
    return (
      <div className="stats stats--one">
        <div className="stat"><b>{totalPoints(scores, settings)}</b><span>Points</span></div>
      </div>
    );
  }
  return (
    <div className="stats">
      <div className="stat"><b>{living}/{players.length}</b><span>Remaining</span></div>
      <CurseStat marks={g.curse_marks} />
      <div className="stat"><b>{totalPoints(scores, settings)}</b><span>Points</span></div>
    </div>
  );
}

function OwnPassport({ group: g, me, token, revealed }: { group: Group; me: Player; token: string; revealed: boolean }) {
  const { faded, error } = usePassportMarks(g.id, token);
  const alive = shownAlive(g, me, revealed);
  return (
    <div className="me">
      <ErrorLine error={error} />
      {faded && <Passport group={g} player={{ ...me, alive }} faded={faded.has(me.id)} large />}
    </div>
  );
}

/** Lets a player get back in after a crash or a phone swap. Tap to reveal. */
function RejoinCode({ seat }: { seat: Seat }) {
  const [code, setCode] = useState<string | null>(null);
  const { error, run } = useAction();
  return (
    <p className="hint">
      {code ? (
        <>Rejoin code: <p className="join-code">{code}</p><br />Note it down. If the app crashes or you switch phones, enter it under “Rejoin with a code”.</>
      ) : (
        <button className="linkish" onClick={async () => setCode((await run(() => api.myRejoinCode(seat.groupId, seat.token))) ?? null)}>
          Show my rejoin code
        </button>
      )}
      <ErrorLine error={error} />
    </p>
  );
}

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
