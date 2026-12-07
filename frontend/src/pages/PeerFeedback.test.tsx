import { act, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { ApiError } from '../api/errors';
import { createMockApi } from '../api/mockApi';
import type { ChatMessage, GameApi, GameSnapshot } from '../api/types';
import { SEAT, deferred, fakeApi, makeBoard, makeChat, makeGame, renderApp } from '../test/renderApp';

const PAGE = '/room/ABC234/play';
const POLL = { timeout: 2500 };

/** A game whose snapshot the test can change; the page picks it up on its next poll. */
function live(initial: GameSnapshot, overrides: Partial<GameApi> = {}) {
  const state = { game: initial };
  const api = fakeApi({ getGame: async () => state.game, getChallenges: async () => makeBoard(), ...overrides });
  return { state, api };
}

const message = (id: number, playerId: string, text: string): ChatMessage => ({
  id, playerId, playerName: playerId === 'p1' ? 'Alice' : 'Bob', text, sentAt: '2026-12-03T18:00:00+00:00',
});

describe('room chat', () => {
  const openChat = async () => fireEvent.click(await screen.findByRole('button', { name: /^Text Chat/ }));

  it('delivers new messages, counts unread ones and keeps them in the next round', async () => {
    const all: ChatMessage[] = [];
    const getChat = vi.fn(async (_code: string, _token: string, after: number) => makeChat({ messages: all.filter((m) => m.id > after) }));
    const { state, api } = live(makeGame({ chatLastId: 0 }), { getChat });
    renderApp(PAGE, api, SEAT);
    await waitFor(() => expect(getChat).toHaveBeenCalledWith('ABC234', 'token-p1', 0));

    all.push(message(4, 'p2', '<img src=x onerror=alert(1)>'));
    state.game = makeGame({ chatLastId: 4 });
    expect(await screen.findByRole('button', { name: 'Text Chat 1 new' }, POLL)).toBeVisible();
    await openChat();
    const log = screen.getByRole('log');
    expect(within(log).getByText('<img src=x onerror=alert(1)>')).toBeVisible();
    expect(log.querySelector('img')).toBeNull();
    expect(within(log).getByText('Bob')).toBeVisible();
    expect(log.querySelector('time')).toHaveAttribute('datetime', all[0]!.sentAt);
    expect(screen.getByRole('button', { name: 'Text Chat' })).toBeVisible();

    state.game = makeGame({ chatLastId: 4, stateVersion: 2, phase: 'SABOTAGE', round: 2 });
    expect(await screen.findByText('Round 2 of 5', {}, POLL)).toBeVisible();
    expect(screen.getAllByTestId('chat-message')).toHaveLength(1);
    expect(getChat).toHaveBeenLastCalledWith('ABC234', 'token-p1', 4);
  });

  it('keeps the draft after a failure and retries with the same message ID', async () => {
    const sendChat = vi.fn<GameApi['sendChat']>()
      .mockRejectedValueOnce(new ApiError('NETWORK_ERROR'))
      .mockResolvedValueOnce(message(9, 'p1', 'hello'));
    const { api } = live(makeGame(), { sendChat, getChat: async () => makeChat({ messages: [message(9, 'p1', 'hello')] }) });
    renderApp(PAGE, api, SEAT);
    await openChat();
    const input = screen.getByLabelText('Message the room');
    expect(input).toHaveFocus();
    expect(input).toHaveAttribute('maxlength', '300');
    expect(screen.getByRole('button', { name: 'Send' })).toBeDisabled();
    fireEvent.change(input, { target: { value: '  hello ' } });
    fireEvent.click(screen.getByRole('button', { name: 'Send' }));
    expect(await screen.findByRole('alert')).toHaveTextContent(/Can’t reach the game server/);
    expect(input).toHaveValue('  hello ');
    fireEvent.click(screen.getByRole('button', { name: 'Send' }));
    expect(await screen.findByTestId('chat-message')).toHaveTextContent(/Alice \(you\).*hello/);
    expect(input).toHaveValue('');
    expect(sendChat.mock.calls[0]![2]).toBe(sendChat.mock.calls[1]![2]);
    expect(sendChat.mock.calls[1]![3]).toBe('hello');
  });

  it('does not skip another player’s message that is older than one just sent', async () => {
    const { state, api } = live(makeGame({ chatLastId: 0 }), {
      sendChat: async () => message(6, 'p1', 'mine'),
      getChat: async (_code, _token, after) => makeChat({
        messages: [message(5, 'p2', 'theirs'), message(6, 'p1', 'mine')].filter((m) => m.id > after),
      }),
    });
    renderApp(PAGE, api, SEAT);
    await openChat();
    fireEvent.change(screen.getByLabelText('Message the room'), { target: { value: 'mine' } });
    fireEvent.click(screen.getByRole('button', { name: 'Send' }));
    await screen.findByText('mine');
    state.game = makeGame({ chatLastId: 6 });
    await screen.findByText('theirs', {}, POLL);
    expect(screen.getAllByTestId('chat-message').map((m) => m.querySelector('.chat__text')?.textContent)).toEqual(['theirs', 'mine']);
  });

  it('lets an eliminated player read but not post, and closes with Escape', async () => {
    const me = { ...makeGame().me, isActive: false };
    const { api } = live(makeGame({ me, chatLastId: 1 }), {
      getChat: async () => makeChat({ messages: [message(1, 'p2', 'secret plan')], canSend: false }),
    });
    renderApp(PAGE, api, SEAT);
    await openChat();
    expect(await screen.findByText('secret plan')).toBeVisible();
    expect(screen.queryByLabelText('Message the room')).not.toBeInTheDocument();
    fireEvent.keyDown(screen.getByRole('log'), { key: 'Escape' });
    expect(screen.queryByRole('log')).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Text Chat' })).toHaveFocus();
  });
});

describe('Skip Discussion', () => {
  const discussion = (readyCount: number, isReady: boolean) =>
    makeGame({ phase: 'DISCUSSION', round: 2, stateVersion: readyCount + 1, discussion: { readyCount, eligiblePlayers: 4, isReady } });

  it('records readiness for this round, shows the count and can be undone', async () => {
    const { state, api } = live(discussion(1, false));
    const setDiscussionReady = vi.fn(async (_c: string, _t: string, _r: number, ready: boolean) => {
      state.game = { ...discussion(ready ? 2 : 1, ready), stateVersion: state.game.stateVersion + 1 };
    });
    renderApp(PAGE, { ...api, setDiscussionReady }, SEAT);
    expect(await screen.findByTestId('ready-count')).toHaveTextContent('1 of 4 ready to vote');
    fireEvent.click(screen.getByRole('button', { name: 'Skip Discussion' }));
    await waitFor(() => expect(screen.getByTestId('ready-count')).toHaveTextContent('2 of 4 ready to vote'));
    expect(setDiscussionReady).toHaveBeenLastCalledWith('ABC234', 'token-p1', 2, true);
    expect(screen.getByTestId('game-phase')).toHaveTextContent('Discussion');
    fireEvent.click(screen.getByRole('button', { name: 'Keep discussing' }));
    await waitFor(() => expect(screen.getByTestId('ready-count')).toHaveTextContent('1 of 4 ready to vote'));
  });

  it('is not offered to eliminated players', async () => {
    const { api } = live({ ...discussion(0, false), me: { ...makeGame().me, isActive: false } });
    renderApp(PAGE, api, SEAT);
    expect(await screen.findByTestId('ready-count')).toBeVisible();
    expect(screen.queryByRole('button', { name: 'Skip Discussion' })).not.toBeInTheDocument();
  });
});

describe('Skip Vote', () => {
  const voting = { votesCast: 0, eligibleVoters: 4, hasVoted: false, myVote: null, canEliminate: true, threshold: 3 };

  it('asks for confirmation, abstains and is shown as different from a vote', async () => {
    const { state, api } = live(makeGame({ phase: 'VOTING', round: 3, voting }));
    const castVote = vi.fn(async () => {
      state.game = makeGame({ phase: 'VOTING', round: 3, stateVersion: 2, voting: { ...voting, votesCast: 1, hasVoted: true } });
      return { round: 3, phase: 'VOTING' as const, stateVersion: 2 };
    });
    renderApp(PAGE, { ...api, castVote }, SEAT);
    fireEvent.click(await screen.findByRole('button', { name: 'Skip Vote' }));
    expect(screen.getByText(/won’t vote against anyone/)).toBeVisible();
    fireEvent.click(screen.getByRole('button', { name: 'Change' }));
    expect(screen.getByRole('button', { name: 'Skip Vote' })).toHaveFocus();
    expect(castVote).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: 'Skip Vote' }));
    fireEvent.click(screen.getByRole('button', { name: 'Confirm skip' }));
    expect(await screen.findByText(/Vote skipped/)).toBeVisible();
    expect(castVote).toHaveBeenCalledExactlyOnceWith('ABC234', 'token-p1', 3, null);
    expect(screen.getByText('1 of 4 players have voted or skipped')).toBeVisible();
  });

  it('separates votes from skips in the round results', async () => {
    const { api } = live(makeGame({
      phase: 'ROUND_RESULTS', round: 3,
      lastRound: { round: 3, votesCast: 2, abstentions: 2, eliminatedPlayerId: null, eliminationRound: true },
    }));
    renderApp(PAGE, api, SEAT);
    expect(await screen.findByText(/2 vote\(s\) cast · 2 skipped/)).toBeVisible();
    expect(screen.getByText(/Nobody got the 3 of 4 votes needed/)).toBeVisible();
  });
});

