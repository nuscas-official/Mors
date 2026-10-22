import { useEffect, useState } from 'react';
import type { Group, GroupBundle, Player, Verdict } from '../lib/types';
import { Face } from './Face';
import { isRevealed } from './NightReveal';
import { CrossSvg } from './PhotoStage';

/** This round's verdict, and whether the Group Leader has revealed it. A skipped vote has nothing to reveal. */
export function currentVerdict({ group: g, verdicts }: GroupBundle) {
  const verdict = verdicts.find((v) => v.round === g.round);
  const revealed = !!verdict && (verdict.outcome === 'skipped' || isRevealed(verdict));
  return { verdict, revealed };
}

/** The verdict as the group sees it: the accused's face, crossed out once revealed. */
export function VerdictBody({ group: g, players, verdict, revealed }: { group: Group; players: Player[]; verdict: Verdict; revealed: boolean }) {
  const accused = players.find((p) => p.id === verdict.accused_id);
  if (verdict.outcome === 'skipped') return <p className="big-line">No vote was taken tonight. The group moves on.</p>;
  if (verdict.outcome === 'tie') {
    return revealed
      ? <p className="big-line">The votes were split. No one could be accused, and the group moves on.</p>
      : null;
  }
  if (!accused) return null;
  return (
    <>
      <p className="muted">The group has chosen</p>
      <div className="verdict-face">
        <Face group={g} player={accused} className="verdict-photo" />
        {revealed && (
          <div className="xo xo--anim" style={{ ['--d' as string]: '0.2s' }}>
            <CrossSvg />
          </div>
        )}
      </div>
      <p className="name-lg">{accused.name}</p>
      {revealed && (
        <p className="big-line later" style={{ ['--d' as string]: '1.2s' }}>
          {/* Never say whether the vote was right: the group reads it from the curse marks. */}
          {accused.name} is cast out and joins the dead.
        </p>
      )}
    </>
  );
}

const seenKey = (v: Verdict) => `mors-verdict-seen:${v.group_id}:${v.round}:${v.created_at}`;

function seen(v: Verdict) {
  try {
    return localStorage.getItem(seenKey(v)) === '1';
  } catch {
    return false;
  }
}

/**
 * On a player's phone: once the Group Leader reveals the verdict, it opens full
 * screen and the accused is crossed out, in step with the Group Leader's screen.
 * Shown once per verdict per phone. A skipped vote has nothing to reveal.
 */
export function VerdictLightbox({ bundle }: { bundle: GroupBundle }) {
  const { group: g, players } = bundle;
  const { verdict, revealed } = currentVerdict(bundle);
  const [closed, setClosed] = useState<string | null>(null);
  const open = g.stage === 'verdict' && !!verdict && verdict.outcome !== 'skipped' && revealed
    && closed !== seenKey(verdict) && !seen(verdict);

  useEffect(() => {
    if (!open) return;
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = prev;
    };
  }, [open]);

  if (!open || !verdict) return null;

  const close = () => {
    try {
      localStorage.setItem(seenKey(verdict), '1');
    } catch {
      // Private mode: it just shows again after a reload.
    }
    setClosed(seenKey(verdict));
  };

  return (
    <div className="lightbox" role="dialog" aria-modal="true" aria-label={`Verdict ${g.round}`}>
      <div className="lightbox-inner">
        <h1>The vote</h1>
        <VerdictBody group={g} players={players} verdict={verdict} revealed />
        <div className="later" style={{ ['--d' as string]: '2s' }}>
          <button className="btn btn-primary btn-block" onClick={close}>Close</button>
        </div>
      </div>
    </div>
  );
}
