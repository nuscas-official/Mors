import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import type { GroupPageProps } from '../App';
import { api } from '../lib/api';
import { useAction } from '../lib/hooks';
import type { Player } from '../lib/types';
import { DeathPhoto } from '../components/DeathPhoto';
import { Face } from '../components/Face';
import { Back, ErrorLine } from '../components/ui';

/**
 * Group Leader's view of a vote. Players vote on their own phones, and this screen
 * shows who has sealed a ballot, updating live. For a player without a phone
 * (or with a dead one), the Group Leader hands this device over for a private ballot.
 */
export function Vote({ bundle, reload }: GroupPageProps) {
  const { group: g, players } = bundle;
  const nav = useNavigate();
  const { busy, error, run } = useAction();
  const [voter, setVoter] = useState<Player | null>(null);

  if (g.stage !== 'vote') {
    return (
      <>
        <Back to={`/g/${g.id}`}>Dashboard</Back>
        <p>Voting isn’t open right now.</p>
      </>
    );
  }

  const living = players.filter((p) => p.alive);
  const sealed = living.filter((p) => p.voted_round === g.round);
  const waiting = living.filter((p) => p.voted_round !== g.round);

  if (voter) {
    return (
      <HandedBallot
        bundle={bundle}
        voter={voter}
        onDone={async () => {
          setVoter(null);
          await reload();
        }}
      />
    );
  }

  const close = async () => {
    if (waiting.length && !confirm(`${waiting.length} player${waiting.length === 1 ? ' hasn’t' : 's haven’t'} voted yet. Count the votes anyway?`)) return;
    const res = await run(() => api.closeVote(g.id));
    if (!res) return;
    await reload();
    nav(`/g/${g.id}/verdict`, { replace: true });
  };

  const skip = async () => {
    if (!confirm('Skip this vote? The group gets no chance to catch a werewolf this round.')) return;
    const ok = await run(async () => {
      await api.skipVote(g.id);
      return true;
    });
    if (ok) {
      await reload();
      nav(`/g/${g.id}/verdict`, { replace: true });
    }
  };

  return (
    <div className="show">
      <p className="chip">Vote {g.round}</p>
      <h1>{waiting.length ? 'Vote on your phones' : 'All votes are sealed'}</h1>
      <DeathPhoto group={g} players={players} />
      <p className="big-line">{sealed.length} of {living.length} votes sealed</p>

      <ul className="list roster vote-progress">
        {living.map((p) => {
          const done = p.voted_round === g.round;
          return (
            <li key={p.id}>
              <Face group={g} player={p} className="thumb" />
              <span className="who">
                {p.name}
                <small>{done ? 'Sealed' : p.linked ? 'Voting on their phone…' : 'No phone'}</small>
              </span>
              {!done && (
                <button className={`btn btn-sm${p.linked ? ' btn-ghost' : ''}`} onClick={() => setVoter(p)}>
                  Vote here
                </button>
              )}
            </li>
          );
        })}
      </ul>

      <ErrorLine error={error} />
      <button className="btn btn-primary btn-block" onClick={close} disabled={busy}>
        {busy ? 'Counting…' : 'Count the votes'}
      </button>

      <div className="ogl">
        <div className="btn-row">
          <Link className="btn btn-ghost btn-sm" to={`/g/${g.id}`}>Dashboard</Link>
          <button className="btn btn-ghost btn-sm" onClick={skip} disabled={busy}>Skip vote</button>
        </div>
      </div>
    </div>
  );
}

/** Pass-the-device ballot for one player: a cover screen, then the private choice. */
function HandedBallot({ bundle, voter, onDone }: { bundle: GroupPageProps['bundle']; voter: Player; onDone: () => void }) {
  const { group: g, players } = bundle;
  const { busy, error, run, setError } = useAction();
  const [phase, setPhase] = useState<'cover' | 'ballot'>('cover');
  const [choice, setChoice] = useState<string | null>(null);

  const seal = async () => {
    if (!choice) return;
    const ok = await run(async () => {
      await api.castVote(g.id, voter.id, choice);
      return true;
    });
    if (ok) onDone();
  };

  if (phase === 'cover') {
    return (
      <div className="show">
        <div className="pass">
          <p className="chip">Vote {g.round} · private</p>
          <p className="muted">Pass the device to</p>
          <p className="name">{voter.name}</p>
          <button className="btn btn-primary btn-block" onClick={() => { setError(null); setPhase('ballot'); }}>
            I am {voter.name}
          </button>
          <button className="btn btn-ghost btn-block" onClick={onDone}>Cancel</button>
        </div>
      </div>
    );
  }

  const candidates = players.filter((p) => p.alive);
  return (
    <div className="show">
      <p className="chip">Vote {g.round} · private</p>
      <h1>{voter.name}, who do you suspect?</h1>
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
        Seal my vote and hand back
      </button>
      <button className="btn btn-ghost btn-block mt" onClick={() => { setChoice(null); setPhase('cover'); }}>
        Not {voter.name}? Go back
      </button>
    </div>
  );
}