describe('challenge-solved notification', () => {
  const solve = (challengeId: string, playerId: string) => ({ challengeId, playerId, points: 10 });
  const challenge = (stateVersion: number, solves: GameSnapshot['solves']) =>
    makeGame({ phase: 'CHALLENGE', stateVersion, solves, solvedCount: solves!.length });

  it('announces each new solve once, updates progress, and ignores ones from before loading', async () => {
    const getChallenges = vi.fn(async () => makeBoard());
    const { state, api } = live(challenge(1, [solve('CM01', 'p3')]), { getChallenges });
    renderApp(PAGE, api, SEAT);
    expect(await screen.findByText('1/10 solved · 8 to escape')).toBeVisible();
    expect(screen.queryByTestId('toast')).not.toBeInTheDocument();
    const before = getChallenges.mock.calls.length;

    state.game = challenge(2, [solve('CM01', 'p3'), solve('CM02', 'p2')]);
    const toast = await screen.findByTestId('toast', {}, POLL);
    expect(toast).toHaveTextContent('Challenge Solved!');
    expect(toast).toHaveTextContent('Bob successfully solved Challenge CM02.');
    expect(toast).toHaveTextContent('+10 points earned by Bob.');
    expect(screen.getByText('2/10 solved · 8 to escape')).toBeVisible();
    expect(getChallenges.mock.calls.length).toBeGreaterThan(before);

    fireEvent.click(within(toast).getByRole('button', { name: 'Dismiss notification' }));
    expect(screen.queryByTestId('toast')).not.toBeInTheDocument();
    state.game = { ...state.game, stateVersion: 3 };
    await act(() => new Promise((resolve) => setTimeout(resolve, 1200)));
    expect(screen.queryByTestId('toast')).not.toBeInTheDocument();
  });

  it('closes by itself after 4–5 seconds and survives the move to the results', async () => {
    const { state, api } = live(challenge(1, []));
    api.getResults = async () => ({
      winner: 'NON_MAFIA', reason: 'ESCAPED', solvedCount: 1, finalRound: 1, completedAt: '2026-12-03T18:00:00Z',
      players: makeGame().players.map((p, i) => ({ id: p.id, role: (['DETECTIVE', 'MAFIA', 'HACKER', 'CIVILIAN'] as const)[i]!, score: 0 })),
    });
    renderApp(PAGE, api, SEAT);
    await screen.findByText('0/10 solved · 8 to escape');
    state.game = { ...challenge(2, [solve('CM01', 'p2')]), phase: 'GAME_OVER', secondsRemaining: null, result: { winner: 'NON_MAFIA', reason: 'ESCAPED' } };
    const toast = await screen.findByTestId('toast', {}, POLL);
    const shown = Date.now();
    expect(await screen.findByTestId('winner')).toBeVisible();
    expect(toast).toBeInTheDocument();
    await waitFor(() => expect(screen.queryByTestId('toast')).not.toBeInTheDocument(), { timeout: 5500 });
    expect(Date.now() - shown).toBeGreaterThan(3900);
    expect(Date.now() - shown).toBeLessThan(5300);
  }, 12_000);
});

