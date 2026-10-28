import { useEffect, useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../lib/api';
import { excoPin, saveExcoPin } from '../lib/device';
import { useAction, useAllGroups } from '../lib/hooks';
import { groupTitle, stageLabel, totalPoints, deadCountFor } from '../lib/scoring';
import type { GroupBundle, Settings, DeadTier } from '../lib/types';
import { useMapMarkers } from '../lib/places';
import { Back, ErrorLine, HoldButton } from '../components/ui';
import { emptySafe, safeComplete, SafeBoxes, splitSafe } from '../components/GuardSafe';

/**
 * Admin dashboard: every group in the event, behind the EXCO passcode. While
 * unlocked, this device can also open any group's Group Leader screens.
 */
export function Exco() {
  const [pin, setPin] = useState<string | null>(excoPin);
  if (!pin) return <PinGate onPin={setPin} />;
  const lock = () => {
    saveExcoPin(null);
    setPin(null);
  };
  return <ExcoBoard pin={pin} onLock={lock} />;
}

function PinGate({ onPin }: { onPin: (p: string) => void }) {
  const { busy, error, run, setError } = useAction();
  const submit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const p = String(new FormData(e.currentTarget).get('pin'));
    const ok = await run(() => api.excoVerify(p));
    if (ok) {
      saveExcoPin(p);
      onPin(p);
    } else if (ok === false) setError('Wrong passcode.');
  };
  return (
    <>
      <Back to="/">Home</Back>
      <h1>Admin</h1>
      <form className="form" onSubmit={submit}>
        <label>Passcode<input name="pin" type="password" inputMode="numeric" autoComplete="off" required /></label>
        <ErrorLine error={error} />
        <button className="btn btn-primary btn-block" disabled={busy}>Unlock</button>
      </form>
    </>
  );
}

function ExcoBoard({ pin, onLock }: { pin: string; onLock: () => void }) {
  const { data, error, reload } = useAllGroups();

  const byStage = new Map<string, number>();
  for (const b of data ?? []) {
    const label = stageLabel(b.group, b.players);
    byStage.set(label, (byStage.get(label) ?? 0) + 1);
  }

  return (
    <>
      <div className="row-between">
        <Back to="/">Home</Back>
        <div className="btn-row">
          <Link className="btn btn-ghost btn-sm" to="/admin/gallery">Design gallery</Link>
          <Link className="btn btn-ghost btn-sm" to="/admin/map">Map &amp; routes</Link>
          <button className="btn btn-ghost btn-sm" onClick={onLock}>Lock</button>
        </div>
      </div>
      <h1>Admin</h1>
      <ErrorLine error={error} />
      {data && (
        <>
          <p className="muted">
            {data.length} group{data.length === 1 ? '' : 's'} ·{' '}
            {[...byStage].map(([k, v]) => `${v} in ${k}`).join(' · ') || 'none yet'} · updates live
          </p>
          <section>
            {data.map((b) => <GroupRow key={b.group.id} bundle={b} pin={pin} reload={reload} />)}
          </section>
          {data[0] && <DeadTiersForm pin={pin} tiers={data[0].settings.wolf_tiers} reload={reload} />}
          <SettingsForm pin={pin} settings={data[0]?.settings} reload={reload} />
          {data[0] && <FinalePointsForm pin={pin} settings={data[0].settings} reload={reload} />}
          <CharonForm pin={pin} />
          <GuardSafeForm pin={pin} />
        </>
      )}
    </>
  );
}

