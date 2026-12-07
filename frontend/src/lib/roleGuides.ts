import type { Role, RoleAbilityAction, SabotageAction, SystemAbilityEvent } from '../api/types';

export const ROLE_GUIDES = {
  MAFIA: {
    name: 'Mafia', icon: '🎭', team: 'Saboteur', heading: 'Sabotage Control',
    objective: 'Prevent the crew from escaping and keep your identity secret.',
    ability: 'Reduce the challenge timer or hide its escape clue for 30 seconds.',
    limits: 'Up to three sabotages per match and one per round, during Sabotage.',
    tip: 'A hidden clue can slow the crew while they work on the coding challenge.',
  },
  DETECTIVE: {
    name: 'Detective', icon: '⌕', team: 'Escape team', heading: 'Investigation Terminal',
    objective: 'Identify the Mafia and help your crew make informed votes.',
    ability: 'Investigate another active player and privately learn whether they are the Mafia.',
    limits: 'Once per match, during Discussion from Round 3 onward.',
    tip: 'Share the result when it helps the crew agree on a vote.',
  },
  HACKER: {
    name: 'Hacker', icon: '›_', team: 'Escape team', heading: 'System Override',
    objective: 'Protect the crew’s progress by reversing sabotage.',
    ability: 'Recover a hidden clue or restore only the seconds removed by the current sabotage.',
    limits: 'One recovery per match during an active Challenge phase. Both options share that use.',
    tip: 'Consider saving the override for a round when the crew needs it most.',
  },
  CIVILIAN: {
    name: 'Civilian', icon: '◷', team: 'Escape team', heading: 'Emergency Support',
    objective: 'Keep the crew moving when the challenge clock is running low.',
    ability: 'Add 15 seconds to the active challenge timer.',
    limits: 'Once per match during an active Challenge phase. Sabotage is optional.',
    tip: 'Use the extension before the clock runs out, while the crew still has a challenge to solve.',
  },
} satisfies Record<Role, Record<string, string>>;

export const ROLE_NAMES = Object.fromEntries(
  Object.entries(ROLE_GUIDES).map(([role, guide]) => [role, guide.name]),
) as Record<Role, string>;

type Action = RoleAbilityAction | SabotageAction;

export const ABILITY_CONTROLS: Record<Action, { label: string; confirmation: string }> = {
  REDUCE_TIME: { label: 'Cut 30s from the timer', confirmation: 'Shorten the upcoming challenge timer by up to 30 seconds. This uses one sabotage.' },
  HIDE_CLUE: { label: 'Hide the escape clue', confirmation: 'Hide the upcoming escape clue for 30 seconds. This uses one sabotage.' },
  INVESTIGATE: { label: 'Investigate Player', confirmation: 'Learn whether the selected player is the Mafia. This is your only investigation.' },
  RECOVER_CLUE: { label: 'Recover Hidden Clue', confirmation: 'Restore the crew’s hidden clue. This is your only system override.' },
  RESTORE_TIME: { label: 'Restore Sabotaged Time', confirmation: 'Restore the seconds removed by sabotage. This is your only system override.' },
  EXTEND_TIME: { label: 'Extend Challenge Time +15s', confirmation: 'Add 15 seconds to the active timer. This is your only emergency extension.' },
};

export const SYSTEM_ABILITY_MESSAGES: Record<SystemAbilityEvent['action'], string> = {
  RECOVER_CLUE: 'System recovery complete. The hidden clue has been restored.',
  RESTORE_TIME: 'System timer successfully restored.',
  EXTEND_TIME: 'Emergency support activated. Challenge time increased by 15 seconds.',
};
