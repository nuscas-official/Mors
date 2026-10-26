import { Link } from 'react-router-dom';
import type { Group, Player } from '../lib/types';
import { Face } from './Face';
import { CrossSvg } from './PhotoStage';

/**
 * Everything the passports show about the Dead is a red herring for now, identical for every group; no tell is
 * conclusive. TELLS is kept for the real ones.
 *
 * Red herring 1: the Dead were born in Fontaine or Snezhnaya, never Monad (Golden Age immigrants who never
 * left), but the living are a mix of all three, so a foreign birthplace proves nothing on its own.
 * Red herring 2: every one of the Dead has a slightly desaturated photo (.face--faded in styles.css), but about
 * a third of the living also get one (a "bad scan"), so a crisp photo clears a player while a faded one proves nothing.
 * Red herring 3: every one of the Dead reads "Returning home" as purpose of visit, but so do about a quarter of
 * the living (former residents), so "The Grand Finale" clears a player while "Returning home" proves nothing.
 */
export const TELLS = [] as const;
export const RED_HERRINGS = ['dead-never-born-in-monad', 'living-bad-scan', 'living-returning-home'] as const;

const ELSEWHERE = ['Fontaine', 'Snezhnaya'];

export function Passport({ group, player, faded, large = false, grandFinale = false, to }: {
  group: Group;
  player: Player;
  faded: boolean;
  large?: boolean;
  /** Gallery only: pin a living player's purpose of visit to "The Grand Finale". */
  grandFinale?: boolean;
  to?: string;
}) {
  // Derived from the player id so it never changes between loads.
  const h = hash(player.id);
  const r = (h >>> 14) % 20;
  const returning = faded || (!grandFinale && (h >>> 22) % 4 === 0);
  const badScan = faded || (h >>> 19) % 3 === 0;
  const birthplace = faded ? ELSEWHERE[r % 2] : r < 6 ? 'Monad' : ELSEWHERE[r % 2];
  const party = `No. ${String(group.number).padStart(2, '0')}`;

  const body = (
    <>
      <span className="pp-perf" aria-hidden />
      <div className="pp-head">
        <span className="pp-brand">Mors<small>The Baron · 2026</small></span>
        <span className="pp-kind">Passport<small>Travel document</small></span>
      </div>
      <div className="pp-main">
        <div className="pp-nation" aria-hidden>Monad</div>
        <div className="pp-panel">
          <Emblem />
          <dl>
            <div><dt>Name</dt><dd>{player.name}</dd></div>
            <div><dt>Birthplace</dt><dd>{birthplace}</dd></div>
            <div className="pp-row--nowrap"><dt>Purpose</dt><dd>{returning ? 'Returning home' : 'The Grand Finale'}</dd></div>
            <div><dt>Issued</dt><dd>30 Oct 2026</dd></div>
            <div><dt>Party</dt><dd>{party}</dd></div>
          </dl>
          <figure className="pp-frame">
            <Face group={group} player={player} className={`pp-photo${badScan ? ' face--faded' : ''}`} />
            <figcaption className={`pp-sign${player.name.length > 16 ? ' pp-sign--long' : ''}`}>{player.name}</figcaption>
          </figure>
        </div>
      </div>
      <p className="pp-motto">The Moon rises to the peak of Her journey and awaits a performance to quell her endless tears.</p>
      <div className="pp-notes">
        <p>
          Lorem ipsum dolor sit amet, consectetur adipiscing elit, sed do eiusmod tempor incididunt ut labore et
          dolore magna aliqua. Ut enim ad minim veniam, quis nostrud exercitation ullamco laboris.
        </p>
        <p>
          Duis aute irure dolor in reprehenderit in voluptate velit esse cillum dolore eu fugiat nulla pariatur.
          Excepteur sint occaecat cupidatat non proident.
        </p>
        <p>「Sunt in culpa qui officia deserunt mollit anim id est laborum.」</p>
      </div>
      {!player.alive && <div className="xo"><CrossSvg mist={false} /></div>}
    </>
  );
  const cls = `pp${large ? ' pp--lg' : ''}`;
  return to ? <Link to={to} className={cls}>{body}</Link> : <div className={cls}>{body}</div>;
}

/** The seal of Monad, watermarked behind the fields. */
function Emblem() {
  return <img className="pp-emblem" src="/nod-krai-og.webp" alt="" aria-hidden />;
}

function hash(id: string) {
  let h = 0;
  for (const c of id) h = (h * 31 + c.charCodeAt(0)) >>> 0;
  return h;
}
