import { useState, type FormEvent } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { api } from '../lib/api';
import { saveSeat, seat } from '../lib/device';
import { useAction } from '../lib/hooks';
import { Back, ErrorLine } from '../components/ui';

export function Join() {
  const nav = useNavigate();
  const params = useParams();
  const [code, setCode] = useState((params.code ?? '').toUpperCase());
  const { busy, error, run } = useAction();

  const submit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const name = String(new FormData(e.currentTarget).get('name') ?? '');
    if (seat() && !confirm('This phone is already in a group. Leave it and join this one?')) return;
    const res = await run(() => api.joinGroup(code, name));
    if (!res) return;
    saveSeat({ groupId: res.group_id, playerId: res.player_id, token: res.token });
    nav('/play', { replace: true });
  };

  return (
    <>
      <Back to="/">Home</Back>
      <h1>Join your group</h1>
      <form className="form" onSubmit={submit}>
        <label>
          Group code
          <input
            className="code-input"
            value={code}
            onChange={(e) => setCode(e.target.value.toUpperCase().replace(/[^A-Z]/g, ''))}
            maxLength={5}
            autoCapitalize="characters"
            autoComplete="off"
            autoCorrect="off"
            spellCheck={false}
            required
          />
        </label>
        <label>
          Your name
          <input name="name" maxLength={40} autoComplete="given-name" required />
        </label>
        <p className="hint">Write your preferred name for this event! If someone else wants the same name, well, you have to fight it out.</p>
        <ErrorLine error={error} />
        <button className="btn btn-primary btn-block" disabled={busy || code.length !== 5}>
          {busy ? 'Joining…' : 'Join'}
        </button>
      </form>
    </>
  );
}
