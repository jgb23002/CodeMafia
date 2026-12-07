import type { ChallengeType } from '../api/types';

const MISSIONS = [
  { name: 'System Entry', coding: 'Repair the entry terminal', escape: 'Recover the entry pass' },
  { name: 'Network Breach', coding: 'Restore the network checksum', escape: 'Recover the relay signal' },
  { name: 'Security Override', coding: 'Repair the access logic', escape: 'Recover the override plate' },
  { name: 'Core Recovery', coding: 'Verify the core data', escape: 'Recover the core component' },
  { name: 'Final Escape', coding: 'Trace the exit sequence', escape: 'Recover the exit key' },
] as const;

export function missionName(round: number): string | undefined {
  return MISSIONS[round - 1]?.name;
}

export function challengeObjective(round: number, kind: ChallengeType): string | undefined {
  const mission = MISSIONS[round - 1];
  return kind === 'CODING' ? mission?.coding : mission?.escape;
}

/** The canonical deck has two fixed slots per round. This maps slots, not answers. */
export function solveObjective(id: string): string | undefined {
  if (!/^CM(?:0[1-9]|10)$/.test(id)) return undefined;
  const index = Number(id.slice(2));
  return challengeObjective(Math.ceil(index / 2), index % 2 ? 'CODING' : 'ESCAPE');
}
