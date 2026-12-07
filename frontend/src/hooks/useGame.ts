import { useCallback, useEffect, useRef, useState } from 'react';
import { useApi } from '../api/ApiProvider';
import { toApiError } from '../api/errors';
import type { ApiError } from '../api/errors';
import type { GameSnapshot } from '../api/types';

export interface GameState {
  /** Newest snapshot seen for this room and seat (kept through temporary errors). */
  game: GameSnapshot | null;
  error: ApiError | null;
  loading: boolean;
  /** Showing the last known state because the latest poll failed temporarily. */
  stale: boolean;
  /** Poll now (e.g. right after an action) instead of waiting for the next tick. */
  refresh: () => void;
  retry: () => void;
}

/**
 * Polls the synchronized game state. Reliability rules:
 * - Polls never overlap; terminal errors stop polling; temporary errors keep the last state.
 * - A snapshot is only accepted if its stateVersion is not older than the one on screen,
 *   so a slow or out-of-order response can never roll the UI back to an earlier phase.
 * - State is keyed by room + credential, so a previous player's snapshot is never shown.
 * - Polling stops at GAME_OVER (terminal).
 */
export function useGame(code: string | undefined, token: string | undefined, intervalMs = 1000): GameState {
  const api = useApi();
  const key = `${code}\0${token}`;
  const [snapshot, setSnapshot] = useState<{ key: string; game: GameSnapshot } | null>(null);
  const [error, setError] = useState<ApiError | null>(null);
  const [attempt, setAttempt] = useState(0);
  const latest = useRef<{ key: string; version: number } | null>(null);
  const kick = useRef<() => void>(() => undefined);

  const accept = useCallback(
    (next: GameSnapshot) => {
      const current = latest.current;
      if (current && current.key === key && next.stateVersion < current.version) return false;
      latest.current = { key, version: next.stateVersion };
      setSnapshot({ key, game: next });
      return true;
    },
    [key],
  );

  useEffect(() => {
    if (!code || !token) return;
    let cancelled = false;
    let inFlight = false;
    let again = false;
    let failures = 0;
    let terminal = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    setError(null);

    const poll = async () => {
      if (cancelled || terminal) return;
      if (inFlight) {
        again = true;
        return;
      }
      inFlight = true;
      clearTimeout(timer);
      try {
        const next = await api.getGame(code, token);
        if (cancelled) return;
        if (next.roomCode === code) accept(next);
        failures = 0;
        setError(null);
        if (next.phase === 'GAME_OVER') terminal = true;
      } catch (err) {
        if (cancelled) return;
        const apiError = toApiError(err);
        setError(apiError);
        failures = Math.min(3, failures + 1);
        if (apiError.isTerminal) terminal = true;
      } finally {
        inFlight = false;
      }
      if (cancelled || terminal) return;
      if (again) {
        again = false;
        void poll();
      } else {
        timer = setTimeout(() => void poll(), intervalMs * 2 ** failures);
      }
    };

    kick.current = () => void poll();
    const reconnect = () => { failures = 0; void poll(); };
    window.addEventListener('online', reconnect);
    void poll();
    return () => {
      cancelled = true;
      kick.current = () => undefined;
      window.removeEventListener('online', reconnect);
      clearTimeout(timer);
    };
  }, [api, code, token, intervalMs, attempt, accept]);

  const refresh = useCallback(() => kick.current(), []);
  const retry = useCallback(() => setAttempt((n) => n + 1), []);

  const game = snapshot && snapshot.key === key && snapshot.game.roomCode === code ? snapshot.game : null;
  const active = Boolean(code && token);
  return {
    game,
    error,
    loading: active && !game && !error,
    stale: Boolean(game && error && !error.isTerminal),
    refresh,
    retry,
  };
}
