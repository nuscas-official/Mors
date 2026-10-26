import { useEffect, useRef, useState } from 'react';
import { Link, Navigate } from 'react-router-dom';
import { actOf, dayQuote } from '../lib/journey';
import { roomPlaceNames, useMapMarkers } from '../lib/places';
import { ROUNDS, type Group, type GroupBundle } from '../lib/types';
import { isRevealed } from './NightReveal';
import { Back } from './ui';

/**
 * Investigation Notes: a notebook every phone in a group can open.
 * One tab logs what happened each day (where the group went, who died in the
 * night, who was voted out), filled in only as each night and verdict is
 * revealed. The other collects each day's quote once its day has begun. Quotes
 * this phone hasn't seen in the notebook yet are written in, one after another,
 * the next time the tab opens. The notebook stays locked until Day 2 begins.
 */

/** How many days the group has reached: one per Act 2 room so far. */
export function daysReached(g: Group): number {
  return actOf(g) >= 2 ? Math.min(Math.max(g.round, 0), ROUNDS) : 0;
}

/** The notebook opens once Day 2 has begun. */
export function notesUnlocked(g: Group): boolean {
  return daysReached(g) >= 2;
}

const storageKey = (groupId: string) => `mors.chronicles.${groupId}`;

function readSeen(groupId: string): number {
  try {
    return Number(localStorage.getItem(storageKey(groupId))) || 0;
  } catch {
    return 0;
  }
}

function writeSeen(groupId: string, n: number) {
  try {
    localStorage.setItem(storageKey(groupId), String(n));
  } catch {
    // Private mode: the quotes may write themselves in again, which is harmless.
  }
}

/** The notebook's card on a group screen: locked until Day 2, then marked when a new quote is waiting. */
export function NotesLink({ group, base }: { group: Group; base: string }) {
  const title = (
    <span>
      <small>Notebook</small>
      <strong>Investigation Notes</strong>
    </span>
  );
  if (!notesUnlocked(group)) {
    return (
      <div className="where-now chronicles-link is-locked" aria-disabled="true">
        {title}
        <span className="where-now__map">
          <LockIcon />
          Opens on Day 2
        </span>
      </div>
    );
  }
  const fresh = daysReached(group) > readSeen(group.id);
  return (
    <Link className="where-now chronicles-link" to={`${base}/notes`}>
      {title}
      <span className="where-now__map">
        {fresh && <span className="chronicles-dot" aria-label="New entry" />}
        Open ›
      </span>
    </Link>
  );
}

function LockIcon() {
  return (
    <svg className="notes-lock" viewBox="0 0 24 24" width="16" height="16" aria-label="Locked" role="img">
      <rect x="5" y="11" width="14" height="10" rx="2" fill="currentColor" />
      <path d="M8 11V8a4 4 0 0 1 8 0v3" fill="none" stroke="currentColor" strokeWidth="2" />
    </svg>
  );
}

type Tab = 'days' | 'quotes';

export function InvestigationNotes({ bundle, back }: { bundle: GroupBundle; back: string }) {
  const { group } = bundle;
  const [tab, setTab] = useState<Tab>('days');
  const reached = daysReached(group);
  if (!notesUnlocked(group)) return <Navigate to={back} replace />;
  const fresh = tab !== 'quotes' && reached > readSeen(group.id);
  return (
    <div className="notebook-page">
      <Back to={back} />
      <h1>Investigation Notes</h1>
      <div className="notebook-tabs" role="tablist">
        <button role="tab" aria-selected={tab === 'days'} className={tab === 'days' ? 'is-on' : ''} onClick={() => setTab('days')}>
          Occurrences
        </button>
        <button role="tab" aria-selected={tab === 'quotes'} className={tab === 'quotes' ? 'is-on' : ''} onClick={() => setTab('quotes')}>
          Quotes
          {fresh && <span className="chronicles-dot" aria-label="New entry" />}
        </button>
      </div>
      <div className="notebook" role="tabpanel">
        {tab === 'days' ? <Occurrences bundle={bundle} reached={reached} /> : <Quotes group={group} reached={reached} />}
      </div>
    </div>
  );
}

const names = (list: { name: string }[]) => list.map((p) => p.name).join(', ');

