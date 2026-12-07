import { useEffect, useRef } from 'react';
import type { GameSnapshot } from '../api/types';
import { useNotify } from '../components/Toasts';
import { DEFAULT_AVATAR } from '../lib/avatars';
import { solveObjective } from '../lib/missions';
import { SYSTEM_ABILITY_MESSAGES } from '../lib/roleGuides';

/**
 * Announces each newly solved challenge once. The server lists a challenge only
 * after validating its first correct answer. Whatever the first snapshot already
 * contains is old news, so reloading or reconnecting never repeats a notification.
 */
export function useSolveNotifications(game: GameSnapshot | null): void {
  const notify = useNotify();
  const seen = useRef<{ room: string; ids: Set<string> } | null>(null);

  useEffect(() => {
    if (!game?.solves) return;
    const known = seen.current?.room === game.roomCode ? seen.current.ids : null;
    const fresh = known ? game.solves.filter((s) => !known.has(s.challengeId)) : [];
    seen.current = {
      room: game.roomCode,
      ids: new Set([...(known ?? []), ...game.solves.map((s) => s.challengeId)]),
    };
    for (const solve of fresh) {
      const player = game.players.find((p) => p.id === solve.playerId);
      const name = player?.name ?? 'A player';
      const objective = solveObjective(solve.challengeId);
      notify({
        title: 'Challenge Solved!',
        avatarId: player?.avatarId ?? DEFAULT_AVATAR,
        lines: [
          `${name} successfully solved Challenge ${solve.challengeId}.`,
          ...(objective ? [`Objective complete · ${objective}`] : []),
          `+${solve.points} points earned by ${name}.`,
        ],
      });
    }
  }, [game, notify]);
}

export function useAbilityNotifications(game: GameSnapshot | null): void {
  const notify = useNotify();
  const seen = useRef<{ room: string; events: Set<string> } | null>(null);
  useEffect(() => {
    if (!game?.systemEvents) return;
    const known = seen.current?.room === game.roomCode ? seen.current.events : null;
    const events = new Set(known);
    for (const event of game.systemEvents) {
      const key = `${event.round}:${event.action}`;
      if (known && !events.has(key)) {
        notify({ title: 'System update', lines: [SYSTEM_ABILITY_MESSAGES[event.action]] });
      }
      events.add(key);
    }
    seen.current = { room: game.roomCode, events };
  }, [game, notify]);
}