describe('Leave Game confirmation', () => {
  it('cancels without side effects, then leaves once and keeps the seat for reconnecting', async () => {
    const { api } = live(makeGame());
    renderApp(PAGE, api, SEAT);
    const leave = await screen.findByRole('button', { name: 'Leave game' });
    leave.focus();
    fireEvent.click(leave);
    const dialog = screen.getByRole('dialog', { name: 'Leave Game?' });
    expect(dialog).toHaveAccessibleDescription(/Your microphone and chat will disconnect.*you can rejoin from the homepage/);
    expect(within(dialog).getByRole('button', { name: 'Stay in Game' })).toHaveFocus();
    fireEvent.click(within(dialog).getByRole('button', { name: 'Stay in Game' }));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(leave).toHaveFocus();
    expect(screen.getByTestId('location')).toHaveTextContent(PAGE);
    expect(window.sessionStorage.getItem('codemafia.seat')).not.toBeNull();

    fireEvent.click(leave);
    const confirm = screen.getByRole('button', { name: 'Leave Game' });
    fireEvent.click(confirm);
    fireEvent.click(confirm);
    await waitFor(() => expect(screen.getByTestId('location')).toHaveTextContent(/^\/$/));
    expect(window.sessionStorage.getItem('codemafia.seat')).toBeNull();
    expect(JSON.parse(window.localStorage.getItem('codemafia.recentSeats')!)).toEqual([SEAT]);
    expect(api.leaveRoom).not.toHaveBeenCalled();
  });

  it('a refresh is not a departure: the seat stays and no question is asked', async () => {
    const { api } = live(makeGame());
    const view = renderApp(PAGE, api, SEAT);
    await screen.findByTestId('game-phase');
    const unload = new Event('beforeunload', { cancelable: true });
    window.dispatchEvent(unload);
    window.dispatchEvent(new Event('pagehide'));
    expect(unload.defaultPrevented).toBe(false);
    view.unmount();
    renderApp(PAGE, api);
    expect(await screen.findByTestId('game-phase')).toBeVisible();
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });
});

