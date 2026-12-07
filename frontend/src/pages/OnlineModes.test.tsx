import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ApiError } from '../api/errors';
import type { GameSnapshot, JoinResult } from '../api/types';
import { SEAT, deferred, fakeApi, makeChat, makeGame, makeRoom, renderApp } from '../test/renderApp';

const PUBLIC_SEAT = { ...SEAT, mode: 'PUBLIC' as const };
const PLAY = '/room/ABC234/play';
const ROOM = '/room/ABC234';

describe('public matchmaking', () => {
  it('offers both modes, retries the same search, and cancels the allocated seat', async () => {
    const registration = deferred<JoinResult>();
    const findMatch = vi.fn()
      .mockRejectedValueOnce(new ApiError('NETWORK_ERROR'))
      .mockReturnValueOnce(registration.promise);
    const leaveWaitingRoom = vi.fn().mockResolvedValue(undefined);
    renderApp('/', {
      ...fakeApi(), findMatch, leaveWaitingRoom, getMatch: async () => makeRoom(1),
    });
    const user = userEvent.setup();
    const publicMode = screen.getByRole('region', { name: 'Public Game' });
    const privateMode = screen.getByRole('region', { name: 'Private Game' });
    expect(within(privateMode).getByRole('button', { name: 'Create Private Room' })).toBeEnabled();
    expect(within(privateMode).getByRole('button', { name: 'Join Private Room' })).toBeEnabled();
    await user.type(screen.getByLabelText('Your name'), 'Alice');
    await user.click(within(publicMode).getByRole('button', { name: 'Find a Match' }));
    expect(await screen.findByRole('alert')).toBeInTheDocument();
    await user.click(within(publicMode).getByRole('button', { name: 'Find a Match' }));
    expect(screen.getByRole('button', { name: /Finding available matches/ })).toBeDisabled();
    expect(findMatch).toHaveBeenCalledTimes(2);
    const searchToken = findMatch.mock.calls[0]?.[1];
    expect(searchToken).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect(findMatch).toHaveBeenLastCalledWith('Alice', searchToken);
    registration.resolve({ ...SEAT, sessionId: 'session', isHost: true, playerCount: 1 });
    expect(await screen.findByText('Waiting for more players — 1/4.')).toBeVisible();
    expect(within(screen.getByRole('list', { name: 'Matchmaking seats' })).getAllByRole('listitem')).toHaveLength(4);
    await user.click(screen.getByRole('button', { name: 'Cancel matchmaking' }));
    expect(leaveWaitingRoom).toHaveBeenCalledWith(SEAT.roomCode, SEAT.playerToken);
    await waitFor(() => expect(screen.getByTestId('location')).toHaveTextContent(/^\/$/));
  });

  it('uses the server state to start a public match without a private-host button', async () => {
    const waiting = makeRoom(4);
    let room = waiting;
    const setMatchReady = vi.fn(async () => { room = { ...waiting, status: 'in_progress' }; });
    renderApp(ROOM, {
      ...fakeApi(), getMatch: async () => room, setMatchReady,
    }, PUBLIC_SEAT);
    expect(screen.queryByRole('button', { name: 'Start game' })).not.toBeInTheDocument();
    fireEvent.click(await screen.findByRole('button', { name: 'I’m ready' }));
    expect(setMatchReady).toHaveBeenCalledWith(SEAT.roomCode, SEAT.playerToken, true);
    await waitFor(() => expect(screen.getByTestId('location')).toHaveTextContent(`${ROOM}/role`));
  });
});

class VoiceSocket {
  static readonly OPEN = 1;
  static latest: VoiceSocket;
  readyState = 1;
  onmessage?: (event: { data: string }) => void;
  onclose?: (event?: { code: number }) => void;
  onerror?: () => void;
  onopen?: () => void;
  readonly send = vi.fn();
  readonly close = vi.fn();

  constructor() { VoiceSocket.latest = this; }
}

