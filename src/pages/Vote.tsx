import { useCallback, useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import type { GroupPageProps } from '../App';
import { api } from '../lib/api';
import { useAction } from '../lib/hooks';
import { Face } from '../components/Face';
import { Back, ErrorLine } from '../components/ui';

/**
 * Pass-the-device ballot. Each living player gets a cover screen with their
 * name, taps through to a private ballot, seals it, and hands the device on.
 * The device never shows anyone else's choice.
 */
export function Vote({ bundle, reload }: GroupPageProps) {
  const { group: g, players } = bundle;
  const nav = useNavigate();
  const { busy, error, run, setError } = useAction();
  const [voted, setVoted] = useState<Set<string> | null>(null);
  const [phase, setPhase] = useState<'cover' | 'ballot'>('cover');
  const [choice, setChoice] = useState<string | null>(null);

  const living = players.filter((p) => p.alive);

  const loadProgress = useCallback(async () => {
    const ids = await run(() => api.voteProgress(g.id));
    if (ids) setVoted(new Set(ids));
  }, [g.id, run]);

  useEffect(() => {
    loadProgress();
  }, [loadProgress]);

  if (g.stage !== 'vote') {
    return (
      <>
        <Back to={`/g/${g.id}`}>Dashboard</Back>
        <p>Voting isn’t open right now.</p>
      </>
    );
  }
  if (!voted) return <p className="muted">Loading…</p>;

  const voter = living.find((p) => !voted.has(p.id));

  const seal = async () => {
    if (!voter || !choice) return;
    const ok = await run(async () => {
      await api.castVote(g.id, voter.id, choice);
      return true;
    });
    if (!ok) return;
    setChoice(null);
    setPhase('cover');
    await loadProgress();
  };

  const close = async () => {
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

  const footer = (
    <div className="ogl">
      <span className="muted">OGL · {voted.size}/{living.length} votes sealed</span>
      <div className="btn-row">
        <Link className="btn btn-ghost btn-sm" to={`/g/${g.id}`}>Dashboard</Link>
        <button className="btn btn-ghost btn-sm" onClick={skip} disabled={busy}>Skip vote</button>
      </div>
    </div>
  );

  if (!voter) {
    return (
      <div className="show">
        <div className="pass">
          <p className="chip">Vote {g.round}</p>
          <p className="big-line">All votes are sealed. Hand the device back to your OGL.</p>
          <ErrorLine error={error} />
          <button className="btn btn-primary btn-block" onClick={close} disabled={busy}>
            {busy ? 'Counting…' : 'Count the votes'}
          </button>
        </div>
        {footer}
      </div>
    );
  }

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
        </div>
        {footer}
      </div>
    );
  }

  const candidates = living.filter((p) => p.id !== voter.id);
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
        Seal my vote
      </button>
      <button className="btn btn-ghost btn-block mt" onClick={() => { setChoice(null); setPhase('cover'); }}>
        Not {voter.name}? Go back
      </button>
    </div>
  );
}
