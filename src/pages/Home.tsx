import { Link } from 'react-router-dom';
import { oglKeys, seat } from '../lib/device';
import { useAllGroups } from '../lib/hooks';
import { groupTitle, stageLabel, totalPoints } from '../lib/scoring';
import { ErrorLine } from '../components/ui';

export function Home() {
  const mine = Object.keys(oglKeys());
  const joined = seat();

  return (
    <>
      <header className="top">
        <div>
          <h1>The Grand Finale</h1>
          <p className="sub">NUSCAS Halloween 2026</p>
        </div>
      </header>

      <section className="card card--action">
        <h3>Guests</h3>
        <p className="muted">Your Group Leader will give you a group code.</p>
        {joined && <Link className="btn btn-primary btn-block" to="/play">Back to my group</Link>}
        <Link className={`btn btn-block${joined ? ' mt' : ' btn-primary'}`} to="/join">
          {joined ? 'Join a different group' : 'Join a group'}
        </Link>
      </section>

      <section>
        <div className="row-between">
          <h2>Group Leader</h2>
          <Link className="btn btn-sm" to="/new">Create a group</Link>
        </div>
        {mine.length > 0 && <MyGroups ids={mine} />}
      </section>

      <footer className="foot">
        <Link to="/rejoin">Rejoin with a code</Link> ·{' '}
        <Link to="/admin">Admin</Link>
      </footer>
    </>
  );
}

/** Groups this device created. */
function MyGroups({ ids }: { ids: string[] }) {
  const { data, error } = useAllGroups(ids);
  return (
    <>
      <ErrorLine error={error} />
      {!data && !error && <p className="muted">Loading…</p>}
      {data && (
        <ul className="list">
          {data.map(({ group, players, scores, settings, finale }) => (
            <li key={group.id}>
              <Link className="card-link" to={`/g/${group.id}`}>
                <span>
                  <strong>{groupTitle(group)}</strong>
                  <small>
                    {stageLabel(group, players)} · code {group.code} · {players.filter((p) => p.alive).length}/
                    {players.length} living · {totalPoints(scores, settings, finale)} pts
                  </small>
                </span>
                <span className="chev">›</span>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </>
  );
}
