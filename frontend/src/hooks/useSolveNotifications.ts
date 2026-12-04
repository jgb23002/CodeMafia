import { useEffect, useRef } from 'react';
import type { GameSnapshot } from '../api/types';
import { useNotify } from '../components/Toasts';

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
      const name = game.players.find((p) => p.id === solve.playerId)?.name ?? 'A player';
      notify({
        title: 'Challenge Solved!',
        lines: [
          `${name} successfully solved Challenge ${solve.challengeId}.`,
          `+${solve.points} points earned by ${name}.`,
        ],
      });
    }
  }, [game, notify]);
}
