import { useState, type FormEvent } from 'react';
import { useNavigate } from 'react-router-dom';
import { api } from '../lib/api';
import { saveOglKey, saveSeat } from '../lib/device';
import { useAction } from '../lib/hooks';
import { Back, ErrorLine } from '../components/ui';

/** Restore a seat or Group Leader access on a fresh device or after a crash. */
export function Rejoin() {
  const nav = useNavigate();
  const [code, setCode] = useState('');
  const { busy, error, run } = useAction();

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    const res = await run(() => api.rejoin(code));
    if (!res) return;
    if (res.kind === 'ogl') {
      saveOglKey(res.group_id, res.key);
      nav(`/g/${res.group_id}`, { replace: true });
    } else {
      saveSeat({ groupId: res.group_id, playerId: res.player_id, token: res.token });
      nav('/play', { replace: true });
    }
  };

  return (
    <>
      <Back to="/">Home</Back>
      <h1>Rejoin with a code</h1>
      <p className="muted">
        Enter the rejoin code from your phone’s group screen (6 letters) or, for Group Leaders,
        from the group page (8 letters).
      </p>
      <form className="form" onSubmit={submit}>
        <label>
          Rejoin code
          <input
            className="code-input"
            value={code}
            onChange={(e) => setCode(e.target.value.toUpperCase().replace(/[^A-Z]/g, ''))}
            maxLength={8}
            autoCapitalize="characters"
            autoComplete="off"
            autoCorrect="off"
            spellCheck={false}
            required
          />
        </label>
        <ErrorLine error={error} />
        <button className="btn btn-primary btn-block" disabled={busy || (code.length !== 6 && code.length !== 8)}>
          {busy ? 'Rejoining…' : 'Rejoin'}
        </button>
      </form>
    </>
  );
}
