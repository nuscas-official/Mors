import type { ComponentType } from 'react';
import { HashRouter, Route, Routes, useParams } from 'react-router-dom';
import { configured } from './lib/supabase';
import { useGroupBundle } from './lib/hooks';
import type { GroupBundle } from './lib/types';
import { Loading } from './components/ui';
import { Home } from './pages/Home';
import { NewGroup } from './pages/NewGroup';
import { Dashboard } from './pages/Dashboard';
import { PhotoUpload } from './pages/PhotoUpload';
import { Calibrate } from './pages/Calibrate';
import { Night } from './pages/Night';
import { Vote } from './pages/Vote';
import { Verdict } from './pages/Verdict';
import { Passports, PassportDetail } from './pages/Passports';
import { Manage } from './pages/Manage';
import { Finale } from './pages/Finale';
import { Exco } from './pages/Exco';

export interface GroupPageProps {
  bundle: GroupBundle;
  reload: () => Promise<void>;
}

function withGroup(Page: ComponentType<GroupPageProps>) {
  return function GroupRoute() {
    const { id } = useParams();
    const { data, error, reload } = useGroupBundle(id!);
    if (!data || data.group.id !== id) return <Loading error={error} />;
    return <Page bundle={data} reload={reload} />;
  };
}

const routes: [string, ComponentType<GroupPageProps>][] = [
  ['', Dashboard],
  ['photo', PhotoUpload],
  ['calibrate', Calibrate],
  ['night', Night],
  ['vote', Vote],
  ['verdict', Verdict],
  ['passports', Passports],
  ['passports/:pid', PassportDetail],
  ['manage', Manage],
  ['finale', Finale],
];
const groupRoutes = routes.map(([path, Page]) => [path, withGroup(Page)] as const);

export function App() {
  if (!configured) return <SetupNeeded />;
  return (
    <HashRouter>
      <main className="wrap">
        <Routes>
          <Route path="/" element={<Home />} />
          <Route path="/new" element={<NewGroup />} />
          <Route path="/exco" element={<Exco />} />
          {groupRoutes.map(([path, Page]) => (
            <Route key={path} path={`/g/:id/${path}`} element={<Page />} />
          ))}
        </Routes>
      </main>
    </HashRouter>
  );
}

function SetupNeeded() {
  return (
    <main className="wrap">
      <h1 className="brand">Mors</h1>
      <p>Supabase isn’t configured yet.</p>
      <p className="muted">
        Copy <code>.env.example</code> to <code>.env.local</code>, fill in your project URL and anon key, then
        restart <code>npm run dev</code>. See the README for the full setup.
      </p>
    </main>
  );
}
