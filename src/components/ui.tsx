import { useRef, useState, type ReactNode } from 'react';
import { Link } from 'react-router-dom';

export function Back({ to, children = 'Back' }: { to: string; children?: ReactNode }) {
  return <Link className="back" to={to}>← {children}</Link>;
}

export function ErrorLine({ error }: { error: string | null }) {
  return error ? <p className="error" role="alert">{error}</p> : null;
}

export function Loading({ error }: { error?: string | null }) {
  return <div className="wrap">{error ? <ErrorLine error={error} /> : <p className="muted">Loading…</p>}</div>;
}

/** A button that only fires after being held down, for sensitive reveals. */
export function HoldButton({ onHold, onRelease, children, ms = 900 }: {
  onHold: () => void;
  onRelease?: () => void;
  children: ReactNode;
  ms?: number;
}) {
  const t = useRef<number | undefined>(undefined);
  const [holding, setHolding] = useState(false);
  const start = () => {
    setHolding(true);
    t.current = window.setTimeout(onHold, ms);
  };
  const end = () => {
    window.clearTimeout(t.current);
    if (holding) onRelease?.();
    setHolding(false);
  };
  return (
    <button
      type="button"
      className={`btn btn-ghost btn-sm${holding ? ' holding' : ''}`}
      onPointerDown={start}
      onPointerUp={end}
      onPointerLeave={end}
      onPointerCancel={end}
      onContextMenu={(e) => e.preventDefault()}
    >
      {children}
    </button>
  );
}