function GroupRow({ bundle: b, pin, reload }: { bundle: GroupBundle; pin: string; reload: () => Promise<void> }) {
  const { group: g, players, scores, settings, finale } = b;
  const [theDead, setTheDead] = useState<string | null>(null);
  const { busy, error, run } = useAction();

  const reveal = async () => {
    const names = await run(() => api.excoTheDead(pin, g.id));
    if (names) setTheDead(names.join(', '));
  };

  const act = async (msg: string, fn: () => Promise<void>) => {
    if (!confirm(msg)) return;
    await run(fn);
    await reload();
  };

  return (
    <div className="card">
      <div className="row-between">
        <Link to={`/g/${g.id}`}><strong>{groupTitle(g)}</strong></Link>
        <span className="chip">{stageLabel(g, players)}</span>
      </div>
      <p className="muted">
        Code <b>{g.code}</b> · {players.filter((p) => p.linked).length}/{players.length} on phones ·{' '}
        {players.filter((p) => p.alive).length}/{players.length} living · {g.curse_marks} marks ·{' '}
        {totalPoints(scores, settings, finale)} pts
      </p>
      <div className="btn-row">
        <Link className="btn btn-sm" to={`/g/${g.id}`}>Open as Group Leader</Link>
        <HoldButton onHold={reveal} onRelease={() => setTheDead(null)}>Hold to see the Dead</HoldButton>
        <button className="btn btn-ghost btn-sm" disabled={busy}
          onClick={() => act(`Reset ${groupTitle(g)} to room 1? All deaths, votes, marks and points are cleared. Roster, photo and roles stay.`, () => api.excoReset(pin, g.id))}>
          Reset progress
        </button>
        <label className="dead-select">
          The Dead
          <select value={g.wolf_count ?? ''} disabled={busy}
            onChange={(e) => act(`Set the Dead for ${groupTitle(g)} to ${e.target.value || 'auto'}? Applies at start, or on Reassign roles.`,
              () => api.excoSetDeadCount(pin, g.id, e.target.value ? Number(e.target.value) : null))}>
            <option value="">Auto ({deadCountFor(players.length, settings.wolf_tiers, null)})</option>
            {[1, 2, 3, 4].map((k) => <option key={k} value={k}>{k}</option>)}
          </select>
        </label>
        <button className="btn btn-ghost btn-sm" disabled={busy}
          onClick={() => act(`Reassign the Dead in ${groupTitle(g)}?`, () => api.excoReroll(pin, g.id))}>
          Reassign roles
        </button>
        <button className="btn btn-danger btn-sm" disabled={busy}
          onClick={() => act(`Delete ${groupTitle(g)} permanently?`, () => api.excoDelete(pin, g.id))}>
          Delete
        </button>
      </div>
      {theDead != null && <p className="reveal-out">The Dead: {theDead || 'none'}</p>}
      <ErrorLine error={error} />
    </div>
  );
}

function SettingsForm({ pin, settings, reload }: { pin: string; settings?: Settings; reload: () => Promise<void> }) {
  const [s, setS] = useState<Settings>(settings ?? {
    score_mode: 'flat', flat_per_mark: 5, mult_per_mark: 0.1, wolf_tiers: [],
    finale_pts_one: 0, finale_pts_two: 0, finale_pts_charon: 0,
  });
  const { busy, error, run } = useAction();
  const [saved, setSaved] = useState(false);

  const save = async (e: FormEvent) => {
    e.preventDefault();
    setSaved(false);
    const ok = await run(async () => { await api.excoSetSettings(pin, s); return true; });
    if (ok) { setSaved(true); await reload(); }
  };

  return (
    <section className="card">
      <h3>Curse-mark scoring</h3>
      <p className="hint">Provisional until the activities team settles the formula. Applies to every group’s total.</p>
      <form className="form" onSubmit={save}>
        <label>
          Mode
          <select value={s.score_mode} onChange={(e) => setS({ ...s, score_mode: e.target.value as Settings['score_mode'] })}>
            <option value="flat">Flat deduction per mark</option>
            <option value="multiplier">Percentage per mark</option>
          </select>
        </label>
        {s.score_mode === 'flat' ? (
          <label>
            Points deducted per mark
            <input type="number" min={0} value={s.flat_per_mark} onChange={(e) => setS({ ...s, flat_per_mark: Number(e.target.value) })} />
          </label>
        ) : (
          <label>
            Percent lost per mark
            <input type="number" min={0} max={100} value={Math.round(s.mult_per_mark * 100)}
              onChange={(e) => setS({ ...s, mult_per_mark: Number(e.target.value) / 100 })} />
          </label>
        )}
        <ErrorLine error={error} />
        <button className="btn" disabled={busy}>{saved ? 'Saved' : 'Save scoring'}</button>
      </form>
    </section>
  );
}

/** Points the finale's two votes add to every group's total. */
function FinalePointsForm({ pin, settings, reload }: { pin: string; settings: Settings; reload: () => Promise<void> }) {
  const [s, setS] = useState(settings);
  const { busy, error, run } = useAction();
  const [saved, setSaved] = useState(false);

  const save = async (e: FormEvent) => {
    e.preventDefault();
    setSaved(false);
    const ok = await run(async () => { await api.excoSetFinalePoints(pin, s); return true; });
    if (ok) { setSaved(true); await reload(); }
  };

  const field = (label: string, key: 'finale_pts_one' | 'finale_pts_two' | 'finale_pts_charon') => (
    <label>
      {label}
      <input type="number" min={0} value={s[key]} onChange={(e) => setS({ ...s, [key]: Number(e.target.value) })} />
    </label>
  );

  return (
    <section className="card">
      <h3>Act 3 points</h3>
      <p className="hint">Added to a group’s total as each finale vote is revealed.</p>
      <form className="form" onSubmit={save}>
        {field('Revenant vote: 1 revenant caught', 'finale_pts_one')}
        {field('Revenant vote: 2 revenants caught', 'finale_pts_two')}
        {field('Location vote: Charon found', 'finale_pts_charon')}
        <ErrorLine error={error} />
        <button className="btn" disabled={busy}>{saved ? 'Saved' : 'Save Act 3 points'}</button>
      </form>
    </section>
  );
}

