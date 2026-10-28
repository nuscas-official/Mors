import { useEffect, useState } from 'react';
import type { GroupPageProps } from '../App';
import { api } from '../lib/api';
import { adjustedPoints, finalePoints, formulaLabel, groupTitle, totalPoints } from '../lib/scoring';
import { ROUNDS } from '../lib/types';
import { DeathPhoto } from '../components/DeathPhoto';
import { Face } from '../components/Face';
import { FinaleBallot, finaleTurnout } from '../components/FinaleBallot';
import { FinaleResults } from '../components/FinaleResults';
import { FinaleReveal } from '../components/FinaleReveal';
import { Back, ErrorLine } from '../components/ui';
import { useAction, useRejoinCodes } from '../lib/hooks';
import type { GroupBundle, Player } from '../lib/types';

export function Finale({ bundle, reload }: GroupPageProps) {
  const { group: g, players, scores, settings, verdicts, finale } = bundle;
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
  const act3 = finalePoints(finale, settings);
  const revenantsDone = g.finale_phase !== 'start' && g.finale_phase !== 'revenants';

  return (
    <>
      <Back to={`/g/${g.id}`}>{groupTitle(g)}</Back>
      <h1>Finale handoff</h1>
      <p className="muted">Show this to the finale team.</p>
      <ErrorLine error={error} />
      <DeathPhoto group={g} players={players} />

      <FinaleVotes bundle={bundle} reload={reload} />
      <FinaleReveal bundle={bundle} />

      <div className="stats">
        <div className="stat"><b>{totalPoints(scores, settings, finale)}</b><span>Final points</span></div>
        <div className="stat stat--curse"><b>{g.curse_marks}</b><span>Curse marks</span></div>
        <div className="stat"><b>{living}/{players.length}</b><span>Living</span></div>
      </div>
      <div className="stats">
        <div className="stat"><b>{caught}</b><span>Revenant Caught</span></div>
        <div className="stat stat--curse"><b>{atLarge ?? '–'}</b><span>Still at large</span></div>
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
            <tr>
              <td>Act 3 · revenant vote</td>
              <td colSpan={2} />
              <td className="num">{revenantsDone ? act3.revenants : '–'}</td>
            </tr>
            <tr>
              <td>Act 3 · location vote</td>
              <td colSpan={2} />
              <td className="num">{g.finale_phase === 'charon_done' ? act3.charon : '–'}</td>
            </tr>
          </tbody>
        </table>
        <p className="hint">Curse formula: {formulaLabel(settings)} (provisional).</p>
      </section>
    </>
  );
}

