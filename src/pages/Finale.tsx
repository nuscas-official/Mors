import { useEffect, useState } from 'react';
import type { GroupPageProps } from '../App';
import { api } from '../lib/api';
import { adjustedPoints, formulaLabel, groupTitle, totalPoints } from '../lib/scoring';
import { ROUNDS } from '../lib/types';
import { DeathPhoto } from '../components/DeathPhoto';
import { Back, ErrorLine } from '../components/ui';

export function Finale({ bundle }: GroupPageProps) {
  const { group: g, players, scores, settings, verdicts } = bundle;
  const [atLarge, setAtLarge] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (g.stage !== 'finale') return;
    api.finaleSummary(g.id).then((s) => setAtLarge(s.werewolves_at_large)).catch((e: Error) => setError(e.message));
  }, [g.id, g.stage]);

  if (g.stage !== 'finale') {
    return (
      <>
        <Back to={`/g/${g.id}`}>Dashboard</Back>
        <p>This group hasn’t reached the finale yet.</p>
      </>
    );
  }

  const living = players.filter((p) => p.alive).length;
  const caught = verdicts.filter((v) => v.outcome === 'correct').length;

  return (
    <>
      <Back to={`/g/${g.id}`}>{groupTitle(g)}</Back>
      <h1>Finale handoff</h1>
      <p className="muted">Show this to the finale team.</p>
      <ErrorLine error={error} />
      <DeathPhoto group={g} players={players} />

      <div className="stats">
        <div className="stat"><b>{totalPoints(scores, settings)}</b><span>Final points</span></div>
        <div className="stat stat--curse"><b>{g.curse_marks}</b><span>Curse marks</span></div>
        <div className="stat"><b>{living}/{players.length}</b><span>Living</span></div>
      </div>
      <div className="stats">
        <div className="stat"><b>{caught}</b><span>Werewolves caught</span></div>
        <div className="stat stat--curse"><b>{atLarge ?? '–'}</b><span>Still at large</span></div>
        <div className="stat"><b>{g.chorus ? 'Yes' : 'No'}</b><span>Chorus</span></div>
      </div>

      <section className="card">
        <h3>Rooms</h3>
        <table>
          <thead><tr><th>Room</th><th className="num">Raw</th><th className="num">Marks</th><th className="num">Counted</th></tr></thead>
          <tbody>
            {Array.from({ length: ROUNDS }, (_, i) => i + 1).map((round) => {
              const s = scores.find((x) => x.round === round);
              return (
                <tr key={round}>
                  <td>{round}</td>
                  <td className="num">{s?.raw_points ?? '–'}</td>
                  <td className="num">{s?.marks_at_entry ?? '–'}</td>
                  <td className="num">{s ? adjustedPoints(s.raw_points, s.marks_at_entry, settings) : '–'}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
        <p className="hint">Curse formula: {formulaLabel(settings)} (provisional).</p>
      </section>
    </>
  );
}
