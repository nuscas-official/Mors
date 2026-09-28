import { Link } from 'react-router-dom';
import { useAllGroups } from '../lib/hooks';
import { groupTitle, stageLabel, totalPoints } from '../lib/scoring';
import { ErrorLine } from '../components/ui';

export function Home() {
  const { data, error } = useAllGroups();

  return (
    <>
      <header className="top">
        <div>
          <h1 className="brand">Mors</h1>
          <p className="sub">NUSCAS Halloween 2026 · OGL console</p>
        </div>
        <Link className="btn btn-primary" to="/new">Check in group</Link>
      </header>

      <section>
        <h2>Groups</h2>
        <ErrorLine error={error} />
        {!data && !error && <p className="muted">Loading…</p>}
        {data?.length === 0 && <p className="empty">No groups yet. Check a group in at the Hotel Lobby to begin.</p>}
        {data && data.length > 0 && (
          <ul className="list">
            {data.map(({ group, players, scores, settings }) => (
              <li key={group.id}>
                <Link className="card-link" to={`/g/${group.id}`}>
                  <span>
                    <strong>{groupTitle(group)}</strong>
                    <small>
                      {stageLabel(group, players)} · {players.filter((p) => p.alive).length}/{players.length} living ·{' '}
                      {group.curse_marks} marks · {totalPoints(scores, settings)} pts
                    </small>
                  </span>
                  <span className="chev">›</span>
                </Link>
              </li>
            ))}
          </ul>
        )}
      </section>

      <footer className="foot">
        <Link to="/exco">EXCO view</Link>
      </footer>
    </>
  );
}
