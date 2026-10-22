import { useRef, useState, type ClipboardEvent, type KeyboardEvent } from 'react';
import { api } from '../lib/api';
import { useAction } from '../lib/hooks';
import { ErrorLine } from './ui';

export const SAFE_BOXES = 5;
export const emptySafe = () => Array<string>(SAFE_BOXES).fill('');
/** The server keeps the code as the five boxes run together, e.g. "0712310005". */
export const splitSafe = (code: string | null) => (code ? code.match(/\d{2}/g)! : emptySafe());
export const safeComplete = (boxes: string[]) => boxes.every((b) => /^\d{2}$/.test(b));

/** Five two-digit boxes. Typing two digits moves on; backspace in an empty box moves back; pasting 10 digits fills them all. */
export function SafeBoxes({ value, onChange, disabled }: { value: string[]; onChange: (v: string[]) => void; disabled?: boolean }) {
  const refs = useRef<(HTMLInputElement | null)[]>([]);

  const set = (i: number, raw: string) => {
    const digits = raw.replace(/\D/g, '').slice(0, 2);
    onChange(value.map((b, j) => (j === i ? digits : b)));
    if (digits.length === 2) refs.current[i + 1]?.focus();
  };
  const back = (i: number, e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Backspace' && !value[i] && i > 0) refs.current[i - 1]?.focus();
  };
  const paste = (e: ClipboardEvent<HTMLInputElement>) => {
    const digits = e.clipboardData.getData('text').replace(/\D/g, '');
    if (digits.length !== SAFE_BOXES * 2) return;
    e.preventDefault();
    onChange(splitSafe(digits));
    refs.current[SAFE_BOXES - 1]?.focus();
  };

  return (
    <div className="safe-boxes">
      {value.map((b, i) => (
        <input key={i} ref={(el) => { refs.current[i] = el; }} value={b} disabled={disabled}
          inputMode="numeric" autoComplete="off" maxLength={2} aria-label={`Box ${i + 1}`} placeholder="00"
          onChange={(e) => set(i, e.target.value)} onKeyDown={(e) => back(i, e)} onPaste={paste} onFocus={(e) => e.target.select()} />
      ))}
    </div>
  );
}

/** The guard's safe in the Museum / Library room. `token` is the player's phone token. */
export function GuardSafe({ groupId, token }: { groupId: string; token: string }) {
  const [boxes, setBoxes] = useState(emptySafe);
  const [opened, setOpened] = useState(false);
  const { busy, error, run, setError } = useAction();

  const tryCode = async () => {
    const ok = await run(() => api.openGuardSafe(groupId, boxes.join(''), token));
    if (ok) setOpened(true);
    else if (ok === false) setError('The safe stays locked.');
  };

  if (opened) {
    return (
      <section className="card card--action safe safe--open">
        <h3>The guard’s safe swings open</h3>
        <p className="big-line">Tell your room IC that you have opened the guard’s safe.</p>
      </section>
    );
  }
  return (
    <section className="card safe">
      <h3>The guard’s safe</h3>
      <p className="muted">Five dials, two digits each.</p>
      <SafeBoxes value={boxes} onChange={(v) => { setError(null); setBoxes(v); }} disabled={busy} />
      <ErrorLine error={error} />
      <button className="btn btn-primary btn-block" onClick={tryCode} disabled={busy || !safeComplete(boxes)}>
        Try the code
      </button>
    </section>
  );
}
