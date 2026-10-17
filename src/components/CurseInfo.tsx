import { useEffect, useRef, useState } from 'react';

/**
 * What a curse mark does, kept deliberately vague so the activities team can
 * tune its effect. It never says whether a vote was right: the group can only
 * read that from the marks rising or falling.
 */
export function CurseExplanation() {
  return (
    <p>
      Each curse mark your group carries makes the trials ahead harder.
      Accuse an innocent guest and the curse deepens. Unmask one of the Revenants and it loosens.
    </p>
  );
}

/** The curse-mark stat box. Tapping it opens a small note on what the marks do. */
export function CurseStat({ marks }: { marks: number }) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const away = (e: PointerEvent) => {
      if (!ref.current?.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener('pointerdown', away);
    return () => document.removeEventListener('pointerdown', away);
  }, [open]);

  return (
    <div className="curse-tip" ref={ref}>
      <button className="stat stat--curse stat--tap" onClick={() => setOpen((o) => !o)} aria-expanded={open}>
        <b>{marks}</b><span>Curse marks ⓘ</span>
      </button>
      {open && (
        <div className="curse-pop" role="dialog" aria-label="Curse marks">
          <CurseExplanation />
          <button className="linkish" onClick={() => setOpen(false)}>Got it</button>
        </div>
      )}
    </div>
  );
}
