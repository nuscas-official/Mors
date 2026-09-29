import { type FormEvent } from 'react';
import { useNavigate } from 'react-router-dom';
import { api } from '../lib/api';
import { saveOglKey } from '../lib/device';
import { useAction } from '../lib/hooks';
import { Back, ErrorLine } from '../components/ui';

export function NewGroup() {
  const nav = useNavigate();
  const { busy, error, run, setError } = useAction();

  const submit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    const number = Number(f.get('number'));
    if (!Number.isInteger(number) || number < 1) return setError('Enter a group number.');
    const g = await run(() => api.createGroup(number, String(f.get('name') ?? '')));
    if (!g) return;
    saveOglKey(g.id, g.key);
    nav(`/g/${g.id}`, { replace: true });
  };

  return (
    <>
      <Back to="/">Home</Back>
      <h1>Create a group</h1>
      <form className="form" onSubmit={submit}>
        <label>
          Group number
          <input name="number" inputMode="numeric" autoComplete="off" required />
        </label>
        <label>
          Group name <span className="opt">optional</span>
          <input name="name" autoComplete="off" />
        </label>
        <p className="hint">
          You’ll get a code for your group to join with on their phones. This device becomes the group’s Group Leader
          console, so create it on the phone you’ll carry.
        </p>
        <ErrorLine error={error} />
        <button className="btn btn-primary btn-block" disabled={busy}>
          {busy ? 'Creating…' : 'Create group'}
        </button>
      </form>
    </>
  );
}
