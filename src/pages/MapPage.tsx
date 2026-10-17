import { useEffect, useRef, useState, type PointerEvent as ReactPointerEvent } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import type L from 'leaflet';
import { seat as readSeat } from '../lib/device';
import { useGroupBundle } from '../lib/hooks';
import { assetUrl, markerKind, placesForGroup, useMapMarkers, type MapMarker, type PlaceKey } from '../lib/places';
import { aboveSheet, MonadMap } from '../components/MonadMap';

/**
 * The public map of Monad. Pinch to zoom, drag to pan, tap a waypoint for its sheet.
 * "You are here" follows this phone's group live; `?here=<place>` overrides it for testing.
 */
export function MapPage() {
  const [params] = useSearchParams();
  const override = params.get('here');
  const seat = readSeat();
  const [live, setLive] = useState<PlaceKey[]>([]);
  const here = override ? (override.split(',') as PlaceKey[]) : live;
  const { markers } = useMapMarkers();

  const [selected, setSelected] = useState<MapMarker | null>(null);
  const [expanded, setExpanded] = useState(false);
  const mapRef = useRef<L.Map | null>(null);

  const open = (m: MapMarker | null) => {
    setSelected(m);
    setExpanded(false);
  };
  const hereMarker = markers.find((m) => m.place && here.includes(m.place));

  return (
    <div className="map-page">
      {seat && !override && <FollowGroup groupId={seat.groupId} onPlaces={setLive} />}
      <MonadMap markers={markers} here={here} selectedId={selected?.id ?? null} onPick={open} mapRef={mapRef} labels />
      <header className="map-title">
        {seat && <Link className="map-back" to="/play" aria-label="Back to the game">‹</Link>}
        <span>
          <span className="map-title-name">Monad</span>
          <span className="map-title-sub">City map</span>
        </span>
      </header>
      {hereMarker && (
        <button
          className="map-here-btn"
          aria-label="Show where I am"
          onClick={() => {
            mapRef.current?.panTo(aboveSheet(mapRef.current, hereMarker), { animate: true });
            open(hereMarker);
          }}
        >
          ◎
        </button>
      )}
      <Sheet
        marker={selected}
        isHere={!!selected?.place && here.includes(selected.place)}
        expanded={expanded}
        setExpanded={setExpanded}
        onClose={() => setSelected(null)}
      />
    </div>
  );
}

/** Reports where this phone's group is, live, for the "you are here" marker. */
function FollowGroup({ groupId, onPlaces }: { groupId: string; onPlaces: (p: PlaceKey[]) => void }) {
  const { data } = useGroupBundle(groupId);
  const places = data && data.group.id === groupId ? placesForGroup(data.group).join(',') : '';
  useEffect(() => onPlaces(places ? (places.split(',') as PlaceKey[]) : []), [places, onPlaces]);
  return null;
}

/** Google Maps style: a short card when a place is tapped, dragged up for the full entry. */
function Sheet({
  marker,
  isHere,
  expanded,
  setExpanded,
  onClose,
}: {
  marker: MapMarker | null;
  isHere: boolean;
  expanded: boolean;
  setExpanded: (v: boolean) => void;
  onClose: () => void;
}) {
  const [drag, setDrag] = useState<number | null>(null);
  const start = useRef<{ y: number; t: number } | null>(null);
  const shown = useRef<MapMarker | null>(null);
  if (marker) shown.current = marker;
  const m = marker ?? shown.current;

  const down = (e: ReactPointerEvent) => {
    start.current = { y: e.clientY, t: Date.now() };
    (e.target as Element).setPointerCapture(e.pointerId);
  };
  const move = (e: ReactPointerEvent) => {
    if (start.current) setDrag(e.clientY - start.current.y);
  };
  const up = (e: ReactPointerEvent) => {
    if (!start.current) return;
    const dy = e.clientY - start.current.y;
    const fast = Math.abs(dy) / Math.max(1, Date.now() - start.current.t) > 0.5;
    start.current = null;
    setDrag(null);
    if (Math.abs(dy) < 6) return setExpanded(!expanded); // a tap on the handle toggles
    if (dy < -60 || (fast && dy < 0)) setExpanded(true);
    else if (dy > 60 || (fast && dy > 0)) expanded ? setExpanded(false) : onClose();
  };

  const style = drag !== null ? { transform: `translateY(calc(var(--sheet-y) + ${drag}px))`, transition: 'none' } : undefined;
  return (
    <section
      className={`map-sheet${marker ? ' is-open' : ''}${expanded ? ' is-expanded' : ''}`}
      style={style}
      aria-hidden={!marker}
    >
      <div className="map-sheet-grip" onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up}>
        <span />
      </div>
      {m && (
        <div className="map-sheet-body">
          <div className="map-sheet-head" onClick={() => !expanded && setExpanded(true)}>
            <div>
              <h2>{m.name}</h2>
              <p className="muted">
                {markerKind(m)}
                {isHere && <span className="map-sheet-here"> · You are here</span>}
              </p>
            </div>
            <button className="map-sheet-x" aria-label="Close" onClick={(e) => (e.stopPropagation(), onClose())}>
              ×
            </button>
          </div>
          <div className="map-sheet-art">
            {m.image ? <img src={assetUrl(m.image)} alt="" /> : <span>Illustration coming soon</span>}
          </div>
          {m.blurb ? m.blurb.split(/\n{2,}/).map((para, i) => <p key={i}>{para}</p>) : <p className="muted">More about this place soon.</p>}
        </div>
      )}
    </section>
  );
}
