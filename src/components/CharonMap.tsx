import { useRef, useState } from 'react';
import type L from 'leaflet';
import { useMapMarkers } from '../lib/places';
import { MonadMap } from './MonadMap';

/**
 * The city map as a ballot: only game locations are shown, tapping one selects it,
 * and "Choose" hands it back. Leaflet loads with this component, so load it lazily.
 */
export function CharonMap({ choice, onChoose, onClose }: { choice: string | null; onChoose: (id: string) => void; onClose: () => void }) {
  const { markers } = useMapMarkers();
  const places = markers.filter((m) => m.place);
  const [sel, setSel] = useState<string | null>(choice);
  const mapRef = useRef<L.Map | null>(null);
  const picked = places.find((m) => m.id === sel);

  return (
    <div className="map-page">
      <MonadMap markers={places} here={[]} selectedId={sel} onPick={(m) => m && setSel(m.id)} mapRef={mapRef} labels />
      <header className="map-title">
        <button className="map-back" onClick={onClose} aria-label="Back to the ballot">‹</button>
        <span>
          <span className="map-title-name">Charon</span>
          <span className="map-title-sub">Where is he hiding?</span>
        </span>
      </header>
      <div className="charon-bar">
        <p>{picked ? <><small>Charon is at</small><strong>{picked.name}</strong></> : <strong>Tap a place on the map</strong>}</p>
        <button className="btn btn-primary" disabled={!picked} onClick={() => { onChoose(picked!.id); onClose(); }}>
          Choose
        </button>
      </div>
    </div>
  );
}