/** Each day's log. A day's night and vote stay blank until the Group Leader reveals them. */
function Occurrences({ bundle, reached }: { bundle: GroupBundle; reached: number }) {
  const { group: g, players, nights, verdicts } = bundle;
  const { markers } = useMapMarkers();
  const days = Array.from({ length: ROUNDS }, (_, i) => i + 1);
  return (
    <>
      <p className="notebook__lede">What the group saw, day by day.</p>
      <ol className="notebook__days">
        {days.map((day) => {
          if (day > reached) {
            return (
              <li key={day} className="notebook__day is-blank">
                <span className="notebook__day-label">Day {day}</span>
                <span className="notebook__blank" aria-label="Not yet written" />
              </li>
            );
          }
          // Earlier days are settled; today's night and vote show only once revealed.
          const past = day < g.round;
          const night = nights.find((n) => n.round === day);
          const verdict = verdicts.find((v) => v.round === day);
          const nightShown = !!night && (past || isRevealed(night));
          const verdictShown = !!verdict && (past || verdict.outcome === 'skipped' || isRevealed(verdict));
          const victims = players.filter((p) => night?.victim_ids.includes(p.id));
          const accused = players.find((p) => p.id === verdict?.accused_id);
          return (
            <li key={day} className="notebook__day">
              <span className="notebook__day-label">Day {day}</span>
              <dl className="notebook__log">
                <dt>Went to</dt>
                <dd>{roomPlaceNames(g, day, markers).join(' & ')}</dd>
                <dt>Died</dt>
                <dd>{nightShown ? (victims.length ? names(victims) : 'No one. The night passed quietly.') : <Pending />}</dd>
                <dt>Voted out</dt>
                <dd>
                  {!verdictShown ? <Pending />
                    : verdict!.outcome === 'skipped' ? 'No vote was taken.'
                    : verdict!.outcome === 'tie' || !accused ? 'No one. The votes were split.'
                    : accused.name}
                </dd>
              </dl>
            </li>
          );
        })}
      </ol>
    </>
  );
}

function Pending() {
  return <span className="notebook__pending" aria-label="Not yet known">…</span>;
}

const reducedMotion = () => window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false;

function Quotes({ group, reached }: { group: Group; reached: number }) {
  // What this phone had already seen when the tab opened; everything after it is written in now.
  const [seenAtOpen] = useState(() => readSeen(group.id));
  // How many of the new quotes have finished writing, so they write one after another.
  const [written, setWritten] = useState(0);
  useEffect(() => {
    if (reached > readSeen(group.id)) writeSeen(group.id, reached);
  }, [group.id, reached]);

  const days = Array.from({ length: ROUNDS }, (_, i) => i + 1);
  return (
    <>
      <p className="notebook__lede">Words left behind each day, by someone nobody can name.</p>
      <ol className="notebook__days">
        {days.map((day) => {
          if (day > reached) {
            return (
              <li key={day} className="notebook__day is-blank">
                <span className="notebook__day-label">Day {day}</span>
                <span className="notebook__blank" aria-label="Not yet written" />
              </li>
            );
          }
          const isNew = day > seenAtOpen;
          const order = day - seenAtOpen - 1;
          return (
            <li key={day} className={`notebook__day${isNew ? ' is-new' : ''}`}>
              <span className="notebook__day-label">Day {day}</span>
              {isNew
                ? <Inked text={dayQuote(day)} start={order === written} onDone={() => setWritten((w) => w + 1)} />
                : <Quote text={dayQuote(day)} />}
            </li>
          );
        })}
      </ol>
    </>
  );
}

function Quote({ text, shown }: { text: string; shown?: string }) {
  return (
    <figure className="notebook__quote">
      <blockquote aria-label={`“${text}”`}>
        <span aria-hidden>“{shown ?? text}{shown === undefined || shown.length === text.length ? '”' : ''}</span>
      </blockquote>
      <figcaption>— Unknown</figcaption>
    </figure>
  );
}

/** A quote written in letter by letter, with a nib riding the end of the line. */
function Inked({ text, start, onDone }: { text: string; start: boolean; onDone: () => void }) {
  const [n, setN] = useState(0);
  const done = useRef(onDone);
  done.current = onDone;
  const el = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!start) return;
    el.current?.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
    if (reducedMotion()) {
      setN(text.length);
      done.current();
      return;
    }
    let i = 0;
    let t = window.setTimeout(function step() {
      i += 1;
      setN(i);
      if (i < text.length) t = window.setTimeout(step, /[.,!?—]/.test(text[i - 1]) ? 180 : 38);
      else t = window.setTimeout(() => done.current(), 500);
    }, 700);
    return () => window.clearTimeout(t);
  }, [start, text]);
  const finished = n >= text.length;
  return (
    <div ref={el} className={`notebook__ink${n === 0 ? ' is-waiting' : finished ? ' is-done' : ' is-writing'}`}>
      <Quote text={text} shown={text.slice(0, n)} />
    </div>
  );
}
