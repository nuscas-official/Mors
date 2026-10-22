import { useEffect, useMemo, useRef, useState, type CSSProperties } from 'react';
import { MAP_IMAGE, MAP_SIZE, useMapMarkers, WAYPOINT_IMAGE, type MapMarker } from '../lib/places';
import type { GroupBundle, Player } from '../lib/types';
import { Face } from './Face';

/**
 * The finale's two reveals, full screen, as each vote is counted: the group's
 * named revenants judged one by one, then the map showing where the group sent
 * Charon and where Charon really was. Each plays once per device, and a device
 * that missed the moment catches up the next time it opens.
 */

type Kind = 'revenants' | 'charon';

const seenKey = (groupId: string, kind: Kind, result: string) => `mors-finale-seen:${groupId}:${kind}:${result}`;

function seen(key: string) {
  try {
    return localStorage.getItem(key) === '1';
  } catch {
    return false;
  }
}

function markSeen(key: string) {
  try {
    localStorage.setItem(key, '1');
  } catch {
    // Private mode: it just shows again after a reload.
  }
}

export function FinaleReveal({ bundle }: { bundle: GroupBundle }) {
  const { group: g, finale: f } = bundle;
  const [closed, setClosed] = useState<string[]>([]);
  const pending: { kind: Kind; key: string }[] = [];
  if (g.stage === 'finale' && f?.revenant_picks && g.finale_phase !== 'start' && g.finale_phase !== 'revenants') {
    pending.push({ kind: 'revenants', key: seenKey(g.id, 'revenants', f.revenant_picks.join(',') || 'none') });
  }
  if (g.stage === 'finale' && f && g.finale_phase === 'charon_done') {
    pending.push({ kind: 'charon', key: seenKey(g.id, 'charon', `${f.charon_pick}>${f.charon_answer}`) });
  }
  const next = pending.find((p) => !closed.includes(p.key) && !seen(p.key));

  useEffect(() => {
    if (!next) return;
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = prev;
    };
  }, [next]);

  if (!next) return null;
  const close = () => {
    markSeen(next.key);
    setClosed((c) => [...c, next.key]);
  };
  return next.kind === 'revenants'
    ? <RevenantReveal key={next.key} bundle={bundle} onClose={close} />
    : <CharonReveal key={next.key} bundle={bundle} onClose={close} />;
}

const at = (s: number) => ({ '--d': `${s}s` }) as CSSProperties;

// ─── Revenants ──────────────────────────────────────────────────────────────

/** Timings, in seconds: the named faces arrive, then each is judged in turn, then the tally. */
const FACE_IN = 0.9;
const JUDGE_GAP = 1.5;

function RevenantReveal({ bundle, onClose }: { bundle: GroupBundle; onClose: () => void }) {
  const { group: g, players, finale: f } = bundle;
  const real = new Set(f?.revenants ?? []);
  const picks = (f?.revenant_picks ?? []).flatMap((id) => players.find((p) => p.id === id) ?? []);
  const missed = players.filter((p) => real.has(p.id) && !picks.some((q) => q.id === p.id));
  const caught = picks.filter((p) => real.has(p.id)).length;

  const judgeFrom = 0.8 + picks.length * FACE_IN + 0.6;
  const tallyAt = judgeFrom + picks.length * JUDGE_GAP + 0.3;
  const missedAt = tallyAt + 1.4;
  const doneAt = missed.length ? missedAt + 1.2 : tallyAt + 1.2;
  const all = caught === real.size && real.size > 0;

  return (
    <div className="finale-reveal" role="dialog" aria-modal="true" aria-label="Final revenant answer">
      <div className="finale-reveal__inner">
        <p className="finale-reveal__eyebrow">The final answer</p>
        <h1 className="later" style={at(0.2)}>{picks.length ? 'The group names…' : 'Nobody was named'}</h1>

        <div className="fr-faces">
          {picks.map((p, i) => {
            const right = real.has(p.id);
            return (
              <div
                key={p.id}
                className={`fr-face ${right ? 'is-right' : 'is-wrong'}`}
                style={{ '--in': `${0.8 + i * FACE_IN}s`, '--judge': `${judgeFrom + i * JUDGE_GAP}s` } as CSSProperties}
              >
                <div className="fr-face__frame">
                  <Face group={g} player={p} className="fr-face__photo" />
                  <span className="fr-face__flash" />
                </div>
                <strong>{p.name}</strong>
                <span className="fr-stamp">{right ? 'Revenant' : 'Innocent'}</span>
              </div>
            );
          })}
        </div>

        <div className="later" style={at(tallyAt)}>
          <p className={`fr-tally${all ? ' is-all' : caught === 0 ? ' is-none' : ''}`}>
            <b>{caught}</b><span>/</span><b>{real.size}</b>
          </p>
          <p className="big-line">
            {all
              ? `Every revenant has been caught.`
              : caught === 0
                ? 'The revenants slipped away.'
                : `You caught ${caught} of ${real.size} revenants.`}
          </p>
        </div>

        {missed.length > 0 && (
          <div className="later" style={at(missedAt)}>
            <p className="muted">Still hidden among you</p>
            <div className="fr-faces fr-faces--small">
              {missed.map((p) => <MissedFace key={p.id} player={p} bundle={bundle} />)}
            </div>
          </div>
        )}

        <div className="later" style={at(doneAt)}>
          <button className="btn btn-primary btn-block" onClick={onClose}>Continue</button>
        </div>
      </div>
    </div>
  );
}

