import { lazy, Suspense, type ComponentType } from 'react';
import { HashRouter, Link, Navigate, Route, Routes, useParams } from 'react-router-dom';
import { configured } from './lib/supabase';
import { keyFor } from './lib/device';
import { useGroupBundle } from './lib/hooks';
import type { GroupBundle } from './lib/types';
import { Back, Loading } from './components/ui';
import { JourneyHost, JourneyWatch } from './components/Journey';
import { GroupTheme, Leaves } from './components/Theme';
import { InvestigationNotes } from './components/InvestigationNotes';
import { Home } from './pages/Home';
import { NewGroup } from './pages/NewGroup';
import { Join } from './pages/Join';
import { Rejoin } from './pages/Rejoin';
import { Play } from './pages/Play';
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
import { Gallery } from './pages/Gallery';

// Leaflet only loads for the map.
const MapPage = lazy(() => import('./pages/MapPage').then((m) => ({ default: m.MapPage })));
const MapEditor = lazy(() => import('./pages/MapEditor').then((m) => ({ default: m.MapEditor })));

export interface GroupPageProps {
  bundle: GroupBundle;
  reload: () => Promise<void>;
}

function withGroup(Page: ComponentType<GroupPageProps>) {
  return function GroupRoute() {
    const { id } = useParams();
    if (!keyFor(id!)) return <NotOgl />;
    return <GroupLoader id={id!} Page={Page} />;
  };
}

function GroupLoader({ id, Page }: { id: string; Page: ComponentType<GroupPageProps> }) {
  const { data, error, reload } = useGroupBundle(id);
  if (!data || data.group.id !== id) return <Loading error={error} />;
  return (
    <>
      <JourneyWatch group={data.group} />
      <GroupTheme bundle={data} />
      <Page bundle={data} reload={reload} />
    </>
  );
}

/** Group Leader screens only open on the device that created the group, or for EXCO. */
function NotOgl() {
  return (
    <>
      <Back to="/">Home</Back>
      <h1>Group Leader only</h1>
      <p>This device isn’t the Group Leader console for this group.</p>
      <p className="muted">
        If you’re the Group Leader and switched phones, open the group from the <Link to="/admin">admin dashboard</Link> with
        the EXCO passcode.
      </p>
    </>
  );
}

const routes: [string, ComponentType<GroupPageProps>][] = [
  ['', Dashboard],
  ['photo', PhotoUpload],
  ['calibrate', Calibrate],
  ['night', Night],
  ['vote', Vote],
  ['verdict', Verdict],
  ['passports', ({ bundle }) => <Passports bundle={bundle} base={`/g/${bundle.group.id}`} />],
  ['passports/:pid', ({ bundle }) => <PassportDetail bundle={bundle} base={`/g/${bundle.group.id}`} />],
  ['manage', Manage],
  ['finale', Finale],
  ['notes', ({ bundle }) => <InvestigationNotes bundle={bundle} back={`/g/${bundle.group.id}`} />],
];
const groupRoutes = routes.map(([path, Page]) => [path, withGroup(Page)] as const);
// The map opens over the dashboard: the same page component on both routes keeps the dashboard mounted under it.
const GroupDashboard = groupRoutes[0][1];

export function App() {
  if (!configured) return <SetupNeeded />;
  return (
    <HashRouter>
      <Leaves />
      <main className="wrap">
        <Routes>
          <Route path="/" element={<Home />} />
          <Route path="/new" element={<NewGroup />} />
          <Route path="/join" element={<Join />} />
          <Route path="/join/:code" element={<Join />} />
          <Route path="/rejoin" element={<Rejoin />} />
          {/* One route for /play and /play/map, so the game screen stays mounted under the map. */}
          <Route path="/play/*" element={<Play />} />
          <Route path="/admin" element={<Exco />} />
          <Route path="/admin/gallery" element={<Gallery />} />
          <Route path="/admin/map" element={<Suspense fallback={<Loading />}><MapEditor /></Suspense>} />
          <Route path="/exco" element={<Navigate to="/admin" replace />} />
          <Route path="/map" element={<Suspense fallback={<Loading />}><MapPage /></Suspense>} />
          {groupRoutes.map(([path, Page]) => (
            <Route key={path} path={`/g/:id/${path}`} element={<Page />} />
          ))}
          <Route path="/g/:id/map" element={<GroupDashboard />} />
        </Routes>
        <JourneyHost />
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
