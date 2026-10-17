import { useEffect, useRef, useState, type PointerEvent as ReactPointerEvent, type RefObject } from 'react';
import { useSearchParams } from 'react-router-dom';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import { seat as readSeat } from '../lib/device';
import { useGroupBundle } from '../lib/hooks';
import { MAP_IMAGE, MAP_SIZE, PLACES, placeForGroup, type Place, type PlaceId } from '../lib/places';

/**
 * The public map of Monad. Pinch to zoom, drag to pan, tap a place for its sheet.
 * "You are here" follows this phone's group live; `?here=<place id>` overrides it for testing.
 */
export function MapPage() {
  const [params] = useSearchParams();
  const override = params.get('here') as PlaceId | null;
  const seat = readSeat();
  const [live, setLive] = useState<PlaceId | null>(null);
  const here = override ?? live;

  const [selected, setSelected] = useState<Place | null>(null);
  const [expanded, setExpanded] = useState(false);
  const mapRef = useRef<L.Map | null>(null);

  const open = (p: Place | null) => {
    setSelected(p);
    setExpanded(false);
  };

  return (
    <div className="map-page">
      {seat && !override && <FollowGroup groupId={seat.groupId} onPlace={setLive} />}
      <MonadMap here={here} selected={selected?.id ?? null} onPick={open} mapRef={mapRef} />
      <header className="map-title">
        <span className="map-title-name">Monad</span>
        <span className="map-title-sub">City map</span>
      </header>
      {here && (
        <button
          className="map-here-btn"
          aria-label="Show where I am"
          onClick={() => {
            const p = PLACES.find((q) => q.id === here)!;
            mapRef.current?.panTo(aboveSheet(mapRef.current, p), { animate: true });
            open(p);
          }}
        >
          ◎
        </button>
      )}
      <Sheet
        place={selected}
        isHere={selected?.id === here}
        expanded={expanded}
        setExpanded={setExpanded}
        onClose={() => setSelected(null)}
      />
    </div>
  );
}

/** Reports where this phone's group is, live, for the "you are here" marker. */
function FollowGroup({ groupId, onPlace }: { groupId: string; onPlace: (p: PlaceId | null) => void }) {
  const { data } = useGroupBundle(groupId);
  const place = data && data.group.id === groupId ? placeForGroup(data.group) : null;
  useEffect(() => onPlace(place), [place, onPlace]);
  return null;
}

const toLatLng = (p: { x: number; y: number }) => L.latLng(MAP_SIZE.height - p.y, p.x);

/** Centre for a place so its pin sits above the collapsed sheet, not under it. */
const aboveSheet = (map: L.Map, p: Place) => map.unproject(map.project(toLatLng(p)).add([0, 66]));