function MissedFace({ player: p, bundle }: { player: Player; bundle: GroupBundle }) {
  return (
    <div className="fr-face is-right is-missed">
      <div className="fr-face__frame">
        <Face group={bundle.group} player={p} className="fr-face__photo" />
      </div>
      <strong>{p.name}</strong>
    </div>
  );
}

// ─── Charon ─────────────────────────────────────────────────────────────────

const ease = (t: number) => (t < 0.5 ? 2 * t * t : 1 - (-2 * t + 2) ** 2 / 2);

/** A screen-shaped window onto the map, no bigger than the map. */
function cameraSize() {
  const aspect = window.innerWidth / window.innerHeight;
  let w = Math.min(MAP_SIZE.width, 1700);
  let h = w / aspect;
  if (h > MAP_SIZE.height) [h, w] = [MAP_SIZE.height, MAP_SIZE.height * aspect];
  return { w, h, unit: w / window.innerWidth };
}

function viewBoxAt(c: { x: number; y: number }, w: number, h: number) {
  const fit = (v: number, size: number, max: number) => Math.min(Math.max(v, size / 2), max - size / 2);
  return `${fit(c.x, w, MAP_SIZE.width) - w / 2} ${fit(c.y, h, MAP_SIZE.height) - h / 2} ${w} ${h}`;
}

type Beat = 'intro' | 'pick' | 'verdict' | 'travel' | 'answer' | 'done';

