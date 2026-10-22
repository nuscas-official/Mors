import { useRef, useState, type FormEvent, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import type L from 'leaflet';
import { api } from '../lib/api';
import { excoPin } from '../lib/device';
import { useAction } from '../lib/hooks';
import { assetUrl, markerKind, useMapMarkers, type MapMarker } from '../lib/places';
import { fromLatLng, MonadMap } from '../components/MonadMap';
import { Back, ErrorLine } from '../components/ui';
import { RouteEditor } from '../components/RouteEditor';

/**
 * EXCO's marker editor for the public map. Drag a waypoint to move it (saved on drop),
 * tap one to edit its text and illustration. Game locations can't be deleted, because
 * "you are here" depends on them; extra points of interest can.
 */
export function MapEditor() {
  const pin = excoPin();
  if (!pin) {
    return (
      <>
        <Back to="/">Home</Back>
        <h1>Map markers</h1>
        <p>Unlock the <Link to="/admin">admin dashboard</Link> first.</p>
      </>
    );
  }
  return <ModeSwitch pin={pin} />;
}

/** Markers and routes share the page; one is edited at a time, so taps on the map mean one thing. */
function ModeSwitch({ pin }: { pin: string }) {
  const [mode, setMode] = useState<'markers' | 'routes'>('markers');
  const toggle = (
    <div className="seg" role="tablist">
      <button role="tab" aria-selected={mode === 'markers'} className={mode === 'markers' ? 'is-on' : ''} onClick={() => setMode('markers')}>Markers</button>
      <button role="tab" aria-selected={mode === 'routes'} className={mode === 'routes' ? 'is-on' : ''} onClick={() => setMode('routes')}>Routes</button>
    </div>
  );
  return mode === 'markers' ? <Editor pin={pin} toggle={toggle} /> : <RouteEditor pin={pin} toggle={toggle} />;
}

function Editor({ pin, toggle }: { pin: string; toggle: ReactNode }) {
  const { markers, setMarkers, error: loadError, reload } = useMapMarkers();
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [status, setStatus] = useState<string | null>(null);
  const { busy, error, run } = useAction();
  const mapRef = useRef<L.Map | null>(null);
  const selected = markers.find((m) => m.id === selectedId) ?? null;

  const save = async (m: Parameters<typeof api.excoSaveMarker>[1], note: string) => {
    const id = await run(() => api.excoSaveMarker(pin, m));
    if (id) {
      setStatus(note);
      await reload();
    }
    return id;
  };

  const moved = (m: MapMarker, x: number, y: number) => {
    const next = { ...m, x, y };
    setMarkers((ms) => ms.map((q) => (q.id === m.id ? next : q)));
    setSelectedId(m.id);
    save(next, `Moved ${m.name}`);
  };

  const add = async () => {
    const map = mapRef.current;
    const centre = map ? fromLatLng(map.getCenter()) : { x: 2000, y: 1400 };
    const id = await save({ id: null, name: 'New marker', blurb: '', image: null, ...centre }, 'Added a marker');
    if (id) setSelectedId(id);
  };

  const remove = async (m: MapMarker) => {
    if (!confirm(`Delete “${m.name}” from the map?`)) return;
    const ok = await run(async () => (await api.excoDeleteMarker(pin, m.id), true));
    if (ok) {
      setSelectedId(null);
      setStatus(`Deleted ${m.name}`);
      await reload();
    }
  };

  return (
    <div className="map-page">
      <MonadMap
        markers={markers}
        here={[]}
        selectedId={selectedId}
        onPick={(m) => setSelectedId(m?.id ?? null)}
        mapRef={mapRef}
        labels
        editable
        onMove={moved}
      />
      <header className="map-edit-bar">
        <Link className="btn btn-ghost btn-sm" to="/admin">← Admin</Link>
        {toggle}
        <span className="map-edit-title" />
        <button className="btn btn-sm btn-primary" onClick={add} disabled={busy}>+ Add marker</button>
      </header>
      <div className="map-edit-status" aria-live="polite">
        {error ? (
          <ErrorLine error={error} />
        ) : loadError ? (
          <span className="error">Couldn’t load markers ({loadError}). Showing defaults; apply the map_markers migration.</span>
        ) : (
          <span>{busy ? 'Saving…' : status ?? 'Drag a waypoint to move it. Tap one to edit it.'}</span>
        )}
      </div>
      {selected && (
        <MarkerForm
          key={selected.id}
          marker={selected}
          busy={busy}
          onSave={(m) => save(m, `Saved ${m.name}`)}
          onDelete={selected.place ? undefined : () => remove(selected)}
          onClose={() => setSelectedId(null)}
        />
      )}
    </div>
  );
}

function MarkerForm({
  marker,
  busy,
  onSave,
  onDelete,
  onClose,
}: {
  marker: MapMarker;
  busy: boolean;
  onSave: (m: MapMarker) => void;
  onDelete?: () => void;
  onClose: () => void;
}) {
  const [image, setImage] = useState(marker.image ?? '');
  const submit = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    onSave({ ...marker, name: String(f.get('name')), blurb: String(f.get('blurb')), image: image.trim() || null });
  };
  return (
    <form className="map-edit-panel form" onSubmit={submit}>
      <div className="row-between">
        <p className="chip">{marker.place ? `Game location · ${markerKind(marker)}` : 'Point of interest'}</p>
        <button type="button" className="map-sheet-x" aria-label="Close" onClick={onClose}>×</button>
      </div>
      <label>Name<input name="name" defaultValue={marker.name} required maxLength={60} /></label>
      <label>
        Description
        <textarea name="blurb" defaultValue={marker.blurb} rows={4} placeholder="Shown when players open this place. Keep it spoiler-free." />
      </label>
      <label>
        Illustration
        <input value={image} onChange={(e) => setImage(e.target.value)} placeholder="map/casino.webp (a file in public/)" />
      </label>
      {image.trim() && <img className="map-edit-art" src={assetUrl(image.trim())} alt="" />}
      <p className="muted">Position {Math.round(marker.x)}, {Math.round(marker.y)} · drag the waypoint to move it</p>
      <div className="btn-row">
        <button className="btn btn-primary" disabled={busy}>Save</button>
        {onDelete && <button type="button" className="btn btn-danger" disabled={busy} onClick={onDelete}>Delete</button>}
      </div>
      {!onDelete && <p className="muted">Game locations can be moved and edited, not deleted: “you are here” relies on them.</p>}
    </form>
  );
}
