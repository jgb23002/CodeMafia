import { Avatar } from '../components/Avatar';
import { PlayerName } from '../components/PlayerName';
import { Navigate } from 'react-router-dom';
import { useApi } from '../api/ApiProvider';
import { ApiError } from '../api/errors';
import { MAX_PLAYERS } from '../api/types';
import { Banner } from '../components/Banner';
import { Button } from '../components/Button';
import { ErrorState } from '../components/ErrorState';
import { LoadingState } from '../components/Spinner';
import { useMutation } from '../hooks/useMutation';
import { useRoom } from '../hooks/useRoom';
import type { Seat } from '../session/SessionProvider';
import { useCountdown } from './ChallengePage';

export function PublicLobby({ seat, onLeave }: { seat: Seat; onLeave: () => void }) {
  const { roomCode, playerToken, playerId } = seat;
  const api = useApi();
  const { room, error, loading, stale, retry } = useRoom(roomCode, playerToken, 1600, true);
  const ready = useMutation((value: boolean) => {
    if (!api.setMatchReady) throw new ApiError('MATCHMAKING_DISABLED');
    return api.setMatchReady(roomCode, playerToken, value);
  });
  const leave = useMutation(() => {
    if (!api.leaveWaitingRoom) throw new ApiError('MATCHMAKING_DISABLED');
    return api.leaveWaitingRoom(roomCode, playerToken);
  });
  const countdown = room?.publicMatch;
  const seconds = useCountdown(
    countdown?.countdownEndsAt ? Math.max(0, Math.ceil(
      (Date.parse(countdown.countdownEndsAt) - Date.parse(countdown.serverTime)) / 1000,
    )) : null,
    countdown?.countdownEndsAt ?? '',
  );

  if (room?.status === 'in_progress') return <Navigate to={`/room/${roomCode}/role`} replace />;
  if (room?.status === 'finished') return <Navigate to={`/room/${roomCode}/result`} replace />;

  if (!loading && (!room || error?.isTerminal)) {
    return <ErrorState title="Can’t open this match" message={error?.message ?? ''}
      actionLabel={error?.isTerminal ? 'Back to home' : 'Try again'} onAction={error?.isTerminal ? onLeave : retry} />;
  }

  const players = room?.players ?? [];
  const full = players.length === MAX_PLAYERS;
  const me = players.find((player) => player.id === playerId);
  const pending = ready.pending || leave.pending;
  return (
    <div className="lobby">
      <section className="phase-panel" aria-labelledby="matchmaking-title">
        <h1 id="matchmaking-title" className="lobby__heading">Public matchmaking</h1>
        {stale && <Banner>Connection lost. Reconnecting to your waiting seat…</Banner>}
        {loading ? <LoadingState label="Finding available matches…" /> : (
          <p role="status">
            {seconds !== null ? `Match starting in ${seconds}…` : full
              ? (me?.ready ? 'Waiting for everyone to confirm they’re ready.' : 'All four seats are filled. Confirm you’re ready.')
              : `Waiting for more players — ${players.length}/4.`}
          </p>
        )}
        <ul className="slots" aria-label="Matchmaking seats">
          {Array.from({ length: MAX_PLAYERS }, (_, index) => {
            const player = players[index];
            return player ? (
              <li key={player.id} className="slot slot--filled">
                <span className="player-label"><Avatar id={player.avatarId} /><PlayerName name={player.name} /></span>
                <span className="slot__tags">
                  {player.id === playerId && <span className="tag tag--you">You</span>}
                  {player.isBot && <span className="tag">Bot</span>}
                  <span className={`tag${player.connected ? '' : ' tag--offline'}`}>
                    {player.connected ? (player.ready ? 'Ready' : 'Connected · waiting') : 'Reconnecting…'}
                  </span>
                </span>
              </li>
            ) : <li key={`empty-${index}`} className="slot slot--empty">Waiting for a player…</li>;
          })}
        </ul>
        <div className="sabotage-actions">
          {full && <Button disabled={pending || stale} onClick={async () => {
            const result = await ready.run(!me?.ready);
            if (result.ok) retry();
          }}>{me?.ready ? 'Undo ready' : 'I’m ready'}</Button>}
          <Button variant="ghost" disabled={pending} onClick={async () => {
            const result = await leave.run();
            if (result.ok || result.error.isTerminal) onLeave();
            else if (result.error.code === 'GAME_ALREADY_STARTED') retry();
          }}>{full ? 'Leave lobby' : 'Cancel matchmaking'}</Button>
        </div>
        {(ready.error || leave.error) && <p role="alert" className="form-error">{(ready.error ?? leave.error)?.message}</p>}
      </section>
    </div>
  );
}
