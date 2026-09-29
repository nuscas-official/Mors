import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import type { GroupPageProps } from '../App';
import { api } from '../lib/api';
import { useAction } from '../lib/hooks';
import { DeathPhoto } from '../components/DeathPhoto';
import { Face } from '../components/Face';
import { CrossSvg } from '../components/PhotoStage';
import { Back, ErrorLine } from '../components/ui';

export function Verdict({ bundle, reload }: GroupPageProps) {
  const { group: g, players, verdicts } = bundle;
  const nav = useNavigate();
  const [revealed, setRevealed] = useState(false);
  const [tally, setTally] = useState<{ name: string; votes: number }[] | null>(null);
  const { busy, error, run } = useAction();
  const verdict = verdicts.find((v) => v.round === g.round);

  if (g.stage !== 'verdict' || !verdict) {
    return (
      <>
        <Back to={`/g/${g.id}`}>Dashboard</Back>
        <p>There is no verdict to show right now.</p>
      </>
    );
  }

  const accused = players.find((p) => p.id === verdict.accused_id);

  const next = async () => {
    const stage = await run(() => api.advanceRound(g.id));
    if (!stage) return;
    await reload();
    nav(`/g/${g.id}${stage === 'finale' ? '/finale' : ''}`, { replace: true });
  };

  const loadTally = async () => {
    const rows = await run(() => api.voteTally(g.id, g.round));
    if (rows) {
      setTally(rows.map((r) => ({ name: players.find((p) => p.id === r.suspect_id)?.name ?? '?', votes: r.votes })));
    }
  };

  let body;
  if (verdict.outcome === 'skipped') {
    body = <p className="big-line">No vote was taken tonight. The group moves on.</p>;
  } else if (verdict.outcome === 'tie') {
    body = revealed
      ? <p className="big-line">The votes were split. No one could be accused, and the group moves on.</p>
      : null;
  } else if (accused) {
    const correct = verdict.outcome === 'correct';
    body = (
      <>
        <p className="muted">The group has chosen</p>
        <div className="verdict-face">
          <Face group={g} player={accused} className="verdict-photo" />
          {revealed && (
            <div className="xo xo--anim" style={{ ['--d' as string]: '0.2s' }}>
              <CrossSvg />
            </div>
          )}
        </div>
        <p className="name-lg">{accused.name}</p>
        {revealed && (
          <p className="big-line later" style={{ ['--d' as string]: '1.2s' }}>
            {correct
              ? 'The mask slips. One of the Dead is unmasked, and the curse loosens by one mark.'
              : players.some((p) => p.died_cause === 'chorus' && p.died_round === g.round)
                ? 'An innocent guest, and the last of the living. The curse deepens by one mark, and the whole group now walks as spirits: the chorus.'
                : 'An innocent guest. They join the spirits, the curse deepens by one mark, and the Dead are still among you.'}
          </p>
        )}
      </>
    );
  }

  const needsReveal = verdict.outcome !== 'skipped' && !revealed;

  return (
    <div className="show">
      <p className="chip">Verdict {g.round}</p>
      <h1>The vote</h1>
      <DeathPhoto group={g} players={players} />
      {body}
      {needsReveal ? (
        <button className="btn btn-primary btn-block" onClick={() => setRevealed(true)}>Reveal the verdict</button>
      ) : (
        <>
          <ErrorLine error={error} />
          <button className="btn btn-primary btn-block" onClick={next} disabled={busy}>
            {g.round >= 4 ? 'On to the finale' : `On to room ${g.round + 1}`}
          </button>
        </>
      )}

      <details className="ogl" onToggle={(e) => (e.currentTarget.open && !tally ? loadTally() : undefined)}>
        <summary>Group Leader only: vote tally</summary>
        {tally?.length === 0 && <p className="muted">No votes were cast.</p>}
        {tally && tally.length > 0 && (
          <table>
            <tbody>
              {tally.map((t) => (
                <tr key={t.name}><td>{t.name}</td><td className="num">{t.votes}</td></tr>
              ))}
            </tbody>
          </table>
        )}
        <p className="hint"><Link to={`/g/${g.id}`}>Group Leader dashboard</Link></p>
      </details>
    </div>
  );
}