/** Runs the finale's two group votes, one phase at a time. Closing a vote reveals its result on the phones. */
function FinaleVotes({ bundle, reload }: { bundle: GroupBundle; reload: () => Promise<void> }) {
  const { group: g, players } = bundle;
  const { busy, error, run } = useAction();
  const { codes } = useRejoinCodes(g.id, players);
  const [voter, setVoter] = useState<Player | null>(null);

  const step = async (fn: () => Promise<unknown>, confirmMsg?: string) => {
    if (confirmMsg && !confirm(confirmMsg)) return;
    await run(fn);
    await reload();
  };

  const voting = g.finale_phase === 'revenants' || g.finale_phase === 'charon';
  const title = g.finale_phase === 'revenants' ? 'Final revenant vote' : 'Charon’s location vote';

  if (voter) {
    return (
      <HandedFinaleBallot
        bundle={bundle}
        voter={voter}
        onDone={async () => {
          setVoter(null);
          await reload();
        }}
      />
    );
  }

  return (
    <>
      <ErrorLine error={error} />
      {g.finale_phase === 'start' && (
        <section className="card card--action">
          <h3>Final revenant vote</h3>
          <p className="muted">
            Everyone names the group’s revenants on their phone, dead players included.
            The most-named become the group’s answer.
          </p>
          <button className="btn btn-primary btn-block" disabled={busy} onClick={() => step(() => api.beginRevenantVote(g.id))}>
            Open the revenant vote
          </button>
        </section>
      )}

      {voting && (
        <section className="card card--action">
          <h3>{title}</h3>
          <p className="big-line">{finaleTurnout(bundle).sealed} of {players.length} votes sealed</p>
          <ul className="list roster vote-progress">
            {players.map((p) => {
              const done = p.finale_voted === g.finale_phase;
              return (
                <li key={p.id}>
                  <Face group={g} player={p} className="thumb" />
                  <span className="who">
                    {p.name}
                    <small>{done ? 'Sealed' : p.linked ? 'Voting on their phone…' : 'No phone'}</small>
                  </span>
                  {p.linked && codes[p.id] && <span className="chip" title="Rejoin code">{codes[p.id]}</span>}
                  {!done && (
                    <button className={`btn btn-sm${p.linked ? ' btn-ghost' : ''}`} onClick={() => setVoter(p)}>
                      Vote here
                    </button>
                  )}
                </li>
              );
            })}
          </ul>
          <button
            className="btn btn-primary btn-block"
            disabled={busy}
            onClick={() => {
              const waiting = players.length - finaleTurnout(bundle).sealed;
              const msg = waiting
                ? `${waiting} player${waiting === 1 ? ' hasn’t' : 's haven’t'} voted yet. Count the votes anyway?`
                : 'Count the votes and reveal the result?';
              void step(() => (g.finale_phase === 'revenants' ? api.closeRevenantVote(g.id) : api.closeCharonVote(g.id)), msg);
            }}
          >
            Count the votes
          </button>
        </section>
      )}

      <FinaleResults bundle={bundle} />

      {!voting && (
        <section className="card">
          <h3>Rejoin codes</h3>
          <p className="muted">For a player whose phone crashed: “Rejoin with a code” on the home screen.</p>
          <ul className="list roster">
            {players.map((p) => (
              <li key={p.id} className={p.alive ? '' : 'spirit'}>
                <Face group={g} player={p} className="thumb" />
                <span className="who">
                  {p.name}
                  <small>{p.linked ? 'On their phone' : 'No phone · votes on your device'}</small>
                </span>
                {p.linked && codes[p.id] && <span className="chip" title="Rejoin code">{codes[p.id]}</span>}
              </li>
            ))}
          </ul>
        </section>
      )}

      {g.finale_phase === 'revenants_done' && (
        <section className="card card--action">
          <h3>Next: where is Charon?</h3>
          <p className="muted">Everyone picks a place on the city map. The most-picked is the group’s answer.</p>
          <button className="btn btn-primary btn-block" disabled={busy} onClick={() => step(() => api.beginCharonVote(g.id))}>
            Open the location vote
          </button>
        </section>
      )}
    </>
  );
}

/** Pass-the-device finale ballot for a player without a phone: a cover screen, then the private choice. */
function HandedFinaleBallot({ bundle, voter, onDone }: { bundle: GroupBundle; voter: Player; onDone: () => void }) {
  const [covered, setCovered] = useState(true);
  if (covered) {
    return (
      <div className="show">
        <div className="pass">
          <p className="chip">Finale vote · private</p>
          <p className="muted">Pass the device to</p>
          <p className="name">{voter.name}</p>
          <button className="btn btn-primary btn-block" onClick={() => setCovered(false)}>I am {voter.name}</button>
          <button className="btn btn-ghost btn-block" onClick={onDone}>Cancel</button>
        </div>
      </div>
    );
  }
  return (
    <div className="show">
      <p className="chip">Finale vote · private</p>
      <h1>{voter.name}</h1>
      <FinaleBallot
        bundle={bundle}
        onSeal={async (targets) => {
          await api.castFinaleVote(bundle.group.id, voter.id, targets);
          onDone();
        }}
      />
      <button className="btn btn-ghost btn-block mt" onClick={() => setCovered(true)}>Not {voter.name}? Go back</button>
    </div>
  );
}