function MonadMap({
  here,
  selected,
  onPick,
  mapRef,
}: {
  here: PlaceId | null;
  selected: PlaceId | null;
  onPick: (p: Place | null) => void;
  mapRef: RefObject<L.Map | null>;
}) {
  const el = useRef<HTMLDivElement>(null);
  const markers = useRef(new Map<PlaceId, L.Marker>());
  const pick = useRef(onPick);
  pick.current = onPick;
  const hereRef = useRef(here);
  hereRef.current = here;
  const centred = useRef(false);

  useEffect(() => {
    const bounds = L.latLngBounds([0, 0], [MAP_SIZE.height, MAP_SIZE.width]);
    const map = L.map(el.current!, {
      crs: L.CRS.Simple,
      zoomSnap: 0.25,
      zoomControl: false,
      attributionControl: false,
      maxBounds: bounds.pad(0.15),
      maxBoundsViscosity: 0.9,
    });
    L.imageOverlay(MAP_IMAGE, bounds).addTo(map);
    // Fill the screen height on a portrait phone, so it opens like a zoomed-in map, not a thumbnail.
    const fit = () => {
      const size = map.getSize();
      const zoom = Math.log2(size.y / MAP_SIZE.height);
      map.setMinZoom(Math.log2(Math.min(size.x / MAP_SIZE.width, size.y / MAP_SIZE.height)) - 0.25);
      map.setMaxZoom(zoom + 2.5);
      return zoom;
    };
    // Open on "you are here" if it's already known, else the hotel side of town.
    const opening = () => {
      const start = PLACES.find((p) => p.id === (hereRef.current ?? 'hotel'))!;
      return hereRef.current ? toLatLng(start) : toLatLng({ x: start.x + 170, y: MAP_SIZE.height / 2 });
    };
    map.setView(opening(), fit());
    centred.current = !!hereRef.current;
    // Until someone touches the map, a resize or rotation re-fits the opening view.
    let moved = false;
    const touch = () => (moved = true);
    el.current!.addEventListener('pointerdown', touch);
    el.current!.addEventListener('wheel', touch);
    map.on('resize', () => {
      const zoom = fit();
      if (!moved) map.setView(opening(), zoom, { animate: false });
    });

    for (const p of PLACES) {
      const m = L.marker(toLatLng(p), { icon: pinIcon(p, false, false), keyboard: true, title: p.name })
        .on('click', () => {
          map.panTo(aboveSheet(map, p), { animate: true });
          pick.current(p);
        })
        .addTo(map);
      markers.current.set(p.id, m);
    }
    map.on('click', () => pick.current(null));
    mapRef.current = map;
    return () => {
      map.remove();
      markers.current.clear();
      mapRef.current = null;
    };
  }, [mapRef]);

  // A live location that arrives after the map opened: jump there once.
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !here || centred.current) return;
    centred.current = true;
    map.setView(toLatLng(PLACES.find((p) => p.id === here)!), map.getZoom(), { animate: false });
  }, [here, mapRef]);

  useEffect(() => {
    for (const p of PLACES) {
      const m = markers.current.get(p.id);
      m?.setIcon(pinIcon(p, p.id === here, p.id === selected));
      m?.setZIndexOffset(p.id === selected ? 1000 : p.id === here ? 500 : 0);
    }
  }, [here, selected]);

  return <div ref={el} className="map-canvas" />;
}

function pinIcon(p: Place, isHere: boolean, isSelected: boolean) {
  const cls = ['map-pin', `map-pin--${p.id}`, isHere && 'is-here', isSelected && 'is-selected'].filter(Boolean).join(' ');
  return L.divIcon({
    className: 'map-pin-wrap',
    iconSize: [0, 0],
    html: `<div class="${cls}">
      ${isHere ? '<span class="map-here"><span class="map-here-dot"></span>You are here</span>' : ''}
      <span class="map-pin-dot"></span>
      <span class="map-pin-label">${p.name}</span>
    </div>`,
  });
}

/** Google Maps style: a short card when a place is tapped, dragged up for the full entry. */
function Sheet({
  place,
  isHere,
  expanded,
  setExpanded,
  onClose,
}: {
  place: Place | null;
  isHere: boolean;
  expanded: boolean;
  setExpanded: (v: boolean) => void;
  onClose: () => void;
}) {
  const [drag, setDrag] = useState<number | null>(null);
  const start = useRef<{ y: number; t: number } | null>(null);
  const shown = useRef<Place | null>(null);
  if (place) shown.current = place;
  const p = place ?? shown.current;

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
      className={`map-sheet${place ? ' is-open' : ''}${expanded ? ' is-expanded' : ''}`}
      style={style}
      aria-hidden={!place}
    >
      <div className="map-sheet-grip" onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up}>
        <span />
      </div>
      {p && (
        <div className="map-sheet-body">
          <div className="map-sheet-head" onClick={() => !expanded && setExpanded(true)}>
            <div>
              <h2>{p.name}</h2>
              <p className="muted">
                {p.kind}
                {isHere && <span className="map-sheet-here"> · You are here</span>}
              </p>
            </div>
            <button className="map-sheet-x" aria-label="Close" onClick={(e) => (e.stopPropagation(), onClose())}>
              ×
            </button>
          </div>
          <div className="map-sheet-art">
            {p.image ? <img src={p.image} alt="" /> : <span>Illustration coming soon</span>}
          </div>
          <p>{p.blurb}</p>
          <p className="muted">{p.blurb}</p>
        </div>
      )}
    </section>
  );
}
