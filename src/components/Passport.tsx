import { Link } from 'react-router-dom';
import type { Group, Player } from '../lib/types';
import { Face } from './Face';

/**
 * The fixed tell of the Dead, identical for every group: the passport photo is
 * rendered slightly desaturated (see .face--faded in styles.css). Nothing else
 * about the passport differs.
 */
export const TELL = 'photo-desaturated';

export function Passport({ group, player, faded, large = false, to }: {
  group: Group;
  player: Player;
  faded: boolean;
  large?: boolean;
  to?: string;
}) {
  const docNo = `ZP-${String(group.number).padStart(2, '0')}-${docDigits(player.id)}`;
  const body = (
    <>
      <div className="pp-head">
        <span>Zapolyarny Oblast</span>
        <span>Travel document</span>
      </div>
      <div className="pp-body">
        <Face group={group} player={player} className={`pp-photo${faded ? ' face--faded' : ''}`} />
        <dl>
          <dt>Name</dt>
          <dd>{player.name}</dd>
          <dt>Doc. no.</dt>
          <dd>{docNo}</dd>
          <dt>Party</dt>
          <dd>Group {group.number}</dd>
          <dt>Issued</dt>
          <dd>31 Oct 2026</dd>
          <dt>Valid until</dt>
          <dd>Dawn</dd>
        </dl>
      </div>
      <div className="pp-mrz">
        P&lt;ZPL{player.name.toUpperCase().replace(/[^A-Z]/g, '<').padEnd(24, '<').slice(0, 24)}
        <br />
        {docNo.replace(/-/g, '')}&lt;&lt;HOTEL&lt;LOBBY&lt;&lt;&lt;
      </div>
      <div className="pp-stamp">
        Entry
        <br />
        Hotel lobby
        <br />
        31·10·26
      </div>
      {!player.alive && <div className="pp-void">Annulled</div>}
    </>
  );
  const cls = `pp${large ? ' pp--lg' : ''}`;
  return to ? <Link to={to} className={cls}>{body}</Link> : <div className={cls}>{body}</div>;
}

function docDigits(id: string) {
  let h = 0;
  for (const c of id) h = (h * 31 + c.charCodeAt(0)) >>> 0;
  return String(h % 10000).padStart(4, '0');
}
