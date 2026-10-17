import { useEffect, useRef, type RefObject } from 'react';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import { MAP_IMAGE, MAP_SIZE, WAYPOINT_IMAGE, type MapMarker, type PlaceKey } from '../lib/places';

export const toLatLng = (p: { x: number; y: number }) => L.latLng(MAP_SIZE.height - p.y, p.x);
export const fromLatLng = (ll: L.LatLng) => ({ x: ll.lng, y: MAP_SIZE.height - ll.lat });

/** Centre for a marker so it sits above the collapsed sheet, not under it. */
export const aboveSheet = (map: L.Map, p: { x: number; y: number }) =>
  map.unproject(map.project(toLatLng(p)).add([0, 66]));

/**
 * The zoomable city map with its waypoints. Shared by the public page and the
 * admin editor, which turns on labels and dragging.
 */
export function MonadMap({
  markers,
  here,
  selectedId,
  onPick,
  mapRef,
  labels = false,
  editable = false,
  onMove,
  flyInAfter,
}: {
  markers: MapMarker[];
  here: PlaceKey[];
  selectedId: string | null;
  onPick: (m: MapMarker | null) => void;
  mapRef: RefObject<L.Map | null>;
  labels?: boolean;
  editable?: boolean;
  onMove?: (m: MapMarker, x: number, y: number) => void;
  /** Open over the whole town, then glide in to "you are here" this many ms after mounting. */
  flyInAfter?: number;
}) {
  const el = useRef<HTMLDivElement>(null);
  const layer = useRef<L.LayerGroup | null>(null);
  const pick = useRef(onPick);
  pick.current = onPick;
  const move = useRef(onMove);
  move.current = onMove;
  const markersRef = useRef(markers);
  markersRef.current = markers;
  const hereRef = useRef(here);
  hereRef.current = here;
  const centred = useRef(false);
  const moved = useRef(false);
  const mountedAt = useRef(0);

  /** Where "you are here" points, else the hotel. */
  const focus = () => {
    const ms = markersRef.current;
    return ms.find((m) => m.place && hereRef.current.includes(m.place)) ?? ms.find((m) => m.place === 'hotel') ?? ms[0];
  };

  useEffect(() => {
    const bounds = L.latLngBounds([0, 0], [MAP_SIZE.height, MAP_SIZE.width]);
    const map = L.map(el.current!, {
      crs: L.CRS.Simple,
      zoomSnap: 0.25,
      zoomControl: false,
      attributionControl: false,
      // Nothing exists past the drawn edges: no panning off them, no zooming out past them.
      maxBounds: bounds,
      maxBoundsViscosity: 1,
      bounceAtZoomLimits: false,
    });
    L.imageOverlay(MAP_IMAGE, bounds).addTo(map);
    // The furthest out you can zoom is where the map still covers the whole screen.
    // Rounded up to the zoom step, so a snapped zoom never shows a sliver past the edge.
    // Zooming in stops a little past one image pixel per screen pixel, before the art turns to mush.
    const fit = () => {
      const size = map.getSize();
      const cover = Math.log2(Math.max(size.x / MAP_SIZE.width, size.y / MAP_SIZE.height));
      const zoom = Math.ceil(cover * 4) / 4;
      map.setMinZoom(zoom);
      map.setMaxZoom(Math.max(zoom + 1, 0.5));
      return zoom;
    };
    const opening = () => toLatLng(focus() ?? { x: MAP_SIZE.width / 2, y: MAP_SIZE.height / 2 });
    mountedAt.current = performance.now();
    moved.current = false;
    if (flyInAfter === undefined) {
      map.setView(opening(), fit());
      centred.current = hereRef.current.length > 0;
    } else {
      // The whole town first; the effect below glides in once "you are here" is known.
      map.setView(toLatLng({ x: MAP_SIZE.width / 2, y: MAP_SIZE.height / 2 }), fit());
      centred.current = false;
    }
    // Until someone touches the map, a resize or rotation re-fits the opening view.
    const touch = () => (moved.current = true);
    el.current!.addEventListener('pointerdown', touch);
    el.current!.addEventListener('wheel', touch);
    map.on('resize', () => {
      const zoom = fit();
      if (!moved.current) map.setView(opening(), zoom, { animate: false });
    });
    map.on('click', () => pick.current(null));
    layer.current = L.layerGroup().addTo(map);
    mapRef.current = map;
    return () => {
      map.remove();
      layer.current = null;
      mapRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mapRef]);

  // Go to "you are here" once it's known: a glide in when flying in, otherwise a jump.
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !here.length || centred.current) return;
    centred.current = true;
    const f = focus();
    if (!f) return;
    if (flyInAfter === undefined) return void map.setView(toLatLng(f), map.getZoom(), { animate: false });
    const wait = Math.max(0, mountedAt.current + flyInAfter - performance.now());
    let fired = false;
    const t = window.setTimeout(() => {
      fired = true;
      if (moved.current) return; // they've started exploring; leave the view alone
      map.flyTo(toLatLng(f), Math.min(map.getMinZoom() + 1, map.getMaxZoom()), { duration: 0.9 });
    }, wait);
    return () => {
      window.clearTimeout(t);
      if (!fired) centred.current = false; // cancelled before it ran (e.g. StrictMode): let it try again
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [here.join(','), mapRef]);

  // Few markers, rarely changed: redraw them all whenever anything about them changes.
  useEffect(() => {
    const map = mapRef.current;
    const group = layer.current;
    if (!map || !group) return;
    group.clearLayers();
    for (const m of markers) {
      const isHere = !!m.place && here.includes(m.place);
      const isSelected = m.id === selectedId;
      L.marker(toLatLng(m), {
        icon: waypointIcon(m, isHere, isSelected, labels),
        keyboard: true,
        title: m.name,
        draggable: editable,
        autoPan: true,
        zIndexOffset: isSelected ? 1000 : isHere ? 500 : 0,
      })
        .on('click', () => {
          if (!editable) map.panTo(aboveSheet(map, m), { animate: true });
          pick.current(m);
        })
        .on('dragend', (e) => {
          const p = fromLatLng((e.target as L.Marker).getLatLng());
          move.current?.(m, p.x, p.y);
        })
        .addTo(group);
    }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [markers, here.join(','), selectedId, labels, editable, mapRef]);

  return <div ref={el} className="map-canvas" />;
}

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

function waypointIcon(m: MapMarker, isHere: boolean, isSelected: boolean, label: boolean) {
  const cls = ['map-wp', isHere && 'is-here', isSelected && 'is-selected', !m.place && 'is-extra'].filter(Boolean).join(' ');
  return L.divIcon({
    className: 'map-wp-wrap',
    iconSize: [0, 0],
    html: `<div class="${cls}">
      ${isHere ? '<span class="map-here"><span class="map-here-dot"></span>You are here</span>' : ''}
      <img class="map-wp-icon" src="${WAYPOINT_IMAGE}" alt="" draggable="false">
      ${label ? `<span class="map-wp-label">${esc(m.name)}</span>` : ''}
    </div>`,
  });
}
