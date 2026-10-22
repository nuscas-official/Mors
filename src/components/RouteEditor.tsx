import { useEffect, useRef, useState, type ReactNode, type RefObject } from 'react';
import { Link } from 'react-router-dom';
import L from 'leaflet';
import { api } from '../lib/api';
import { useAction } from '../lib/hooks';
import { ROUTE_KEYS, useMapRoutes, type Point, type RouteKey } from '../lib/journey';
import { useMapMarkers, type MapMarker } from '../lib/places';
import { fromLatLng, MonadMap, toLatLng } from './MonadMap';
import { playMoments } from './Journey';
import { ErrorLine } from './ui';

/**
 * EXCO draws each road from the hotel by dropping dots along it, in order.
 * The trail runs hotel waypoint → dots → destination waypoint, and trips back
 * to the hotel play the same road in reverse.
 */
export function RouteEditor({ pin, toggle }: { pin: string; toggle: ReactNode }) {
  const { markers } = useMapMarkers();
  const { routes, setRoutes, error: loadError } = useMapRoutes();
  const [key, setKey] = useState<RouteKey>('museum');
  const [draft, setDraft] = useState<Point[] | null>(null);
  const [status, setStatus] = useState<string | null>(null);
  const { busy, error, run } = useAction();
  const mapRef = useRef<L.Map | null>(null);
  const saved = routes[key] ?? [];
  const points = draft ?? saved;
  const dirty = draft !== null;
  const nameOf = (k: RouteKey | 'hotel') => markers.find((m) => m.place === k)?.name ?? k;
  const hotel = markers.find((m) => m.place === 'hotel');
  const dest = markers.find((m) => m.place === key);

  const change = (next: Point[]) => {
    setDraft(next);
    setStatus(null);
  };

  const pick = (k: RouteKey) => {
    if (dirty && !confirm('Discard the unsaved changes to this route?')) return;
    setDraft(null);
    setKey(k);
    setStatus(null);
  };

  const save = async () => {
    const ok = await run(async () => (await api.excoSaveRoute(pin, key, points), true));
    if (ok) {
      setRoutes((r) => ({ ...r, [key]: points }));
      setDraft(null);
      setStatus(`Saved the road to ${nameOf(key)}`);
    }
  };

  const preview = () => {
    if (!hotel || !dest) return;
    playMoments([{ kind: 'trip', from: 'hotel', to: key, points: [[hotel.x, hotel.y], ...points, [dest.x, dest.y]] }]);
  };

  return (
    <div className="map-page">
      <MonadMap markers={markers} here={[]} selectedId={dest?.id ?? null} onPick={() => {}} mapRef={mapRef} labels />
      <RouteLayer mapRef={mapRef} points={points} from={hotel} to={dest} onChange={change} />
      <header className="map-edit-bar">
        <Link className="btn btn-ghost btn-sm" to="/admin">← Admin</Link>
        {toggle}
        <span className="map-edit-title" />
      </header>
      <div className="map-edit-status" aria-live="polite">
        {error ? (
          <ErrorLine error={error} />
        ) : loadError ? (
          <span className="error">Couldn’t load routes ({loadError}). Apply the acts_and_routes migration.</span>
        ) : (
          <span>{busy ? 'Saving…' : status ?? 'Tap the map to add the next dot. Drag a dot to move it, tap it to remove it.'}</span>
        )}
      </div>
      <div className="map-edit-panel form">
        <label>
          Road from {nameOf('hotel')} to
          <select value={key} onChange={(e) => pick(e.target.value as RouteKey)}>
            {ROUTE_KEYS.map((k) => (
              <option key={k} value={k}>{nameOf(k)}{routes[k]?.length ? '' : ' · not drawn yet'}</option>
            ))}
          </select>
        </label>
        <p className="muted">
          {points.length} dot{points.length === 1 ? '' : 's'}{dirty ? ' · unsaved' : ''}. The road back plays this one in reverse.
          {key === 'museum' && ' Museum / Library travels to the Museum.'}
        </p>
        <div className="btn-row">
          <button className="btn btn-primary" disabled={busy || !dirty} onClick={save}>Save</button>
          <button className="btn" disabled={!hotel || !dest} onClick={preview}>Preview</button>
          <button className="btn btn-ghost" disabled={!points.length} onClick={() => change(points.slice(0, -1))}>Undo dot</button>
          <button className="btn btn-ghost" disabled={!dirty} onClick={() => { setDraft(null); setStatus(null); }}>Revert</button>
          <button className="btn btn-danger" disabled={!points.length} onClick={() => confirm('Remove every dot on this road?') && change([])}>Clear</button>
        </div>
      </div>
    </div>
  );
}

/** The road being edited: a dashed line through numbered, draggable dots. Tapping the map adds a dot. */
function RouteLayer({
  mapRef,
  points,
  from,
  to,
  onChange,
}: {
  mapRef: RefObject<L.Map | null>;
  points: Point[];
  from?: MapMarker;
  to?: MapMarker;
  onChange: (p: Point[]) => void;
}) {
  const latest = useRef({ points, onChange });
  latest.current = { points, onChange };

  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    const add = (e: L.LeafletMouseEvent) => {
      const p = fromLatLng(e.latlng);
      latest.current.onChange([...latest.current.points, [Math.round(p.x), Math.round(p.y)]]);
    };
    map.on('click', add);
    return () => {
      map.off('click', add);
    };
  }, [mapRef]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    const layer = L.layerGroup().addTo(map);
    const ends = [from && [from.x, from.y], ...points, to && [to.x, to.y]].filter(Boolean) as Point[];
    const line = L.polyline(ends.map(([x, y]) => toLatLng({ x, y })), {
      color: '#a3212b',
      weight: 4,
      dashArray: '2 10',
      lineCap: 'round',
      interactive: false,
    }).addTo(layer);
    points.forEach(([x, y], i) => {
      L.marker(toLatLng({ x, y }), {
        draggable: true,
        icon: L.divIcon({ className: 'route-dot-wrap', iconSize: [0, 0], html: `<span class="route-dot">${i + 1}</span>` }),
        zIndexOffset: 2000,
      })
        .on('drag', (e) => {
          // Move the line with the dot while dragging; the drop saves it to the draft.
          const ll = (e.target as L.Marker).getLatLng();
          const lls = line.getLatLngs() as L.LatLng[];
          lls[i + (from ? 1 : 0)] = ll;
          line.setLatLngs(lls);
        })
        .on('dragend', (e) => {
          const p = fromLatLng((e.target as L.Marker).getLatLng());
          const next = [...latest.current.points];
          next[i] = [Math.round(p.x), Math.round(p.y)];
          latest.current.onChange(next);
        })
        .on('click', () => latest.current.onChange(latest.current.points.filter((_, j) => j !== i)))
        .addTo(layer);
    });
    return () => {
      layer.remove();
    };
  }, [mapRef, points, from, to]);

  return null;
}
