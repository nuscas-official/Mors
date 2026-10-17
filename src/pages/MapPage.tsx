import { useEffect, useLayoutEffect, useRef, useState, type PointerEvent as ReactPointerEvent } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import type L from 'leaflet';
import { seat as readSeat } from '../lib/device';
import { useGroupBundle } from '../lib/hooks';
import { assetUrl, markerKind, placesForGroup, useMapMarkers, type MapMarker, type PlaceKey } from '../lib/places';
import { aboveSheet, MonadMap } from '../components/MonadMap';

/**
 * The public map of Monad on its own page (e.g. from a QR code). Players in a game
 * open the same map over their game screen instead (see Play).
 * "You are here" follows this phone's group live; `?here=<place>` overrides it for testing.
 */
export function MapPage() {
  const [params] = useSearchParams();
  const override = params.get('here');
  const seat = readSeat();
  const nav = useNavigate();
  const [live, setLive] = useState<PlaceKey[]>([]);
  const here = override ? (override.split(',') as PlaceKey[]) : live;
  return (
    <>
      {seat && !override && <FollowGroup groupId={seat.groupId} onPlaces={setLive} />}
      <CityMap here={here} onBack={seat ? () => nav('/play') : undefined} />
    </>
  );
}

// Opening: a line is drawn across the middle of the card (SEAM_MS), the card splits along it into two
// halves that slide apart like doors over the map beneath, riding the edges of the opening until it fills
// the screen (SPLIT_MS). Closing plays it backwards: the halves slide back in and meet at the line.
const SEAM_MS = 110;
const SPLIT_MS = 340;
const reducedMotion = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;

/** A clip that shows only the given box (0 high = a line), so the full-screen map looks like it is that box. */
const clipBox = (top: number, right: number, bottom: number, left: number, round: number) =>
  `inset(${top}px ${window.innerWidth - right}px ${window.innerHeight - bottom}px ${left}px round ${round}px)`;
const FULL = 'inset(0px 0px 0px 0px round 0px)';

/**
 * The three stages of the split, from the line through the card to the whole screen.
 * Each stage eases on its own, so the parting inside the card gets its moment.
 */
function splitFrames(r: DOMRect, closing = false): Keyframe[] {
  const mid = r.top + r.height / 2;
  const line = clipBox(mid, r.right, mid, r.left, 0);
  const card = clipBox(r.top, r.right, r.bottom, r.left, 8);
  return closing
    ? [
        { clipPath: FULL, offset: 0, easing: 'cubic-bezier(.5, 0, .7, .4)' },
        { clipPath: card, offset: 0.55, easing: 'cubic-bezier(.4, 0, .8, .6)' },
        { clipPath: line, offset: 1 },
      ]
    : [
        { clipPath: line, offset: 0, easing: 'cubic-bezier(.3, .6, .4, 1)' },
        { clipPath: card, offset: 0.45, easing: 'cubic-bezier(.5, 0, .2, 1)' },
        { clipPath: FULL, offset: 1 },
      ];
}

/** The halves move with the opening's top and bottom edges: card height first, then off the screen. */
function doorFrames(r: DOMRect, closing = false): [Keyframe[], Keyframe[]] {
  const half = r.height / 2;
  const mid = r.top + half;
  const stops = closing ? [0, 0.55, 1] : [0, 0.45, 1];
  const easings = closing
    ? ['cubic-bezier(.5, 0, .7, .4)', 'cubic-bezier(.4, 0, .8, .6)']
    : ['cubic-bezier(.3, .6, .4, 1)', 'cubic-bezier(.5, 0, .2, 1)'];
  const frames = (moves: number[]) => {
    const ys = closing ? [...moves].reverse() : moves;
    return ys.map((y, i) => ({ transform: `translateY(${y}px)`, offset: stops[i], easing: easings[i] }));
  };
  return [frames([0, -half, -mid]), frames([0, half, window.innerHeight - mid])];
}

/** Two copies of the card, cut along its middle, laid exactly over it. */
function makeDoors(card: HTMLElement, r: DOMRect): HTMLElement[] {
  const half = r.height / 2;
  return [true, false].map((upper) => {
    const door = document.createElement('div');
    door.className = 'map-door';
    door.setAttribute('aria-hidden', 'true');
    Object.assign(door.style, { left: `${r.left}px`, top: `${upper ? r.top : r.top + half}px`, width: `${r.width}px`, height: `${half}px` });
    const face = card.cloneNode(true) as HTMLElement;
    face.removeAttribute('href');
    face.tabIndex = -1;
    Object.assign(face.style, { position: 'absolute', left: '0', top: upper ? '0' : `${-half}px`, width: `${r.width}px`, height: `${r.height}px`, margin: '0' });
    door.appendChild(face);
    document.body.appendChild(door);
    return door;
  });
}

