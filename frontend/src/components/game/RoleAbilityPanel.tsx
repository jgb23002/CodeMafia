import { useId, useRef, useState } from 'react';
import { useApi } from '../../api/ApiProvider';
import { ApiError } from '../../api/errors';
import type { AbilityAvailability, AbilityReceipt, GameSnapshot, RoleAbilityAction, RoleAbilityRequest, SabotageAction } from '../../api/types';
import { useMutation } from '../../hooks/useMutation';
import { ABILITY_CONTROLS, ROLE_GUIDES } from '../../lib/roleGuides';
import { Avatar } from '../Avatar';
import { Button } from '../Button';
import { ConfirmDialog } from '../ConfirmDialog';

type Action = RoleAbilityAction | SabotageAction;

const REASONS: Record<Exclude<AbilityAvailability, 'AVAILABLE'>, string> = {
  ELIMINATED: 'You can watch after elimination. Abilities are unavailable.',
  FINISHED: 'The match has ended.',
  USED: 'You have used your ability for this match.',
  LOCKED_ROUND: 'Unlocks in Round 3.',
  WRONG_PHASE: 'Available during the phase listed above.',
  NO_TARGET: 'There are no other active players to investigate.',
  NO_SABOTAGE: 'There is no eligible sabotage for this action.',
  CHALLENGE_CLOSED: 'The challenges have finished or the clock has expired.',
};

function isSabotage(action: Action): action is SabotageAction {
  return action === 'REDUCE_TIME' || action === 'HIDE_CLUE';
}

