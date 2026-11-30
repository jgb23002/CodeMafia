import { screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import type { GameSnapshot } from '../api/types';
import { SEAT, fakeApi, makeGame, renderApp } from '../test/renderApp';

/*
 * Priyanshi's round-UI additions on top of the team game screen (GamePage.tsx):
 * results explanations, spectator view, vote confirmation and the phase indicator.
 */

const PAGE = '/room/ABC234/play';
const show = (game: GameSnapshot) => renderApp(PAGE, fakeApi({ getGame: async () => game }), SEAT);
const without = (id: string) => makeGame().players.map((p) => (p.id === id ? { ...p, isActive: false } : p));

describe('round results explain the outcome', () => {
  it('names who was voted out', async () => {
    show(
      makeGame({
        phase: 'ROUND_RESULTS',
        round: 3,
        players: without('p3'),
        lastRound: { round: 3, votesCast: 4, eliminatedPlayerId: 'p3', eliminationRound: true },
      }),
    );
    expect(await screen.findByText('Cara was voted out.')).toBeInTheDocument();
    expect(screen.queryByText(/votes needed/)).not.toBeInTheDocument();
  });

  it.each([
    [4, 4, 'Nobody got the 3 of 4 votes needed: the vote was split or too few players voted.'],
    [2, 4, 'Nobody got the 3 of 4 votes needed: the vote was split or too few players voted.'],
    [3, 3, 'Nobody got the 2 of 3 votes needed: the vote was split or too few players voted.'],
    [0, 4, 'Nobody voted this round.'],
  ])('rounds 3–5: %i vote(s) with %i active players explains why nobody was eliminated', async (cast, active, why) => {
    show(
      makeGame({
        phase: 'ROUND_RESULTS',
        round: 4,
        players: active === 4 ? makeGame().players : without('p4'),
        lastRound: { round: 4, votesCast: cast, eliminatedPlayerId: null, eliminationRound: true },
      }),
    );
    expect(await screen.findByText('Nobody reached a majority. Nobody was eliminated.')).toBeInTheDocument();
    expect(screen.getByText(why)).toBeInTheDocument();
  });

  it('rounds 1–2 say nobody is eliminated, without a majority explanation', async () => {
    show(
      makeGame({
        phase: 'ROUND_RESULTS',
        round: 2,
        lastRound: { round: 2, votesCast: 4, eliminatedPlayerId: null, eliminationRound: false },
      }),
    );
    expect(await screen.findByText(/Nobody is eliminated in rounds 1 and 2/)).toBeInTheDocument();
    expect(screen.queryByText(/votes needed/)).not.toBeInTheDocument();
  });
});

describe('eliminated players spectate', () => {
  const me = { id: 'p1', name: 'Alice', isHost: true, isActive: false, role: 'CIVILIAN' as const };

  it('sees an "Eliminated · spectating" tag and no vote form, with a reason', async () => {
    show(
      makeGame({
        phase: 'VOTING',
        round: 4,
        me,
        players: without('p1'),
        voting: { votesCast: 0, eligibleVoters: 3, hasVoted: false, myVote: null, canEliminate: true, threshold: 2 },
      }),
    );
    expect(await screen.findByText('Eliminated · spectating')).toBeInTheDocument();
    expect(screen.getByText(/so you can’t vote/)).toBeInTheDocument();
    expect(screen.queryByRole('radio')).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /vote/i })).not.toBeInTheDocument();
  });

  it('is told when the elimination was them', async () => {
    show(
      makeGame({
        phase: 'ROUND_RESULTS',
        round: 3,
        me,
        players: without('p1'),
        lastRound: { round: 3, votesCast: 3, eliminatedPlayerId: 'p1', eliminationRound: true },
      }),
    );
    expect(await screen.findByText('Alice was voted out.')).toBeInTheDocument();
    expect(screen.getByText(/That’s you/)).toBeInTheDocument();
  });

  it('active players see no spectator tag', async () => {
    show(makeGame({ phase: 'DISCUSSION' }));
    expect(await screen.findByTestId('game-phase')).toHaveTextContent('Discussion');
    expect(screen.queryByText('Eliminated · spectating')).not.toBeInTheDocument();
  });
});
