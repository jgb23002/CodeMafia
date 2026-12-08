import { useId, useRef, useState } from 'react';
import { useApi } from '../../api/ApiProvider';
import { ApiError } from '../../api/errors';
import type { AbilityAvailability, AbilityReceipt, GameSnapshot, RoleAbilityAction, RoleAbilityRequest, SabotageAction } from '../../api/types';
import { useMutation } from '../../hooks/useMutation';
import { ABILITY_CONTROLS, ROLE_GUIDES } from '../../lib/roleGuides';
import { Avatar } from '../Avatar';
import { Button } from '../Button';
import { ConfirmDialog } from '../ConfirmDialog';
import { PlayerName } from '../PlayerName';

type Action = RoleAbilityAction | SabotageAction;

const REASONS: Record<Exclude<AbilityAvailability, 'AVAILABLE' | 'WRONG_PHASE'>, string> = {
  ELIMINATED: 'You can watch after elimination. Abilities are unavailable.',
  FINISHED: 'The match has ended.',
  USED: 'You have used your ability for this match.',
  LOCKED_ROUND: 'Unlocks in Round 3.',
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

  function restriction(action: Action, needsTarget = true): string | undefined {
    if (!game.me.isActive) return REASONS.ELIMINATED;
    if (isSabotage(action)) {
      if (roundSabotage) return 'This round’s sabotage has been used.';
      if (remaining === 0) return 'You have used all three sabotages.';
      return sabotage?.canAct ? undefined : 'Available during the Sabotage phase.';
    }
    if (!state || !api.useRoleAbility) return 'Connect to a server that supports role abilities.';
    if (myReceipt) return REASONS.USED;
    const reason = state.options[action];
    if (!reason || reason === 'WRONG_PHASE') {
      return action === 'INVESTIGATE' ? 'Available during Discussion.' : 'Available during Challenges.';
    }
    if (reason !== 'AVAILABLE') return REASONS[reason];
    if (action === 'INVESTIGATE' && needsTarget && !target) return 'Select another active player.';
  }

  const controls = actions.map((action) => ({ action, reason: restriction(action) }));
  const available = actions.some((action) => !restriction(action, false));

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
      <summary>
        <span>Private role abilities</span>
        <span className="role-abilities__status">
          {remaining !== undefined && <span>{role === 'MAFIA' ? 'Sabotages remaining' : 'Uses remaining'} {remaining}/{role === 'MAFIA' ? 3 : 1}</span>}
          {available && <span className="tag tag--you">Available now</span>}
          {myReceipt?.investigation && <span className="tag tag--you">Investigation result</span>}
        </span>
      </summary>
      <section aria-labelledby={`${id}-heading`}>
        <h2 id={`${id}-heading`}><span aria-hidden="true" className="role-ability__icon">{info.icon}</span> {info.name} · {info.heading}</h2>
        <p className="field__hint">{info.team} · Visible only to you</p>
        {targets.length > 0 && !myReceipt && (
          <fieldset className="role-ability__targets" disabled={act.pending}>
            <legend>Choose a player to investigate</legend>
            {targets.map((player) => (
              <label key={player.id}>
                <input type="radio" name={`${id}-suspect`} checked={selected === player.id} onChange={() => setSelected(player.id)} />
                <Avatar id={player.avatarId} /> <PlayerName name={player.name} />{player.isBot && <span className="tag">Bot</span>}
              </label>
            ))}
          </fieldset>
        )}
        <div className="role-ability__actions">
          {controls.map(({ action, reason }) => (
            <div key={action}>
              <Button disabled={Boolean(reason) || act.pending} aria-describedby={reason ? `${id}-${action}` : undefined}
                onClick={() => setConfirmation({ action, round: game.round, targetId: action === 'INVESTIGATE' ? target?.id : undefined })}>
                {ABILITY_CONTROLS[action].label}
              </Button>
              {reason && <p id={`${id}-${action}`} className="field__hint">{reason}</p>}
            </div>
          ))}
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
        <details className="role-abilities__guide">
          <summary>How this role works</summary>
          <p>{info.objective}</p>
          <p>{info.limits}</p>
        </details>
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
