import { useEffect, useState, type CSSProperties } from 'react';
import type { GroupBundle, Night } from '../lib/types';
import { shownAlive, toMarker } from './DeathPhoto';
import { CurseExplanation } from './CurseInfo';
import { PhotoStage } from './PhotoStage';

/** Whether the Group Leader has tapped Reveal on this night (and not re-resolved it since). */
export function isRevealed(n: Night | undefined) {
  return !!n?.revealed_at && Date.parse(n.revealed_at) >= Date.parse(n.created_at);
}

/** Tonight's night, who it took (victims plus any chorus), and who was already dead. */
export function nightDeaths({ group: g, players, nights }: GroupBundle) {
  const night = nights.find((n) => n.round === g.round);
  const takenIds = new Set(night?.victim_ids);
  if (night?.chorus_triggered) {
    for (const p of players) if (p.died_cause === 'chorus' && p.died_round === g.round) takenIds.add(p.id);
  }
  return {
    night,
    victims: players.filter((p) => night?.victim_ids.includes(p.id)),
    tonight: players.filter((p) => takenIds.has(p.id)),
    earlier: players.filter((p) => !p.alive && !takenIds.has(p.id)),
  };
}

/** Seconds until the last cross has been drawn, matching PhotoStage's stagger. */
export const afterCrosses = (n: number) => 0.6 + n * 1.3 + 0.3;

/** The announcement read out once the crosses have been drawn. */
export function NightNews({ victims, chorus }: { victims: { name: string }[]; chorus: boolean }) {
  return (
    <>
      <p className="big-line">
        {victims.length === 0
          ? 'The night passes quietly. You wake up, ready for the next day.'
          : `${listNames(victims)} ${victims.length > 1 ? 'were' : 'was'} found dead in the morning...`}
      </p>
      {chorus && (
        <p className="big-line">No living guest remains. The whole group now walks as spirits.</p>
      )}
      {victims.length > 0 && !chorus && (
        <p className="muted">As part of the dead, they may watch, but not vote.</p>
      )}
    </>
  );
}

const seenKey = (n: Night) => `mors-night-seen:${n.group_id}:${n.round}:${n.created_at}`;

function seen(n: Night) {
  try {
    return localStorage.getItem(seenKey(n)) === '1';
  } catch {
    return false;
  }
}

/**
 * On a player's phone: once the Group Leader reveals the night, the group photo
 * opens full screen and the night's deaths are crossed out, one by one, in step
 * with the Group Leader's screen. Shown once per night per phone.
 */
export function NightLightbox({ bundle }: { bundle: GroupBundle }) {
  const { group: g } = bundle;
  const { night, victims, tonight, earlier } = nightDeaths(bundle);
  const pending = g.stage === 'night' && isRevealed(night) && !!g.photo_path;
  const [closed, setClosed] = useState<string | null>(null);
  // After Night 1, a second page introduces the stats that were kept hidden until now.
  const [explaining, setExplaining] = useState(false);
  const open = pending && !!night && closed !== seenKey(night) && !seen(night);

  useEffect(() => {
    if (!open) return;
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = prev;
    };
  }, [open]);

  if (!open || !night) return null;

  const close = () => {
    try {
      localStorage.setItem(seenKey(night), '1');
    } catch {
      // Private mode: it just shows again after a reload.
    }
    setClosed(seenKey(night));
  };

  if (explaining) {
    const living = bundle.players.filter((p) => shownAlive(g, p, true)).length;
    return (
      <div className="lightbox" role="dialog" aria-modal="true" aria-label="Curse marks">
        <div className="lightbox-inner lightbox-explain">
          <h1>{living}/{bundle.players.length} remain</h1>
          <p className="muted">Guests still standing. The dead may watch, but not vote.</p>
          <div className="stat stat--curse explain-mark"><b>{g.curse_marks}</b><span>Curse marks</span></div>
          <p className="big-line">Your group is cursed.</p>
          <CurseExplanation />
          <button className="btn btn-primary btn-block" onClick={close}>Close</button>
        </div>
      </div>
    );
  }

  return (
    <div className="lightbox" role="dialog" aria-modal="true" aria-label={`Night ${g.round}`}>
      <div className="lightbox-inner">
        <h1>Night {g.round}</h1>
        <PhotoStage group={g} crossed={earlier.map(toMarker)} animate={tonight.map(toMarker)} />
        <div className="later" style={{ '--d': `${afterCrosses(tonight.length)}s` } as CSSProperties}>
          <NightNews victims={victims} chorus={night.chorus_triggered} />
          {g.round === 1 ? (
            <button className="btn btn-primary btn-block" onClick={() => setExplaining(true)}>Continue</button>
          ) : (
            <button className="btn btn-primary btn-block" onClick={close}>Close</button>
          )}
        </div>
      </div>
    </div>
  );
}

export function listNames(ps: { name: string }[]) {
  const n = ps.map((p) => p.name);
  return n.length <= 1 ? n.join('') : `${n.slice(0, -1).join(', ')} and ${n[n.length - 1]}`;
}
