import { useState, type CSSProperties } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import type { GroupPageProps } from '../App';
import { api } from '../lib/api';
import { useAction } from '../lib/hooks';
import type { Player } from '../lib/types';
import { PhotoStage, type StageMarker } from '../components/PhotoStage';
import { Back, ErrorLine } from '../components/ui';

const toMarker = (p: Player): StageMarker => ({ id: p.id, name: p.name, x: p.marker_x ?? 0, y: p.marker_y ?? 0 });

export function Night({ bundle, reload }: GroupPageProps) {
  const { group: g, players, nights } = bundle;
  const nav = useNavigate();
  const [revealed, setRevealed] = useState(false);
  const { busy, error, run } = useAction();
  const night = nights.find((n) => n.round === g.round);

  if (g.stage !== 'night' || !night) {
    return (
      <>
        <Back to={`/g/${g.id}`}>Dashboard</Back>
        <p>No night reveal is pending.</p>
      </>
    );
  }

  const takenIds = new Set(night.victim_ids);
  if (night.chorus_triggered) {
    for (const p of players) if (p.died_cause === 'chorus' && p.died_round === g.round) takenIds.add(p.id);
  }
  const victims = players.filter((p) => night.victim_ids.includes(p.id));
  const tonight = players.filter((p) => takenIds.has(p.id));
  const earlier = players.filter((p) => !p.alive && !takenIds.has(p.id));
  const textDelay = { '--d': `${0.6 + tonight.length * 1.3 + 0.3}s` } as CSSProperties;

  const proceed = async () => {
    const stage = await run(() => api.beginVote(g.id));
    if (!stage) return;
    await reload();
    nav(`/g/${g.id}/${stage === 'vote' ? 'vote' : ''}`, { replace: true });
  };

  return (
    <div className="show">
      <p className="chip">Hotel Lobby</p>
      <h1>Night {g.round}</h1>

      <PhotoStage
        group={g}
        crossed={earlier.map(toMarker)}
        animate={revealed ? tonight.map(toMarker) : []}
      />

      {!revealed ? (
        <>
          <p className="big-line">The lights flicker. Someone did not make it through the night…</p>
          <button className="btn btn-primary btn-block" onClick={() => setRevealed(true)}>Reveal</button>
        </>
      ) : (
        <div className="later" style={textDelay}>
          <p className="big-line">
            {victims.length === 0
              ? 'The night passes quietly. No one was taken.'
              : `${listNames(victims)} ${victims.length > 1 ? 'were' : 'was'} taken in the night.`}
          </p>
          {night.chorus_triggered && (
            <p className="big-line">
              No living guest remains. The whole group now walks as spirits: the chorus.
            </p>
          )}
          {victims.length > 0 && !night.chorus_triggered && (
            <p className="muted">They join the spirits. They may watch, but not answer or vote.</p>
          )}
          <ErrorLine error={error} />
          <button className="btn btn-primary btn-block" onClick={proceed} disabled={busy}>
            {g.chorus ? 'Continue' : 'Begin the vote'}
          </button>
        </div>
      )}

      <p className="hint ogl-link">
        <Link to={`/g/${g.id}`}>Group Leader dashboard</Link>
      </p>
    </div>
  );
}

export function listNames(ps: { name: string }[]) {
  const n = ps.map((p) => p.name);
  return n.length <= 1 ? n.join('') : `${n.slice(0, -1).join(', ')} and ${n[n.length - 1]}`;
}