function CharonReveal({ bundle, onClose }: { bundle: GroupBundle; onClose: () => void }) {
  const { finale: f } = bundle;
  const { markers, ready } = useMapMarkers();
  const pick = markers.find((m) => m.id === f?.charon_pick) ?? null;
  const answer = markers.find((m) => m.id === f?.charon_answer) ?? null;
  const right = !!pick && pick.id === answer?.id;
  const [beat, setBeat] = useState<Beat>('intro');
  const [loaded, setLoaded] = useState(false);
  const cam = useMemo(cameraSize, []);
  const svg = useRef<SVGSVGElement>(null);

  // The story, beat by beat, once the map art and the markers are in.
  useEffect(() => {
    if (!loaded || !ready) return;
    const steps: [Beat, number][] = pick
      ? right
        ? [['pick', 700], ['verdict', 2400], ['done', 4600]]
        : [['pick', 700], ['verdict', 2400], ['travel', 3800], ['answer', 5600], ['done', 7400]]
      : [['travel', 700], ['answer', 1200], ['done', 3000]];
    const ts = steps.map(([b, ms]) => window.setTimeout(() => setBeat(b), ms));
    return () => ts.forEach(clearTimeout);
  }, [loaded, ready, pick, right]);

  // Glide from the group's pick to the real hiding place.
  useEffect(() => {
    if (beat !== 'travel' || !answer) return;
    const from = pick ?? answer;
    const start = performance.now();
    const duration = pick ? 1600 : 0;
    let raf = 0;
    const tick = (now: number) => {
      const t = duration ? Math.min(1, (now - start) / duration) : 1;
      const e = ease(t);
      const c = { x: from.x + (answer.x - from.x) * e, y: from.y + (answer.y - from.y) * e };
      svg.current?.setAttribute('viewBox', viewBoxAt(c, cam.w, cam.h));
      if (t < 1) raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [beat, pick, answer, cam]);

  // Land on the hiding place even if the glide never ran (animation frames pause in a background tab).
  useEffect(() => {
    if ((beat === 'answer' || beat === 'done') && answer) svg.current?.setAttribute('viewBox', viewBoxAt(answer, cam.w, cam.h));
  }, [beat, answer, cam]);

  const opening = viewBoxAt(pick ?? answer ?? { x: MAP_SIZE.width / 2, y: MAP_SIZE.height / 2 }, cam.w, cam.h);
  const after = (b: Beat) => {
    const order: Beat[] = ['intro', 'pick', 'verdict', 'travel', 'answer', 'done'];
    return order.indexOf(beat) >= order.indexOf(b);
  };
  const u = cam.unit;

  let caption: { small: string; big: string; tone?: 'right' | 'wrong' } = { small: 'The final question', big: 'Where was Charon?' };
  if (pick && after('pick')) caption = { small: 'Your group chose', big: pick.name };
  if (pick && after('verdict')) caption = right
    ? { small: 'Correct!', big: `Charon was hiding at ${pick.name}`, tone: 'right' }
    : { small: 'Wrong', big: 'Charon was not here…', tone: 'wrong' };
  if (after('answer') && answer && !right) caption = { small: 'Charon was hiding at', big: answer.name, tone: 'right' };
  if (!pick && after('travel')) caption = { small: 'No place was chosen. Charon was hiding at', big: answer?.name ?? '…', tone: 'right' };

  return (
    <div className={`charon-reveal${loaded ? '' : ' is-loading'}`} role="dialog" aria-modal="true" aria-label="Charon's location">
      <svg ref={svg} className="charon-reveal__map" viewBox={opening} preserveAspectRatio="xMidYMid slice">
        <image href={MAP_IMAGE} x={0} y={0} width={MAP_SIZE.width} height={MAP_SIZE.height} onLoad={() => setLoaded(true)} onError={() => setLoaded(true)} />
        {pick && after('pick') && (
          <MapPin m={pick} u={u} className={after('verdict') ? (right ? 'is-right' : 'is-wrong') : ''} />
        )}
        {answer && !right && after('answer') && <MapPin m={answer} u={u} className="is-right" />}
      </svg>
      <div className={`charon-reveal__caption${caption.tone ? ` is-${caption.tone}` : ''}`} key={caption.big}>
        <small>{caption.small}</small>
        <strong>{caption.big}</strong>
      </div>
      {after('done') && (
        <div className="charon-reveal__done">
          <button className="btn btn-primary btn-block" onClick={onClose}>Continue</button>
        </div>
      )}
    </div>
  );
}

/** A waypoint dropped on the map. Right: a glowing ring. Wrong: greyed out and struck through. */
function MapPin({ m, u, className }: { m: MapMarker; u: number; className: string }) {
  const size = 64 * u;
  return (
    <g className={`cr-pin ${className}`} transform={`translate(${m.x} ${m.y})`}>
      <circle className="cr-pin__ring" r={26 * u} strokeWidth={4 * u} />
      <circle className="cr-pin__ring cr-pin__ring--2" r={26 * u} strokeWidth={4 * u} />
      <image className="cr-pin__icon" href={WAYPOINT_IMAGE} x={-size / 2} y={-size} width={size} height={size} />
      <g className="cr-pin__x" strokeWidth={7 * u}>
        <line x1={-22 * u} y1={-62 * u} x2={22 * u} y2={-18 * u} />
        <line x1={22 * u} y1={-62 * u} x2={-22 * u} y2={-18 * u} />
      </g>
    </g>
  );
}
