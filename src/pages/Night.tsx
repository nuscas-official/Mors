import { useState, type CSSProperties } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import type { GroupPageProps } from '../App';
import { api } from '../lib/api';
import { useAction } from '../lib/hooks';
import { toMarker } from '../components/DeathPhoto';
import { afterCrosses, isRevealed, nightDeaths, NightNews } from '../components/NightReveal';
import { PhotoStage } from '../components/PhotoStage';
import { Back, ErrorLine } from '../components/ui';

export function Night({ bundle, reload }: GroupPageProps) {
  const { group: g } = bundle;
  const nav = useNavigate();
  const { night, victims, tonight, earlier } = nightDeaths(bundle);
  // Already revealed (e.g. after a reload): replay it straight away.
  const [revealed, setRevealed] = useState(() => isRevealed(night));
  const { busy, error, run } = useAction();

  if (g.stage !== 'night' || !night) {
    return (
      <>
        <Back to={`/g/${g.id}`}>Dashboard</Back>
        <p>No night reveal is pending.</p>
      </>
    );
  }

  const textDelay = { '--d': `${afterCrosses(tonight.length)}s` } as CSSProperties;

  // Players' phones play the same animation once this lands.
  const reveal = async () => {
    const ok = await run(async () => {
      await api.revealNight(g.id);
      return true;
    });
    if (ok) setRevealed(true);
  };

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
          <ErrorLine error={error} />
          <button className="btn btn-primary btn-block" onClick={reveal} disabled={busy}>Reveal</button>
        </>
      ) : (
        <div className="later" style={textDelay}>
          <NightNews victims={victims} chorus={night.chorus_triggered} />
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