function DeadTiersForm({ pin, tiers, reload }: { pin: string; tiers: DeadTier[]; reload: () => Promise<void> }) {
  const [rows, setRows] = useState<DeadTier[]>(tiers);
  const { busy, error, run } = useAction();
  const [saved, setSaved] = useState(false);

  const edit = (i: number, patch: Partial<DeadTier>) => {
    setSaved(false);
    setRows(rows.map((r, j) => (j === i ? { ...r, ...patch } : r)));
  };

  const save = async (e: FormEvent) => {
    e.preventDefault();
    setSaved(false);
    const ok = await run(async () => { await api.excoSetDeadTiers(pin, rows); return true; });
    if (ok) { setSaved(true); await reload(); }
  };

  return (
    <section className="card">
      <h3>The Dead by group size</h3>
      <p className="hint">
        The highest threshold a group’s roster reaches decides how many of the Dead it gets. Use the per-group
        selector to override. Roles are drawn when a group starts, or on Reassign roles.
      </p>
      <form className="form" onSubmit={save}>
        {rows.map((r, i) => (
          <div key={i} className="btn-row">
            <label>
              From players
              <input type="number" min={1} value={r.min_players} onChange={(e) => edit(i, { min_players: Number(e.target.value) })} />
            </label>
            <label>
              The Dead
              <input type="number" min={1} max={8} value={r.wolves} onChange={(e) => edit(i, { wolves: Number(e.target.value) })} />
            </label>
            <button type="button" className="btn btn-ghost btn-sm" disabled={rows.length < 2}
              onClick={() => { setSaved(false); setRows(rows.filter((_, j) => j !== i)); }}>
              Remove
            </button>
          </div>
        ))}
        <button type="button" className="btn btn-ghost btn-sm"
          onClick={() => { setSaved(false); setRows([...rows, { min_players: (rows.at(-1)?.min_players ?? 0) + 1, wolves: 1 }]); }}>
          Add threshold
        </button>
        <ErrorLine error={error} />
        <button className="btn" disabled={busy}>{saved ? 'Saved' : 'Save rules for the Dead'}</button>
      </form>
    </section>
  );
}

/** The code for the guard's safe in the Museum / Library room. */
function GuardSafeForm({ pin }: { pin: string }) {
  const [boxes, setBoxes] = useState(emptySafe);
  const [saved, setSaved] = useState(false);
  const { busy, error, run } = useAction();
  useEffect(() => {
    api.excoGuardSafe(pin).then((code) => setBoxes(splitSafe(code))).catch(() => {});
  }, [pin]);

  const save = async (e: FormEvent) => {
    e.preventDefault();
    setSaved(false);
    const ok = await run(async () => { await api.excoSetGuardSafe(pin, boxes.join('')); return true; });
    if (ok) setSaved(true);
  };

  return (
    <section className="card">
      <h3>Guard’s safe code</h3>
      <p className="muted">Players in the Museum / Library room open the safe with this code. A change takes effect right away.</p>
      <form className="form" onSubmit={save}>
        <SafeBoxes value={boxes} onChange={(v) => { setSaved(false); setBoxes(v); }} disabled={busy} />
        <ErrorLine error={error} />
        <button className="btn" disabled={busy || !safeComplete(boxes)}>{saved ? 'Saved' : 'Save safe code'}</button>
      </form>
    </section>
  );
}

/** Where Charon really is, for the finale's location vote. Only game locations are allowed. */
function CharonForm({ pin }: { pin: string }) {
  const { markers } = useMapMarkers();
  const [marker, setMarker] = useState('');
  const { busy, error, run } = useAction();
  useEffect(() => {
    api.excoCharon(pin).then((id) => setMarker(id ?? '')).catch(() => {});
  }, [pin]);
  const save = async (id: string) => {
    setMarker(id);
    await run(() => api.excoSetCharon(pin, id || null));
  };
  return (
    <section className="card">
      <h3>Charon’s location</h3>
      <p className="muted">The answer to the finale’s location vote. Set it before any group opens that vote.</p>
      <select value={marker} disabled={busy} onChange={(e) => save(e.target.value)}>
        <option value="">Not set</option>
        {markers.filter((m) => m.place).map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}
      </select>
      <ErrorLine error={error} />
    </section>
  );
}
