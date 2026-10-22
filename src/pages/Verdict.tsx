import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import type { GroupPageProps } from '../App';
import { api } from '../lib/api';
import { useAction } from '../lib/hooks';
import { DeathPhoto } from '../components/DeathPhoto';
import { currentVerdict, VerdictBody } from '../components/VerdictReveal';
import { Back, ErrorLine } from '../components/ui';

export function Verdict({ bundle, reload }: GroupPageProps) {
  const { group: g, players } = bundle;
  const nav = useNavigate();
  // Stored on the server, so players' phones reveal in step with this screen.
  const { verdict, revealed } = currentVerdict(bundle);
  const [tally, setTally] = useState<{ name: string; votes: number }[] | null>(null);
  const { busy, error, run } = useAction();

  if (g.stage !== 'verdict' || !verdict) {
    return (
      <>
        <Back to={`/g/${g.id}`}>Dashboard</Back>
        <p>There is no verdict to show right now.</p>
      </>
    );
  }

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

  const reveal = async () => {
    if (await run(async () => (await api.revealVerdict(g.id), true))) await reload();
  };

  const needsReveal = !revealed;

  return (
    <div className="show">
      <p className="chip">Verdict {g.round}</p>
      <h1>The vote</h1>
      <DeathPhoto group={g} players={players} revealed={revealed} />
      <VerdictBody group={g} players={players} verdict={verdict} revealed={revealed} />
      {needsReveal ? (
        <>
          <ErrorLine error={error} />
          <button className="btn btn-primary btn-block" onClick={reveal} disabled={busy}>Reveal the verdict</button>
        </>
      ) : (
        <>
          <ErrorLine error={error} />
          <button className="btn btn-primary btn-block" onClick={next} disabled={busy}>
            {g.round >= 4 ? 'Start Act 3' : `On to room ${g.round + 1}`}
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