function microphone() {
  const track = { enabled: true, stop: vi.fn(), onended: null as (() => void) | null };
  const getUserMedia = vi.fn().mockResolvedValue({
    getAudioTracks: () => [track],
    getTracks: () => [track],
  });
  vi.stubGlobal('RTCPeerConnection', class {});
  vi.stubGlobal('WebSocket', VoiceSocket);
  vi.stubGlobal('AudioContext', undefined);
  vi.stubGlobal('navigator', Object.create(window.navigator, { mediaDevices: { value: { getUserMedia } } }));
  return { track, getUserMedia };
}

describe('voice controls', () => {
  const discussion = makeGame({ phase: 'DISCUSSION', secondsRemaining: 30 });
  const voiceUrl = () => 'wss://api.example.org/voice';

  afterEach(() => vi.unstubAllGlobals());

  const openVoice = async () => {
    fireEvent.click(await screen.findByRole('button', { name: 'Voice Chat' }));
    await screen.findByRole('button', { name: 'Join voice' });
  };

  it('checks the microphone locally before joining and promptly stops capture', async () => {
    const { track, getUserMedia } = microphone();
    renderApp(PLAY, { ...fakeApi({ getGame: async () => makeGame() }), voiceUrl }, SEAT);
    await openVoice();
    fireEvent.click(screen.getByRole('button', { name: 'Test microphone' }));
    expect(await screen.findByText(/Microphone is available/)).toBeVisible();
    expect(getUserMedia).toHaveBeenCalledOnce();
    expect(track.stop).toHaveBeenCalledOnce();
    expect(screen.getByRole('button', { name: 'Join voice' })).toBeVisible();
  });

  it('asks on demand, handles denial and missing microphone, and keeps gameplay available', async () => {
    const { getUserMedia } = microphone();
    getUserMedia.mockRejectedValueOnce(new DOMException('Denied', 'NotAllowedError'));
    getUserMedia.mockRejectedValueOnce(new DOMException('Missing', 'NotFoundError'));
    let game = discussion;
    renderApp(PLAY, { ...fakeApi({ getGame: async () => game }), voiceUrl }, SEAT);
    await openVoice();
    const enable = screen.getByRole('button', { name: 'Join voice' });
    expect(getUserMedia).not.toHaveBeenCalled();
    fireEvent.click(enable);
    expect(await screen.findByRole('alert')).toHaveTextContent(/permission was denied/);
    expect(getUserMedia).toHaveBeenCalledWith({ audio: {
      echoCancellation: true, noiseSuppression: true, autoGainControl: true,
    }, video: false });
    fireEvent.click(screen.getByRole('button', { name: 'Reconnect voice' }));
    expect(await screen.findByRole('alert')).toHaveTextContent(/No microphone was found/);
    game = makeGame({ stateVersion: 2, phase: 'VOTING' });
    expect(await screen.findByRole('heading', { name: 'Suspicion Voting' }, { timeout: 2000 })).toBeVisible();
    // Voice belongs to the match, so the next phase keeps offering it.
    expect(screen.getByRole('button', { name: 'Reconnect voice' })).toBeVisible();
  });

  it('starts muted, supports mute and deafen, and releases the microphone after a signaling failure', async () => {
    const { track } = microphone();
    renderApp(PLAY, { ...fakeApi({ getGame: async () => discussion }), voiceUrl }, SEAT);
    await openVoice();
    fireEvent.click(screen.getByRole('button', { name: 'Join voice' }));
    await screen.findByText('Connecting voice…');
    const socket = VoiceSocket.latest;
    socket.onopen?.();
    expect(socket.send).toHaveBeenCalledWith(JSON.stringify({ type: 'auth', token: SEAT.playerToken }));
    socket.onmessage?.({ data: JSON.stringify({
      type: 'welcome', player_id: SEAT.playerId, peers: [], ice_servers: [], relay_only: false,
    }) });
    const unmute = await screen.findByRole('button', { name: 'Unmute microphone' });
    expect(track.enabled).toBe(false);
    fireEvent.click(unmute);
    expect(track.enabled).toBe(true);
    fireEvent.click(screen.getByRole('button', { name: /^Deafen$/ }));
    expect(screen.getByRole('button', { name: 'Undeafen' })).toHaveAttribute('aria-pressed', 'true');
    fireEvent.click(screen.getByRole('button', { name: 'Mute microphone' }));
    expect(track.enabled).toBe(false);
    socket.onclose?.();
    expect(await screen.findByRole('alert')).toHaveTextContent(/Voice disconnected/);
    expect(track.stop).toHaveBeenCalledOnce();
    expect(socket.close).toHaveBeenCalledOnce();
  });

  const welcome = () => VoiceSocket.latest.onmessage?.({ data: JSON.stringify({
    type: 'welcome', player_id: SEAT.playerId, peers: [], ice_servers: [], relay_only: false,
  }) });

  it('keeps one session through phases, recovers from a dropped network and releases the microphone on leave', async () => {
    const { track, getUserMedia } = microphone();
    let game = discussion;
    renderApp(PLAY, { ...fakeApi({ getGame: async () => game }), voiceUrl }, SEAT);
    await openVoice();
    fireEvent.click(screen.getByRole('button', { name: 'Join voice' }));
    await screen.findByText('Connecting voice…');
    const first = VoiceSocket.latest;
    welcome();
    fireEvent.click(await screen.findByRole('button', { name: 'Unmute microphone' }));

    game = makeGame({ stateVersion: 2, phase: 'SABOTAGE', round: 2 });
    expect(await screen.findByText('Round 2 of 5', {}, { timeout: 2000 })).toBeVisible();
    expect(screen.getByText('Voice connected')).toBeVisible();
    expect(first.close).not.toHaveBeenCalled();

    first.onclose?.({ code: 1006 });
    expect(await screen.findByText(/Reconnecting voice…/)).toBeVisible();
    await waitFor(() => expect(VoiceSocket.latest).not.toBe(first), { timeout: 2000 });
    welcome();
    expect(await screen.findByText('Voice connected')).toBeVisible();
    expect(screen.getByRole('button', { name: 'Mute microphone' })).toBeVisible();
    expect(track.stop).not.toHaveBeenCalled();
    expect(getUserMedia).toHaveBeenCalledOnce();

    fireEvent.click(screen.getByRole('button', { name: 'Leave game' }));
    expect(track.stop).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: 'Leave Game' }));
    await waitFor(() => expect(track.stop).toHaveBeenCalledOnce());
    expect(VoiceSocket.latest.close).toHaveBeenCalledOnce();
  });

  it('does not fight another tab that took over the seat', async () => {
    const { track } = microphone();
    renderApp(PLAY, { ...fakeApi({ getGame: async () => discussion }), voiceUrl }, SEAT);
    await openVoice();
    fireEvent.click(screen.getByRole('button', { name: 'Join voice' }));
    await screen.findByText('Connecting voice…');
    welcome();
    await screen.findByText('Voice connected');
    VoiceSocket.latest.onclose?.({ code: 4001 });
    expect(await screen.findByRole('button', { name: 'Reconnect voice' })).toBeVisible();
    expect(track.stop).toHaveBeenCalledOnce();
  });

  it.each([
    { voiceEnabled: false },
    { me: { ...discussion.me, isActive: false } },
  ] satisfies Partial<GameSnapshot>[])('does not offer the microphone with %j', async (overrides) => {
    const { getUserMedia } = microphone();
    renderApp(PLAY, { ...fakeApi({
      getGame: async () => ({ ...discussion, ...overrides }),
      getChat: async () => makeChat({ canSend: overrides.me?.isActive ?? true, voiceEnabled: overrides.voiceEnabled ?? true }),
    }), voiceUrl }, SEAT);
    expect(await screen.findByText('Talk it over')).toBeVisible();
    fireEvent.click(screen.getByRole('button', { name: 'Voice Chat' }));
    expect(screen.queryByRole('button', { name: 'Join voice' })).not.toBeInTheDocument();
    expect(getUserMedia).not.toHaveBeenCalled();
  });
});
