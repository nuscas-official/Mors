import { useState, type FormEvent } from 'react';
import { useNavigate } from 'react-router-dom';
import { api } from '../lib/api';
import { useAction } from '../lib/hooks';
import { Back, ErrorLine } from '../components/ui';

export function NewGroup() {
  const nav = useNavigate();
  const { busy, error, run, setError } = useAction();
  const [roster, setRoster] = useState('');
  const names = roster.split('\n').map((s) => s.trim()).filter(Boolean);

  const submit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    const number = Number(f.get('number'));
    if (!Number.isInteger(number) || number < 1) return setError('Enter a group number.');
    if (names.length < 4 || names.length > 16) return setError('The roster needs 4–16 players.');
    if (new Set(names.map((n) => n.toLowerCase())).size !== names.length) {
      return setError('Two players share a name. Add a surname or initial so they can be told apart.');
    }
    const id = await run(() => api.createGroup(number, String(f.get('name') ?? ''), names));
    if (id) nav(`/g/${id}/photo`, { replace: true });
  };

  return (
    <>
      <Back to="/">Groups</Back>
      <h1>Check in a group</h1>
      <form className="form" onSubmit={submit}>
        <label>
          Group number
          <input name="number" inputMode="numeric" autoComplete="off" required />
        </label>
        <label>
          Group name <span className="opt">optional</span>
          <input name="name" autoComplete="off" />
        </label>
        <label>
          Roster <span className="opt">one name per line · {names.length} player{names.length === 1 ? '' : 's'}</span>
          <textarea rows={9} value={roster} onChange={(e) => setRoster(e.target.value)} required />
        </label>
        <p className="hint">
          Mors will secretly make one or two of these players werewolves. Nobody sees who, including you.
        </p>
        <ErrorLine error={error} />
        <button className="btn btn-primary btn-block" disabled={busy}>
          {busy ? 'Creating…' : 'Create group'}
        </button>
      </form>
    </>
  );
}
