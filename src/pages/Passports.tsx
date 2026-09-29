import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import type { GroupPageProps } from '../App';
import { api } from '../lib/api';
import { groupTitle } from '../lib/scoring';
import { Passport } from '../components/Passport';
import { Back, ErrorLine } from '../components/ui';

/** Where the passport screens live and who is looking: the Group Leader console, or a player's phone. */
export interface PassportView {
  base: string; // `/g/<id>` for the Group Leader, `/play` for a player
  token?: string; // a player's phone token; omitted for the Group Leader
}

type Props = Pick<GroupPageProps, 'bundle'> & PassportView;

function usePassportMarks(groupId: string, token?: string) {
  const [faded, setFaded] = useState<Set<string> | null>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    api
      .passportMarks(groupId, token)
      .then((rows) => setFaded(new Set(rows.filter((r) => r.faded).map((r) => r.player_id))))
      .catch((e: Error) => setError(e.message));
  }, [groupId, token]);
  return { faded, error };
}

export function Passports({ bundle, base, token }: Props) {
  const { group: g, players } = bundle;
  const { faded, error } = usePassportMarks(g.id, token);

  return (
    <>
      <Back to={base}>{token ? 'Back' : groupTitle(g)}</Back>
      <h1>Passports</h1>
      <p className="muted">
        Each guest’s travel document. {token ? 'Look closely and compare.' : 'Tap one to hand it over full-screen.'}
      </p>
      <ErrorLine error={error} />
      {faded && (
        <div className="pp-grid">
          {players.map((p) => (
            <Passport key={p.id} group={g} player={p} faded={faded.has(p.id)} to={`${base}/passports/${p.id}`} />
          ))}
        </div>
      )}
    </>
  );
}

export function PassportDetail({ bundle, base, token }: Props) {
  const { group: g, players } = bundle;
  const { pid } = useParams();
  const { faded, error } = usePassportMarks(g.id, token);
  const i = players.findIndex((p) => p.id === pid);
  const player = players[i];
  const prev = players[(i - 1 + players.length) % players.length];
  const next = players[(i + 1) % players.length];

  return (
    <>
      <Back to={`${base}/passports`}>All passports</Back>
      <ErrorLine error={error} />
      {!player && <p>Passport not found.</p>}
      {player && faded && (
        <>
          <Passport group={g} player={player} faded={faded.has(player.id)} large />
          <div className="btn-row mt">
            <Link className="btn" to={`${base}/passports/${prev!.id}`} replace>← {prev!.name}</Link>
            <Link className="btn" to={`${base}/passports/${next!.id}`} replace>{next!.name} →</Link>
          </div>
        </>
      )}
    </>
  );
}