export function RoleAbilityPanel({ game, code, token, onChange }: {
  game: GameSnapshot; code: string; token: string; onChange: () => void;
}) {
  const api = useApi();
  const id = useId();
  const [selected, setSelected] = useState('');
  const [confirmation, setConfirmation] = useState<{ action: Action; round: number; targetId?: string } | null>(null);
  const [receipt, setReceipt] = useState<AbilityReceipt | null>(null);
  const [sabotaged, setSabotaged] = useState<{ round: number; action: SabotageAction; remaining: number } | null>(null);
  const lastRequest = useRef<RoleAbilityRequest | null>(null);
  const act = useMutation(async (attempt: NonNullable<typeof confirmation>) => {
    const { action, round, targetId } = attempt;
    if (isSabotage(action)) {
      return { kind: 'sabotage' as const, result: await api.sabotage(code, token, round, action) };
    }
    if (!api.useRoleAbility) throw new ApiError('UNKNOWN');
    const last = lastRequest.current;
    const request = last?.round === round && last.action === action && last.targetId === targetId
      ? last : { action, round, targetId, requestId: crypto.randomUUID() };
    lastRequest.current = request;
    return { kind: 'ability' as const, result: await api.useRoleAbility(code, token, request) };
  });

  const role = game.me.role;
  const info = ROLE_GUIDES[role];
  const state = game.roleAbility;
  const myReceipt = game.me.isActive ? state?.lastUse ?? receipt : null;
  const targets = game.players.filter((player) => state?.eligibleTargetIds.includes(player.id));
  const target = targets.find((player) => player.id === selected);
  const sabotage = game.sabotage;
  const roundSabotage = sabotage?.usedThisRound ?? (sabotaged?.round === game.round ? sabotaged.action : null);
  const remaining = role === 'MAFIA' ? Math.min(sabotage?.remaining ?? 3, sabotaged?.remaining ?? 3)
    : myReceipt ? 0 : state?.remaining;
  const actions: Action[] = role === 'MAFIA' ? ['REDUCE_TIME', 'HIDE_CLUE'] :
    role === 'DETECTIVE' ? ['INVESTIGATE'] : role === 'HACKER' ? ['RECOVER_CLUE', 'RESTORE_TIME'] : ['EXTEND_TIME'];

  function restriction(action: Action): string | undefined {
    if (!game.me.isActive) return REASONS.ELIMINATED;
    if (isSabotage(action)) {
      if (roundSabotage) return 'This round’s sabotage has been used.';
      if (remaining === 0) return 'You have used all three sabotages.';
      return sabotage?.canAct ? undefined : 'Available during the Sabotage phase.';
    }
    if (!state || !api.useRoleAbility) return 'Connect to a server that supports role abilities.';
    if (myReceipt) return REASONS.USED;
    const reason = state.options[action];
    if (reason !== 'AVAILABLE') return reason ? REASONS[reason] : REASONS.WRONG_PHASE;
    if (action === 'INVESTIGATE' && !target) return 'Select another active player.';
  }

  async function activate(attempt: NonNullable<typeof confirmation>) {
    setConfirmation(null);
    const response = await act.run(attempt);
    if (response.ok) {
      if (response.data.kind === 'sabotage') {
        const result = response.data.result;
        setSabotaged({ round: result.round, action: result.action, remaining: result.remainingSabotages });
      } else {
        setReceipt(response.data.result);
      }
    }
    if (response.ok || !response.error.isTerminal) onChange();
  }

  return (
    <details className="role-abilities" data-role={role.toLowerCase()}>
      <summary>Private role abilities</summary>
      <section aria-labelledby={`${id}-heading`}>
        <h2 id={`${id}-heading`}><span aria-hidden="true" className="role-ability__icon">{info.icon}</span> {info.name} · {info.heading}</h2>
        <p className="field__hint">{info.team} · Visible only to you</p>
        <p>{info.objective}</p>
        <p>{info.limits}</p>
        {remaining !== undefined && <p><strong>{role === 'MAFIA' ? 'Sabotages remaining' : 'Uses remaining'} {remaining}/{role === 'MAFIA' ? 3 : 1}</strong></p>}
        {targets.length > 0 && !myReceipt && (
          <fieldset className="role-ability__targets" disabled={act.pending}>
            <legend>Choose a player to investigate</legend>
            {targets.map((player) => (
              <label key={player.id}>
                <input type="radio" name={`${id}-suspect`} checked={selected === player.id} onChange={() => setSelected(player.id)} />
                <Avatar id={player.avatarId} /> <span>{player.name}{player.isBot ? ' (Bot)' : ''}</span>
              </label>
            ))}
          </fieldset>
        )}
        <div className="role-ability__actions">
          {actions.map((action) => {
            const reason = restriction(action);
            return (
              <div key={action}>
                <Button disabled={Boolean(reason) || act.pending} aria-describedby={reason ? `${id}-${action}` : undefined}
                  onClick={() => setConfirmation({ action, round: game.round, targetId: action === 'INVESTIGATE' ? target?.id : undefined })}>
                  {ABILITY_CONTROLS[action].label}
                </Button>
                {reason && <p id={`${id}-${action}`} className="field__hint">{reason}</p>}
              </div>
            );
          })}
        </div>
        {act.pending && <p role="status">Activating ability…</p>}
        {act.error && <p role="alert" className="form-error">{act.error.message}</p>}
        {roundSabotage && <p role="status">Sabotage set. {roundSabotage === 'HIDE_CLUE' ? 'The next escape clue will be hidden.' : 'The challenge timer was shortened for this round.'}</p>}
        {myReceipt?.investigation ? (
          <div className="role-ability__result" role="status">
            <h3>Confidential intelligence</h3>
            <p><strong>{myReceipt.investigation.displayName} {myReceipt.investigation.isMafia ? 'is the Mafia.' : 'is not the Mafia.'}</strong></p>
            <p>Only you can see this result.</p>
          </div>
        ) : myReceipt && (
          <p role="status">{myReceipt.secondsAdded
            ? `Ability activated. ${myReceipt.secondsAdded} seconds added to the timer in Round ${myReceipt.round}.`
            : `Hidden clue recovered in Round ${myReceipt.round}.`}</p>
        )}
      </section>
      {confirmation && (
        <ConfirmDialog
          title={`${ABILITY_CONTROLS[confirmation.action].label}?`}
          message={ABILITY_CONTROLS[confirmation.action].confirmation}
          confirmLabel="Activate ability"
          onCancel={() => setConfirmation(null)}
          onConfirm={() => void activate(confirmation)}
        />
      )}
    </details>
  );
}
