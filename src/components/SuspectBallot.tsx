import { useState, type ReactNode } from 'react';
import { useAction } from '../lib/hooks';
import type { Group, Player } from '../lib/types';
import { VotePicker } from './VotePicker';
import { ErrorLine } from './ui';

/**
 * The secret ballot, exactly as a player sees it on their own phone. The Group
 * Leader's pass-the-device ballot uses it too, so both look the same.
 */
export function SuspectBallot({ group: g, players, onSeal, children }: {
  group: Group;
  players: Player[];
  onSeal: (suspectId: string) => Promise<unknown>;
  /** Anything extra under the seal button. */
  children?: ReactNode;
}) {
  const [choice, setChoice] = useState<string | null>(null);
  const { busy, error, run } = useAction();

  const seal = async () => {
    if (!choice) return;
    const who = players.find((p) => p.id === choice)?.name;
    if (!confirm(`Seal your vote for ${who}? You can’t change it.`)) return;
    await run(() => onSeal(choice));
  };

  return (
    <>
      <p className='text-crimson'>The most likely "extra person" who came to Monad without an invite is...</p>
      <p className="muted" style={{ fontSize: '0.8rem' }}>Your vote is secret. Keep your screen to yourself.</p>
      <VotePicker group={g} players={players} choice={choice} onChoose={setChoice} />
      <ErrorLine error={error} />
      <button className="btn btn-primary btn-block" onClick={seal} disabled={!choice || busy}>
        Seal my vote
      </button>
      {children}
    </>
  );
}
