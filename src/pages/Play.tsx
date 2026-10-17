import { lazy, Suspense, useEffect, useRef, useState, type RefObject } from 'react';
import { Link, Navigate, useLocation, useMatch, useNavigate } from 'react-router-dom';
import { api } from '../lib/api';
import { saveSeat, seat as readSeat, type Seat } from '../lib/device';
import { useAction, useGroupBundle } from '../lib/hooks';
import { groupTitle, totalPoints } from '../lib/scoring';
import { ROUNDS, type Group, type GroupBundle, type Player } from '../lib/types';
import { DeathPhoto, shownAlive } from '../components/DeathPhoto';
import { CurseStat } from '../components/CurseInfo';
import { Face } from '../components/Face';
import { VotePicker } from '../components/VotePicker';
import { isRevealed, NightLightbox } from '../components/NightReveal';
import { Passport } from '../components/Passport';
import { locationName, placesForGroup, type PlaceKey } from '../lib/places';

const loadMap = () => import('./MapPage');
// Leaflet only loads for the map.
const CityMap = lazy(() => loadMap().then((m) => ({ default: m.CityMap })));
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
  if (pathname !== '/play' && pathname !== '/play/map') return <Navigate to="/play" replace />;
  return <PlayFor seat={s} />;
}

function PlayFor({ seat }: { seat: Seat }) {
  const nav = useNavigate();
  const { data, error } = useGroupBundle(seat.groupId);
  const mapOpen = !!useMatch('/play/map');
  const card = useRef<HTMLAnchorElement>(null);
  // Fetch the map's code early, so tapping the card opens it without a wait.
  useEffect(() => {
    void loadMap();
  }, []);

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
  const nightRevealed = g.stage === 'night' && isRevealed(data.nights.find((n) => n.round === g.round));
  // The ballot has its own darkened photo, so the plain one steps aside.
  const balloting = g.stage === 'vote' && me.alive && me.voted_round !== g.round;
  return (
    <div className="show">
      <p className="chip">{groupTitle(g)}</p>
      {g.stage === 'lobby' ? (
        <div className="me">
          <Face group={g} player={me} className="me-face" />
          <p className="name">{me.name}</p>
        </div>
      ) : (
        <>
          <GroupStats bundle={data} nightRevealed={nightRevealed} />
          {!balloting && <DeathPhoto group={g} players={data.players} nightRevealed={nightRevealed} />}
          <OwnPassport group={g} me={me} token={seat.token} nightRevealed={nightRevealed} />
        </>
      )}
      <StageView bundle={data} me={me} seat={seat} />
      {/* The map works out where the group is from this phone's seat, so the link needs no state. */}
      <Link className="where-now" to="/play/map" ref={card}>
        <span>
          <small>You are at</small>
          <strong>{locationName(g)}</strong>
        </span>
        <span className="where-now__map">City map ›</span>
      </Link>
      <MapOverlay open={mapOpen} here={placesForGroup(g)} origin={card} />
      <NightLightbox bundle={data} />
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
          <p className="big-line">You’re checked in at Hotel Monad. Waiting for your Tour Guide to begin.</p>
          <p className="muted">{players.length} guest{players.length === 1 ? '' : 's'}: {players.map((p) => p.name).join(', ')}</p>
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
        </>
      );
    case 'night':
      return <p className="big-line">Night {g.round} falls on Monad...</p>;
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
    case 'verdict':
      return <p className="big-line">The votes are counted.</p>;
    case 'finale':
      return <p className="big-line">It is the day of The Grand Finale.</p>;
  }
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
function GroupStats({ bundle, nightRevealed }: { bundle: GroupBundle; nightRevealed: boolean }) {
  const { group: g, players, scores, settings } = bundle;
  const living = players.filter((p) => shownAlive(g, p, nightRevealed)).length;
  // Until Night 1 is revealed, the deaths and the curse are still a surprise.
  const beforeFirstNight = g.round === 1 && (g.stage === 'room' || (g.stage === 'night' && !nightRevealed));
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

function OwnPassport({ group: g, me, token, nightRevealed }: { group: Group; me: Player; token: string; nightRevealed: boolean }) {
  const { faded, error } = usePassportMarks(g.id, token);
  const alive = shownAlive(g, me, nightRevealed);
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

/**
 * The city map over the game screen: it grows out of the "You are at" card and shrinks
 * back into it. It has its own URL (/play/map), so the phone's back button closes it.
 */
function MapOverlay({ open, here, origin }: { open: boolean; here: PlaceKey[]; origin: RefObject<HTMLAnchorElement | null> }) {
  const nav = useNavigate();
  const { key } = useLocation();
  const [shown, setShown] = useState(open);
  const [closing, setClosing] = useState(false);
  useEffect(() => {
    if (open) {
      setShown(true);
      setClosing(false);
    } else setClosing(true);
  }, [open]);
  if (!shown) return null;
  // Back through history when we came from the game screen; a fresh visit has nowhere to go back to.
  const back = () => (key !== 'default' ? nav(-1) : nav('/play', { replace: true }));
  return (
    <Suspense fallback={null}>
      <CityMap
        here={here}
        onBack={back}
        origin={() => origin.current}
        closing={closing}
        onClosed={() => {
          setShown(false);
          setClosing(false);
        }}
      />
    </Suspense>
  );
}
