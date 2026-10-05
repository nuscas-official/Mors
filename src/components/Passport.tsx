import { Link } from 'react-router-dom';
import type { Group, Player } from '../lib/types';
import { Face } from './Face';
import { CrossSvg } from './PhotoStage';

/**
 * The fixed tells of the Dead, identical for every group:
 * 1. the passport photo is slightly desaturated (.face--faded in styles.css);
 * 2. the living were all born 2000–2008, the Dead before 2000;
 * 3. everyone was born in UTown, but on the Dead's passports it is blurred out.
 */
export const TELLS = ['photo-desaturated', 'born-before-2000', 'birthplace-blurred'] as const;

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

export function Passport({ group, player, faded, large = false, to }: {
  group: Group;
  player: Player;
  faded: boolean;
  large?: boolean;
  to?: string;
}) {
  // The birthday is derived from the player id so it never changes; only the year range is a tell.
  const h = hash(player.id);
  const year = faded ? 1950 + ((h >>> 9) % 50) : 2000 + ((h >>> 9) % 9);
  const born = `${(h % 28) + 1} ${MONTHS[(h >>> 5) % 12]} ${year}`;
  const party = `No. ${String(group.number).padStart(2, '0')}`;

  const body = (
    <>
      <span className="pp-perf" aria-hidden />
      <div className="pp-head">
        <span className="pp-brand">Mors<small>Hotel lobby · 2026</small></span>
        <span className="pp-kind">Passport<small>Travel document</small></span>
      </div>
      <div className="pp-main">
        <div className="pp-nation" aria-hidden>Monad</div>
        <div className="pp-panel">
          <Emblem />
          <dl>
            <div><dt>Name</dt><dd>{player.name}</dd></div>
            <div><dt>Born</dt><dd>{born}</dd></div>
            <div><dt>Birthplace</dt><dd className={faded ? 'pp-blurred' : undefined}>UTown</dd></div>
            <div><dt>Issued</dt><dd>31 Oct 2026</dd></div>
            <div><dt>Party</dt><dd>{party}</dd></div>
          </dl>
          <figure className="pp-frame">
            <Face group={group} player={player} className={`pp-photo${faded ? ' face--faded' : ''}`} />
            <figcaption className={`pp-sign${player.name.length > 16 ? ' pp-sign--long' : ''}`}>{player.name}</figcaption>
          </figure>
        </div>
      </div>
      <p className="pp-motto">Lorem ipsum dolor sit amet, consectetur adipiscing elit.</p>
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
  const rays = Array.from({ length: 8 }, (_, i) => i * 45);
  return (
    <svg className="pp-emblem" viewBox="-50 -50 100 100" aria-hidden>
      <g fill="none" stroke="currentColor" strokeWidth="1.6">
        {rays.map((a) => (
          <path key={a} d="M0 -46 L7 -22 L-7 -22 Z" transform={`rotate(${a})`} />
        ))}
        <circle r="22" />
        <circle r="15" />
        <path d="M0 -10 L9 6 L-9 6 Z" />
        <circle r="3" fill="currentColor" />
      </g>
    </svg>
  );
}

function hash(id: string) {
  let h = 0;
  for (const c of id) h = (h * 31 + c.charCodeAt(0)) >>> 0;
  return h;
}