describe('mock API mirrors the server rules', () => {
  it('skips, abstains, chats and reports solves like the backend', async () => {
    let time = Date.parse('2026-12-03T18:00:00Z');
    const api = createMockApi({ latencyMs: 0, now: () => time, startPhase: 'CHALLENGE' });
    const host = await api.createRoom('Host');
    const code = host.roomCode;
    const seats = [host, await api.joinRoom(code, 'B'), await api.joinRoom(code, 'C'), await api.joinRoom(code, 'D')];
    await api.startGame(code, host.playerToken);
    await api.submitAnswer(code, seats[1]!.playerToken, 'CM01', '12', 1);
    const snap = () => api.getGame(code, host.playerToken);
    expect((await snap()).solves).toEqual([{ challengeId: 'CM01', playerId: seats[1]!.playerId, points: 10 }]);

    const sent = await api.sendChat(code, host.playerToken, 'id-1', ' hi  all ');
    expect(await api.sendChat(code, host.playerToken, 'id-1', 'hi all')).toEqual(sent);
    expect((await snap()).chatLastId).toBe(sent.id);
    expect((await api.getChat(code, seats[2]!.playerToken, 0)).messages).toEqual([expect.objectContaining({ text: 'hi all', playerName: 'Host' })]);
    for (let i = 2; i <= 5; i++) await api.sendChat(code, host.playerToken, `id-${i}`, 'x');
    await expect(api.sendChat(code, host.playerToken, 'id-6', 'x')).rejects.toMatchObject({ code: 'CHAT_RATE_LIMITED' });

    time += 120_000;
    expect((await snap()).discussion).toEqual({ readyCount: 0, eligiblePlayers: 4, isReady: false });
    for (const seat of seats.slice(0, 3)) await api.setDiscussionReady(code, seat.playerToken, 1, true);
    expect(await snap()).toMatchObject({ phase: 'DISCUSSION', discussion: { readyCount: 3, isReady: true } });
    await api.setDiscussionReady(code, seats[3]!.playerToken, 1, true);
    expect((await snap()).phase).toBe('VOTING');
    await api.castVote(code, host.playerToken, 1, null);
    expect((await snap()).voting).toMatchObject({ votesCast: 1, hasVoted: true, myVote: null });
    for (const seat of seats.slice(1)) await api.castVote(code, seat.playerToken, 1, null);
    expect(await snap()).toMatchObject({ phase: 'ROUND_RESULTS', lastRound: { votesCast: 0, abstentions: 4, eliminatedPlayerId: null } });
  });
});

it('does not submit a chat message twice while one is sending', async () => {
  const pending = deferred<ChatMessage>();
  const sendChat = vi.fn(() => pending.promise);
  const { api } = live(makeGame(), { sendChat });
  renderApp(PAGE, api, SEAT);
  fireEvent.click(await screen.findByRole('button', { name: 'Text Chat' }));
  const input = screen.getByLabelText('Message the room');
  fireEvent.change(input, { target: { value: 'once' } });
  fireEvent.submit(input.closest('form')!);
  fireEvent.submit(input.closest('form')!);
  expect(sendChat).toHaveBeenCalledOnce();
  pending.resolve(message(1, 'p1', 'once'));
  expect(await screen.findByTestId('chat-message')).toHaveTextContent('once');
});
