import { useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import { ACTS, actOf, dayQuote, progressOf, travelPlace, tripPath, useMapRoutes, type Point, type RouteKey } from '../lib/journey';
import { assetUrl, MAP_IMAGE, MAP_SIZE, useMapMarkers, WAYPOINT_IMAGE } from '../lib/places';
import type { Group } from '../lib/types';

/**
 * Full-screen moments between parts of the event: an act's title card when a
 * group enters a new act, a day's card with its quote at the start of each
 * Act 2 room, and a dotted trail along the roads when it travels.
 *
 * Group pages report where their group is with <JourneyWatch>; <JourneyHost>,
 * mounted once at the app root, plays whatever is queued. Each phone remembers
 * how far it has seen, so a moment plays once per phone, and a phone that was
 * asleep through a change still sees it the next time Mors opens.
 */

type Place = 'hotel' | RouteKey;
export type Moment =
  | { kind: 'act'; act: 1 | 2 | 3 }
  | { kind: 'day'; day: number }
  | { kind: 'trip'; from: Place; to: Place; points?: Point[] };

// ─── Queue ──────────────────────────────────────────────────────────────────

let queue: Moment[] = [];
const listeners = new Set<() => void>();
const emit = () => listeners.forEach((l) => l());

export function playMoments(ms: Moment[]) {
  if (!ms.length) return;
  queue = [...queue, ...ms];
  emit();
}

// In development, `__mors.play([{ kind: 'act', act: 2 }])` from the console previews a moment.
if (import.meta.env.DEV) (window as unknown as { __mors: object }).__mors = { play: playMoments };

function shift() {
  queue = queue.slice(1);
  emit();
}

function useQueueHead() {
  return useSyncExternalStore(
    (l) => (listeners.add(l), () => listeners.delete(l)),
    () => queue[0] ?? null,
  );
}

// ─── Watching a group ───────────────────────────────────────────────────────

interface Seen {
  progress: number;
  act: number;
  place: Place | null;
}

const storageKey = (groupId: string) => `mors.journey.${groupId}`;

function readSeen(groupId: string): Seen | null {
  try {
    const raw = localStorage.getItem(storageKey(groupId));
    return raw ? (JSON.parse(raw) as Seen) : null;
  } catch {
    return null;
  }
}

function writeSeen(groupId: string, s: Seen) {
  try {
    localStorage.setItem(storageKey(groupId), JSON.stringify(s));
  } catch {
    // Private mode: moments may replay, which is harmless.
  }
}

/** Queues an act card, a day card and/or a trail when this phone sees its group further along than last time. */
export function JourneyWatch({ group: g }: { group: Group }) {
  const progress = progressOf(g);
  useEffect(() => {
    const now: Seen = { progress, act: actOf(g), place: travelPlace(g) };
    const before = readSeen(g.id);
    writeSeen(g.id, now);
    // A phone opening a group for the first time is already where it is: nothing to replay.
    if (!before || now.progress <= before.progress) return;
    const ms: Moment[] = [];
    if (now.act > before.act && now.act >= 1) ms.push({ kind: 'act', act: now.act as 1 | 2 | 3 });
    if (g.stage === 'room') ms.push({ kind: 'day', day: g.round });
    if (before.place && now.place && before.place !== now.place) ms.push({ kind: 'trip', from: before.place, to: now.place });
    playMoments(ms);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [g.id, progress]);
  return null;
}

// ─── Playing ────────────────────────────────────────────────────────────────

export function JourneyHost() {
  const head = useQueueHead();
  // Warm the map art as soon as a trip is coming, so it's there when the act card ends.
  useEffect(() => {
    for (const m of queue) {
      if (m.kind === 'trip') new Image().src = MAP_IMAGE;
      else if (m.kind === 'act') new Image().src = assetUrl(ACTS[m.act].image);
    }
  }, [head]);
  if (!head) return null;
  // Keyed per moment, so two trips in a row each start fresh.
  const key = JSON.stringify(head);
  if (head.kind === 'act') return <ActCardView key={key} act={head.act} onDone={shift} />;
  if (head.kind === 'day') return <DayCardView key={key} day={head.day} onDone={shift} />;
  return <TripLoader key={key} trip={head} onDone={shift} />;
}

const reducedMotion = () => window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false;

/** Calls onDone after `ms`, or on a tap; plays a short fade-out first. */
function useTimedExit(ms: number | null, onDone: () => void) {
  const [leaving, setLeaving] = useState(false);
  const done = useRef(onDone);
  done.current = onDone;
  const leave = () => setLeaving(true);
  useEffect(() => {
    if (ms === null || leaving) return;
    const t = window.setTimeout(leave, ms);
    return () => window.clearTimeout(t);
  }, [ms, leaving]);
  useEffect(() => {
    if (!leaving) return;
    const t = window.setTimeout(() => done.current(), 500);
    return () => window.clearTimeout(t);
  }, [leaving]);
  return { leaving, leave };
}

function ActCardView({ act, onDone }: { act: 1 | 2 | 3; onDone: () => void }) {
  const card = ACTS[act];
  const [art, setArt] = useState<'loading' | 'ok' | 'missing'>('loading');
  const { leaving, leave } = useTimedExit(art === 'loading' ? null : 5200, onDone);
  // Wait briefly for the art; if it never comes, show the title as text.
  useEffect(() => {
    const t = window.setTimeout(() => setArt((a) => (a === 'loading' ? 'missing' : a)), 1500);
    return () => window.clearTimeout(t);
  }, []);
  return (
    <div
      className={`act-card${leaving ? ' is-leaving' : ''}${art === 'loading' ? ' is-loading' : ''}`}
      role="dialog"
      aria-label={`${card.numeral}: ${card.title}`}
      onClick={leave}
    >
      <div className="act-card__inner">
        <span className="act-card__rule act-card__rule--l" />
        {art !== 'missing' && (
          <img
            className="act-card__art"
            src={assetUrl(card.image)}
            alt={`${card.numeral}: ${card.title}`}
            onLoad={() => setArt('ok')}
            onError={() => setArt('missing')}
            hidden={art !== 'ok'}
          />
        )}
        {art === 'missing' && (
          <div className="act-card__text">
            <small>{card.numeral}</small>
            <strong>{card.title}</strong>
          </div>
        )}
        <span className="act-card__rule act-card__rule--r" />
      </div>
      <p className="act-card__skip">Tap to continue</p>
    </div>
  );
}

/** The start of a day in Act 2: its number, then a quote from someone nobody can name. */
function DayCardView({ day, onDone }: { day: number; onDone: () => void }) {
  const quote = dayQuote(day);
  const { leaving, leave } = useTimedExit(7000, onDone);
  return (
    <div
      className={`act-card day-card${leaving ? ' is-leaving' : ''}`}
      role="dialog"
      aria-label={`Day ${day}. “${quote}” — Unknown`}
      onClick={leave}
    >
      <div className="act-card__inner">
        <span className="act-card__rule act-card__rule--l" />
        <div className="act-card__text">
          <strong>Day {day}</strong>
        </div>
        <span className="act-card__rule act-card__rule--r" />
      </div>
      <figure className="day-card__quote">
        <blockquote>“{quote}”</blockquote>
        <figcaption>— Unknown</figcaption>
      </figure>
      <p className="act-card__skip">Tap to continue</p>
    </div>
  );
}

/** Waits for the map's waypoints and roads, then plays the trip; skips it if a waypoint is missing. */
function TripLoader({ trip, onDone }: { trip: Extract<Moment, { kind: 'trip' }>; onDone: () => void }) {
  const { markers, ready: markersReady } = useMapMarkers();
  const { routes, ready: routesReady } = useMapRoutes();
  const ready = !!trip.points || (markersReady && routesReady);
  const path = useMemo(
    () => (ready ? trip.points ?? tripPath(trip.from, trip.to, routes, markers) : null),
    [ready, trip, routes, markers],
  );
  useEffect(() => {
    if (ready && (!path || path.length < 2)) onDone();
  }, [ready, path, onDone]);
  if (!path || path.length < 2) return null;
  const name = markers.find((m) => m.place === trip.to)?.name ?? '';
  return <TripView path={path} destination={name} onDone={onDone} />;
}

/** Catmull-Rom through the dots, as cubic Béziers, so the trail bends instead of zig-zagging. */
function smoothPath(pts: Point[]): string {
  let d = `M${pts[0][0]},${pts[0][1]}`;
  for (let i = 0; i < pts.length - 1; i++) {
    const p0 = pts[i - 1] ?? pts[i];
    const p1 = pts[i];
    const p2 = pts[i + 1];
    const p3 = pts[i + 2] ?? p2;
    const c1 = [p1[0] + (p2[0] - p0[0]) / 6, p1[1] + (p2[1] - p0[1]) / 6];
    const c2 = [p2[0] - (p3[0] - p1[0]) / 6, p2[1] - (p3[1] - p1[1]) / 6];
    d += ` C${c1[0]},${c1[1]} ${c2[0]},${c2[1]} ${p2[0]},${p2[1]}`;
  }
  return d;
}

/**
 * The camera for a trip, shaped like the screen and never bigger than the map.
 * It holds still over the whole road when that fits; otherwise (a long road on
 * a portrait phone) it follows the traveller.
 */
function frame(pts: Point[], screenW: number, screenH: number) {
  const xs = pts.map((p) => p[0]);
  const ys = pts.map((p) => p[1]);
  let minX = Math.min(...xs), maxX = Math.max(...xs), minY = Math.min(...ys), maxY = Math.max(...ys);
  const pad = Math.max(220, 0.18 * Math.max(maxX - minX, maxY - minY));
  minX -= pad; maxX += pad; minY -= pad; maxY += pad;
  const aspect = screenW / screenH;
  let w = Math.max(maxX - minX, 1000);
  let h = maxY - minY;
  if (w / h < aspect) w = h * aspect;
  else h = w / aspect;
  if (h > MAP_SIZE.height) [h, w] = [MAP_SIZE.height, MAP_SIZE.height * aspect];
  if (w > MAP_SIZE.width) [w, h] = [MAP_SIZE.width, MAP_SIZE.width / aspect];
  const follow = maxX - minX > w + 1 || maxY - minY > h + 1;
  const centre = { x: (minX + maxX) / 2, y: (minY + maxY) / 2 };
  return { w, h, unit: w / screenW, follow, centre };
}

/** viewBox centred on a point, slid back inside the art. */
function viewBoxAt(c: { x: number; y: number }, w: number, h: number) {
  const fit = (v: number, size: number, max: number) => Math.min(Math.max(v, size / 2), max - size / 2);
  return `${fit(c.x, w, MAP_SIZE.width) - w / 2} ${fit(c.y, h, MAP_SIZE.height) - h / 2} ${w} ${h}`;
}

function useScreen() {
  const [s, setS] = useState({ w: window.innerWidth, h: window.innerHeight });
  useEffect(() => {
    const on = () => setS({ w: window.innerWidth, h: window.innerHeight });
    window.addEventListener('resize', on);
    return () => window.removeEventListener('resize', on);
  }, []);
  return s;
}

const ease = (t: number) => (t < 0.5 ? 2 * t * t : 1 - (-2 * t + 2) ** 2 / 2);

export function TripView({ path, destination, onDone }: { path: Point[]; destination: string; onDone: () => void }) {
  const screen = useScreen();
  const view = useMemo(() => frame(path, screen.w, screen.h), [path, screen.w, screen.h]);
  const d = useMemo(() => smoothPath(path), [path]);
  const line = useRef<SVGPathElement>(null);
  const reveal = useRef<SVGPathElement>(null);
  const svg = useRef<SVGSVGElement>(null);
  const traveller = useRef<SVGGElement>(null);
  const [loaded, setLoaded] = useState(false);
  const [arrived, setArrived] = useState(false);
  const { leaving, leave } = useTimedExit(arrived ? 1600 : null, onDone);

  // Draw the trail once the art is in: the reveal mask grows along the road, the traveller rides its tip.
  useEffect(() => {
    if (!loaded) return;
    const p = line.current!;
    const len = p.getTotalLength();
    const duration = reducedMotion() ? 0 : Math.min(5200, Math.max(2600, (len / view.unit) * 9));
    const delay = reducedMotion() ? 0 : 500;
    const start = performance.now() + delay;
    let raf = 0;
    const tick = (now: number) => {
      const t = duration ? Math.min(1, Math.max(0, (now - start) / duration)) : 1;
      const at = len * ease(t);
      reveal.current?.setAttribute('stroke-dashoffset', String(len - at));
      const pt = p.getPointAtLength(at);
      traveller.current?.setAttribute('transform', `translate(${pt.x} ${pt.y})`);
      if (view.follow) svg.current?.setAttribute('viewBox', viewBoxAt(pt, view.w, view.h));
      if (t < 1) raf = requestAnimationFrame(tick);
      else setArrived(true);
    };
    reveal.current?.setAttribute('stroke-dasharray', `${len} ${len}`);
    reveal.current?.setAttribute('stroke-dashoffset', String(len));
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [loaded, d, view]);

  const u = view.unit;
  const [sx, sy] = path[0];
  const [ex, ey] = path[path.length - 1];
  const pin = 44 * u;
  const opening = viewBoxAt(view.follow ? { x: sx, y: sy } : view.centre, view.w, view.h);
  return (
    <div className={`trip${leaving ? ' is-leaving' : ''}${loaded ? '' : ' is-loading'}`} role="dialog" aria-label={`Travelling to ${destination}`} onClick={leave}>
      <svg ref={svg} className="trip__map" viewBox={opening} preserveAspectRatio="xMidYMid slice">
        <defs>
          <mask id="trip-reveal" maskUnits="userSpaceOnUse" x={0} y={0} width={MAP_SIZE.width} height={MAP_SIZE.height}>
            {/* Hidden until the effect measures the road and starts drawing. */}
            <path ref={reveal} d={d} fill="none" stroke="#fff" strokeWidth={30 * u} strokeLinecap="round" strokeDasharray="1e7 1e7" strokeDashoffset={1e7} />
          </mask>
        </defs>
        <image href={MAP_IMAGE} x={0} y={0} width={MAP_SIZE.width} height={MAP_SIZE.height} onLoad={() => setLoaded(true)} onError={() => setLoaded(true)} />
        {/* The road measured for timing; never painted. */}
        <path ref={line} d={d} fill="none" stroke="none" />
        <g mask="url(#trip-reveal)">
          <path className="trip__halo" d={d} fill="none" strokeWidth={13 * u} strokeDasharray={`0 ${17 * u}`} strokeLinecap="round" />
          <path className="trip__dots" d={d} fill="none" strokeWidth={8 * u} strokeDasharray={`0 ${17 * u}`} strokeLinecap="round" />
        </g>
        <circle className="trip__start" cx={sx} cy={sy} r={9 * u} strokeWidth={3 * u} />
        <image className={`trip__pin${arrived ? ' is-arrived' : ''}`} href={WAYPOINT_IMAGE} x={ex - pin / 2} y={ey - pin} width={pin} height={pin} />
        <g ref={traveller} className={`trip__traveller${arrived ? ' is-arrived' : ''}`} transform={`translate(${sx} ${sy})`}>
          <circle r={20 * u} className="trip__traveller-glow" />
          <circle r={9 * u} strokeWidth={3 * u} className="trip__traveller-dot" />
        </g>
      </svg>
      <div className="trip__label">
        <small>{arrived ? 'Arrived at' : 'Heading to'}</small>
        <strong>{destination}</strong>
      </div>
      <p className="act-card__skip">Tap to continue</p>
    </div>
  );
}