/**
 * The map itself. With `origin`, it splits out of that element on open and, once
 * `closing` is set, folds back into it before calling `onClosed`.
 */
export function CityMap({
  here,
  onBack,
  origin,
  closing = false,
  onClosed,
}: {
  here: PlaceKey[];
  onBack?: () => void;
  origin?: () => HTMLElement | null;
  closing?: boolean;
  onClosed?: () => void;
}) {
  const { markers } = useMapMarkers();
  const [selected, setSelected] = useState<MapMarker | null>(null);
  const [expanded, setExpanded] = useState(false);
  const mapRef = useRef<L.Map | null>(null);
  const page = useRef<HTMLDivElement>(null);
  const seam = useRef<HTMLDivElement>(null);
  const animated = !!origin && !reducedMotion();

  /** Lay the seam across the middle of the card, as it is right now. */
  const placeSeam = (r: DOMRect) => {
    const el = seam.current!;
    el.style.top = `${r.top + r.height / 2 - 1}px`;
    el.style.left = `${r.left + 12}px`;
    el.style.width = `${r.width - 24}px`;
  };

  useLayoutEffect(() => {
    const card = animated ? origin!() : null;
    if (!card) return;
    const r = card.getBoundingClientRect();
    placeSeam(r);
    const doors = makeDoors(card, r);
    const [upper, lower] = doorFrames(r);
    const timing: KeyframeAnimationOptions = { duration: SPLIT_MS, delay: SEAM_MS, fill: 'both' };
    const slides = [doors[0].animate(upper, timing), doors[1].animate(lower, timing)];
    const clear = () => doors.forEach((d) => d.remove());
    slides[1].onfinish = clear;
    const backstop = window.setTimeout(clear, SEAM_MS + SPLIT_MS + 200);
    const line = seam.current!.animate(
      [
        { transform: 'scaleX(0)', opacity: 1 },
        { transform: 'scaleX(1)', opacity: 1, offset: SEAM_MS / (SEAM_MS + 120) },
        { transform: 'scaleX(1)', opacity: 0 },
      ],
      { duration: SEAM_MS + 120, easing: 'ease-out', fill: 'forwards' },
    );
    const split = page.current!.animate(splitFrames(r), { duration: SPLIT_MS, delay: SEAM_MS, fill: 'backwards' });
    return () => {
      window.clearTimeout(backstop);
      line.cancel();
      split.cancel();
      slides.forEach((a) => a.cancel());
      clear();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (!closing) return;
    const card = animated ? origin!() : null;
    if (!card) return onClosed?.();
    const r = card.getBoundingClientRect();
    placeSeam(r);
    const fold = page.current!.animate(splitFrames(r, true), { duration: SPLIT_MS, fill: 'forwards' });
    const doors = makeDoors(card, r);
    const [upper, lower] = doorFrames(r, true);
    const slides = [doors[0].animate(upper, { duration: SPLIT_MS, fill: 'both' }), doors[1].animate(lower, { duration: SPLIT_MS, fill: 'both' })];
    const line = seam.current!.animate(
      [
        { transform: 'scaleX(1)', opacity: 0 },
        { transform: 'scaleX(1)', opacity: 1, offset: 0.35 },
        { transform: 'scaleX(0)', opacity: 1 },
      ],
      { duration: SEAM_MS + 120, delay: SPLIT_MS - 60, easing: 'ease-in', fill: 'both' },
    );
    // Animations only finish while the page is drawing; a backgrounded tab still has to close.
    let done = false;
    const finish = () => {
      if (done) return;
      done = true;
      doors.forEach((d) => d.remove());
      onClosed?.();
    };
    line.onfinish = finish;
    const backstop = window.setTimeout(finish, SPLIT_MS + SEAM_MS + 200);
    return () => {
      done = true;
      window.clearTimeout(backstop);
      fold.cancel();
      line.cancel();
      slides.forEach((a) => a.cancel());
      doors.forEach((d) => d.remove());
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [closing]);

  const open = (m: MapMarker | null) => {
    setSelected(m);
    setExpanded(false);
  };
  const hereMarker = markers.find((m) => m.place && here.includes(m.place));

  return (
    <>
      {animated && <div className="map-seam" ref={seam} aria-hidden />}
      <div className="map-page" ref={page}>
        <MonadMap
          markers={markers}
          here={here}
          selectedId={selected?.id ?? null}
          onPick={open}
          mapRef={mapRef}
          labels
          flyInAfter={animated ? SEAM_MS + SPLIT_MS : reducedMotion() ? undefined : 0}
        />
        <header className="map-title">
          {onBack && <button className="map-back" onClick={onBack} aria-label="Back to the game">‹</button>}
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
    </>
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
