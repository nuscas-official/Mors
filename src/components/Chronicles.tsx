import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { CHRONICLES } from '../lib/chronicles';
import { actOf, dayQuote } from '../lib/journey';
import { ROUNDS, type Group } from '../lib/types';
import { Back } from './ui';

/**
 * The Chronicles of Monad: a notebook every phone in a group can open.
 * One tab holds the lore; the other, the investigation, collects each day's
 * quote once its day has begun. Quotes this phone hasn't seen in the notebook
 * yet are written in, one after another, the next time the tab opens.
 */

/** How many days' quotes the group has reached: one per Act 2 room so far. */
export function daysReached(g: Group): number {
  return actOf(g) >= 2 ? Math.min(Math.max(g.round, 0), ROUNDS) : 0;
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

/** The notebook's card on a group screen, marked when a new quote is waiting. */
export function ChroniclesLink({ group, base }: { group: Group; base: string }) {
  const fresh = daysReached(group) > readSeen(group.id);
  return (
    <Link className="where-now chronicles-link" to={`${base}/chronicles`}>
      <span>
        <small>Notebook</small>
        <strong>Chronicles of Monad</strong>
      </span>
      <span className="where-now__map">
        {fresh && <span className="chronicles-dot" aria-label="New entry" />}
        Open ›
      </span>
    </Link>
  );
}

type Tab = 'chronicles' | 'investigation';

export function Chronicles({ group, back }: { group: Group; back: string }) {
  const [tab, setTab] = useState<Tab>('chronicles');
  const reached = daysReached(group);
  const fresh = tab !== 'investigation' && reached > readSeen(group.id);
  return (
    <div className="notebook-page">
      <Back to={back} />
      <h1>Chronicles of Monad</h1>
      <div className="notebook-tabs" role="tablist">
        <button role="tab" aria-selected={tab === 'chronicles'} className={tab === 'chronicles' ? 'is-on' : ''} onClick={() => setTab('chronicles')}>
          Chronicles
        </button>
        <button role="tab" aria-selected={tab === 'investigation'} className={tab === 'investigation' ? 'is-on' : ''} onClick={() => setTab('investigation')}>
          Investigation
          {fresh && <span className="chronicles-dot" aria-label="New entry" />}
        </button>
      </div>
      <div className="notebook" role="tabpanel">
        {tab === 'chronicles' ? <Lore /> : <Investigation group={group} reached={reached} />}
      </div>
    </div>
  );
}

function Lore() {
  return (
    <>
      {CHRONICLES.map((c) => (
        <article key={c.title} className="notebook__entry">
          <h2>{c.title}</h2>
          {c.author && <p className="notebook__byline">by {c.author}</p>}
          {c.paragraphs.map((p, i) => <p key={i}>{p}</p>)}
        </article>
      ))}
    </>
  );
}

const reducedMotion = () => window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false;

function Investigation({ group, reached }: { group: Group; reached: number }) {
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
