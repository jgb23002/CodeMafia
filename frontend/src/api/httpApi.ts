import { ApiError, toApiError, toErrorCode } from './errors';
import { isAvatarId } from '../lib/avatars';
import type { AvatarId } from '../lib/avatars';
import { MAX_PLAYERS, PHASES, ROLES } from './types';
import type {
  AbilityReceipt,
  AnswerResult,
  ApiErrorBody,
  AnswerType,
  ChallengeBoard,
  ChallengeDeck,
  ChallengeStatus,
  ChallengeType,
  TryRule,
  ChatMessage,
  GameApi,
  GamePhase,
  GameSnapshot,
  JoinResult,
  MatchResults,
  Phase,
  PrivateState,
  Role,
  Room,
  RoomStatus,
  SabotageAction,
  SabotageResult,
  StartResult,
  VoteResult,
  Winner,
  WinReason,
} from './types';

/*
 * Fetch client for Jiya's session and caller-private state contracts (API.md).
 * Wire format is snake_case; everything returned to the UI is camelCase.
 * Tokens travel only in the Authorization header and are never logged.
 */

// ---- Wire shapes (snake_case, exactly as the backend sends them) ----

interface RegistrationWire {
  session_id: string;
  room_code: string;
  player_id: string;
  player_token: string;
  is_host: boolean;
  phase: string;
  player_count: number;
}

interface AvatarWire {
  avatar_id?: unknown;
}

function avatar(wire: AvatarWire): { avatarId?: AvatarId } {
  return isAvatarId(wire.avatar_id) ? { avatarId: wire.avatar_id } : {};
}

function playerInput(name: string, avatarId?: AvatarId) {
  return { display_name: name, ...(avatarId ? { avatar_id: avatarId } : {}) };
}

interface LobbyWire {
  room_code: string;
  phase: string;
  host_player_id: string;
  players: (AvatarWire & { player_id: string; display_name: string; is_host: boolean; is_active: boolean; is_bot?: boolean })[];
  player_count: number;
  capacity: number;
  challenge_deck?: string;
  challenge_deck_name?: string;
}

interface MatchStatusWire {
  room_code: string;
  phase: Phase;
  players: (AvatarWire & { player_id: string; display_name: string; ready: boolean; connected: boolean; is_bot?: boolean })[];
  countdown_ends_at: string | null;
  server_time: string;
}

interface StartedGameWire {
  room_code: string;
  phase: string;
}

interface ChallengeWire {
  challenge_id: string;
  type: ChallengeType;
  prompt: string;
  status: ChallengeStatus;
  attempts_left: number;
  answer_type?: AnswerType;
  title?: string | null;
  background?: string | null;
  code?: string | null;
  options?: { id: string; text: string }[] | null;
  hint?: string | null;
  explanation?: string | null;
  correct_answer?: string | null;
  tries_left?: number | null;
  you_tried?: boolean;
}

interface ChallengeBoardWire {
  room_code: string;
  phase: GamePhase;
  round: number;
  solved_count: number;
  escape_target: number;
  total_challenges: number;
  deadline: string | null;
  seconds_remaining: number | null;
  challenges: ChallengeWire[];
  try_rule?: TryRule;
  clue_hidden_until?: string | null;
  winner: Winner | null;
}

interface AnswerResultWire {
  challenge_id: string;
  correct: boolean;
  solved_count: number;
  escape_target: number;
  attempts_left: number;
  tries_left?: number | null;
  already_solved?: boolean;
  penalty_seconds: number;
  deadline: string | null;
  seconds_remaining: number | null;
  phase: GamePhase;
  winner: Winner | null;
}

interface PrivateStateWire {
  room_code: string;
  phase: Phase;
  round: number;
  my_player_id: string;
  my_role: Role | null;
}

function toPrivateState(w: PrivateStateWire, code: string): PrivateState {
  const waiting = w.phase === 'WAITING';
  if (
    w.room_code !== code || !PHASES.includes(w.phase) ||
    typeof w.my_player_id !== 'string' || !w.my_player_id ||
    !Number.isInteger(w.round) ||
    (waiting ? w.my_role !== null || w.round !== 0 : !ROLES.includes(w.my_role as Role) || w.round < 1 || w.round > 5)
  ) throw new ApiError('UNKNOWN');
  return { roomCode: w.room_code, phase: w.phase, round: w.round, myPlayerId: w.my_player_id, myRole: w.my_role };
}

interface GameSnapshotWire {
  voice_enabled?: boolean;
  room_code: string;
  state_version: number;
  phase: Phase;
  round: number;
  final_round: number;
  phase_deadline: string | null;
  seconds_remaining: number | null;
  solved_count: number;
  escape_target: number;
  solves?: { challenge_id: string; player_id: string; points: number }[];
  chat_last_id?: number;
  me: { player_id: string; display_name: string; is_host: boolean; is_active: boolean; role: Role };
  players: (AvatarWire & { player_id: string; display_name: string; is_host: boolean; is_active: boolean; connected: boolean; is_bot?: boolean })[];
  discussion?: { ready_count: number; eligible_players: number; is_ready: boolean } | null;
  voting: {
    votes_cast: number;
    eligible_voters: number;
    has_voted: boolean;
    my_vote: string | null;
    can_eliminate: boolean;
    threshold: number;
  } | null;
  sabotage: { remaining: number; used_this_round: SabotageAction | null; can_act: boolean } | null;
  role_ability?: {
    remaining: number;
    options: NonNullable<GameSnapshot['roleAbility']>['options'];
    eligible_target_ids: string[];
    last_use: AbilityReceiptWire | null;
  } | null;
  system_events?: GameSnapshot['systemEvents'];
  effects: { time_reduced: boolean; clue_hidden_until: string | null };
  last_round: { round: number; votes_cast: number; abstentions?: number; eliminated_player_id: string | null; elimination_round: boolean } | null;
  result: { winner: Winner; reason: WinReason } | null;
}

interface AbilityReceiptWire {
  action: AbilityReceipt['action'];
  round: number;
  investigation: { player_id: string; display_name: string; is_mafia: boolean } | null;
  seconds_added: number | null;
}

function toAbilityReceipt(w: AbilityReceiptWire): AbilityReceipt {
  return {
    action: w.action,
    round: w.round,
    secondsAdded: w.seconds_added,
    investigation: w.investigation && {
      playerId: w.investigation.player_id,
      displayName: w.investigation.display_name,
      isMafia: w.investigation.is_mafia,
    },
  };
}

interface ChatPlayerWire extends AvatarWire {
  player_id: string;
  display_name: string;
  is_bot: boolean;
  is_active: boolean;
}

interface ChatMessageWire extends AvatarWire {
  message_id: number;
  player_id: string | null;
  display_name: string | null;
  is_bot: boolean;
  text: string;
  sent_at: string;
}

function toChatMessage(w: ChatMessageWire): ChatMessage {
  if (!w || !Number.isInteger(w.message_id) || typeof w.text !== 'string') throw new ApiError('UNKNOWN');
  return { id: w.message_id, playerId: w.player_id, playerName: w.display_name,
    ...avatar(w), isBot: w.is_bot, text: w.text, sentAt: w.sent_at };
}

interface ResultsWire {
  winner: Winner;
  reason: WinReason;
  solved_count: number;
  final_round: number;
  completed_at: string;
  players: (AvatarWire & { player_id: string; role: Role; score: number; is_bot?: boolean })[];
}

/** Reject anything that doesn't look like this room's snapshot, rather than render it. */
function toGameSnapshot(w: GameSnapshotWire, code: string): GameSnapshot {
  if (
    !w || w.room_code !== code || !PHASES.includes(w.phase) || !Number.isInteger(w.state_version) ||
    !Number.isInteger(w.round) || w.round < 1 || w.round > 5 || !w.me || !ROLES.includes(w.me.role) ||
    !Array.isArray(w.players)
  ) throw new ApiError('UNKNOWN');
  return {
    roomCode: w.room_code,
    stateVersion: w.state_version,
    voiceEnabled: w.voice_enabled,
    phase: w.phase,
    round: w.round,
    finalRound: w.final_round,
    phaseDeadline: w.phase_deadline,
    secondsRemaining: w.seconds_remaining,
    solvedCount: w.solved_count,
    escapeTarget: w.escape_target,
    solves: w.solves?.map((s) => ({ challengeId: s.challenge_id, playerId: s.player_id, points: s.points })),
    chatLastId: w.chat_last_id,
    me: { id: w.me.player_id, name: w.me.display_name, isHost: w.me.is_host, isActive: w.me.is_active, role: w.me.role },
    players: w.players.map((p) => ({
      id: p.player_id,
      name: p.display_name,
      isHost: p.is_host,
      isActive: p.is_active,
      connected: p.connected,
      ...avatar(p),
      ...(p.is_bot ? { isBot: true } : {}),
    })),
    discussion: w.discussion && {
      readyCount: w.discussion.ready_count,
      eligiblePlayers: w.discussion.eligible_players,
      isReady: w.discussion.is_ready,
    },
    voting: w.voting && {
      votesCast: w.voting.votes_cast,
      eligibleVoters: w.voting.eligible_voters,
      hasVoted: w.voting.has_voted,
      myVote: w.voting.my_vote,
      canEliminate: w.voting.can_eliminate,
      threshold: w.voting.threshold,
    },
    sabotage: w.sabotage && {
      remaining: w.sabotage.remaining,
      usedThisRound: w.sabotage.used_this_round,
      canAct: w.sabotage.can_act,
    },
    ...(w.role_ability ? { roleAbility: {
      remaining: w.role_ability.remaining,
      options: w.role_ability.options,
      eligibleTargetIds: w.role_ability.eligible_target_ids,
      lastUse: w.role_ability.last_use && toAbilityReceipt(w.role_ability.last_use),
    } } : {}),
    ...(w.system_events ? { systemEvents: w.system_events } : {}),
    effects: { timeReduced: w.effects.time_reduced, clueHiddenUntil: w.effects.clue_hidden_until },
    lastRound: w.last_round && {
      round: w.last_round.round,
      votesCast: w.last_round.votes_cast,
      ...(w.last_round.abstentions ? { abstentions: w.last_round.abstentions } : {}),
      eliminatedPlayerId: w.last_round.eliminated_player_id,
      eliminationRound: w.last_round.elimination_round,
    },
    result: w.result,
  };
}

function toResults(w: ResultsWire): MatchResults {
  return {
    winner: w.winner,
    reason: w.reason,
    solvedCount: w.solved_count,
    finalRound: w.final_round,
    completedAt: w.completed_at,
    players: w.players.map((p) => ({ id: p.player_id, role: p.role, score: p.score,
      ...avatar(p),
      ...(p.is_bot ? { isBot: true } : {}),
    })),
  };
}

// ---- Mapping ----

export function phaseToStatus(phase: string): RoomStatus {
  if (phase === 'WAITING') return 'waiting';
  if (phase === 'GAME_OVER') return 'finished';
  return 'in_progress';
}

function toJoinResult(w: RegistrationWire): JoinResult {
  return {
    sessionId: w.session_id,
    roomCode: w.room_code,
    playerId: w.player_id,
    playerToken: w.player_token,
    isHost: w.is_host,
    playerCount: w.player_count,
  };
}

function toRoom(w: LobbyWire): Room {
  return {
    code: w.room_code,
    status: phaseToStatus(w.phase),
    hostId: w.host_player_id,
    players: w.players.map((p) => ({
      id: p.player_id,
      name: p.display_name,
      isHost: p.is_host,
      isActive: p.is_active,
      ...avatar(p),
      ...(p.is_bot ? { isBot: true } : {}),
    })),
    maxPlayers: MAX_PLAYERS,
    expiresAt: null,
    ...(w.challenge_deck && w.challenge_deck_name
      ? { challengeDeck: { id: w.challenge_deck, name: w.challenge_deck_name } }
      : {}),
  };
}

function toStartResult(w: StartedGameWire): StartResult {
  return { roomCode: w.room_code, status: phaseToStatus(w.phase) };
}

function toChallengeBoard(w: ChallengeBoardWire): ChallengeBoard {
  return {
    roomCode: w.room_code,
    phase: w.phase,
    round: w.round,
    solvedCount: w.solved_count,
    escapeTarget: w.escape_target,
    totalChallenges: w.total_challenges,
    deadline: w.deadline,
    secondsRemaining: w.seconds_remaining,
    challenges: w.challenges.map((c) => ({
      id: c.challenge_id,
      type: c.type,
      prompt: c.prompt,
      status: c.status,
      attemptsLeft: c.attempts_left,
      answerType: c.answer_type,
      title: c.title,
      background: c.background,
      code: c.code,
      options: c.options,
      hint: c.hint,
      explanation: c.explanation,
      correctAnswer: c.correct_answer,
      triesLeft: c.tries_left,
      youTried: c.you_tried,
    })),
    // Gabriella's fields stay undefined for older servers and plain text challenges.
    tryRule: w.try_rule,
    clueHiddenUntil: w.clue_hidden_until ?? null,
    winner: w.winner,
  };
}

function toAnswerResult(w: AnswerResultWire): AnswerResult {
  return {
    challengeId: w.challenge_id,
    correct: w.correct,
    solvedCount: w.solved_count,
    escapeTarget: w.escape_target,
    attemptsLeft: w.attempts_left,
    triesLeft: w.tries_left,
    alreadySolved: w.already_solved,
    penaltySeconds: w.penalty_seconds,
    deadline: w.deadline,
    secondsRemaining: w.seconds_remaining,
    phase: w.phase,
    winner: w.winner,
  };
}

// ---- Client ----

export function createHttpApi(baseUrl: string, fetchImpl: typeof fetch = fetch): GameApi {
  const apiRoot = `${baseUrl.replace(/\/+$/, '')}/api`;
  const root = `${apiRoot}/sessions`;

  /** `path` is relative to /api/sessions; pass `url` instead for other API routes. */
  async function request<T>(path: string, init: { method: string; body?: unknown; token?: string; url?: string }): Promise<T> {
    const headers: Record<string, string> = { Accept: 'application/json' };
    if (init.body !== undefined) headers['Content-Type'] = 'application/json';
    if (init.token) headers.Authorization = `Bearer ${init.token}`;

    let res: Response;
    try {
      res = await fetchImpl(init.url ?? `${root}${path}`, {
        method: init.method,
        headers,
        body: init.body === undefined ? undefined : JSON.stringify(init.body),
        cache: 'no-store',
      });
    } catch (err) {
      throw toApiError(err);
    }

    if (res.status === 204) return undefined as T;
    const data: unknown = await res.json().catch(() => null);
    if (!res.ok) {
      const code = (data as Partial<ApiErrorBody> | null)?.error?.code;
      throw new ApiError(toErrorCode(code), res.status);
    }
    if (data === null) throw new ApiError('UNKNOWN', res.status);
    return data as T;
  }

  const seg = (code: string) => `/${encodeURIComponent(code)}`;

  return {
    async findMatch(name, token, avatarId) {
      return toJoinResult(await request<RegistrationWire>('/matchmaking', {
        method: 'POST', body: playerInput(name, avatarId), token,
      }));
    },
    async getMatch(code, token) {
      const wire = await request<MatchStatusWire>(`${seg(code)}/matchmaking`, { method: 'GET', token });
      return {
        code: wire.room_code,
        status: wire.phase === 'WAITING' ? 'waiting' : wire.phase === 'GAME_OVER' ? 'finished' : 'in_progress',
        hostId: '', maxPlayers: MAX_PLAYERS, expiresAt: null,
        publicMatch: { countdownEndsAt: wire.countdown_ends_at, serverTime: wire.server_time },
        players: wire.players.map((player) => ({
          id: player.player_id, name: player.display_name, isHost: false, isActive: true,
          ready: player.ready, connected: player.connected,
          ...avatar(player),
          ...(player.is_bot ? { isBot: true } : {}),
        })),
      };
    },
    async setMatchReady(code, token, ready) {
      await request(`${seg(code)}/ready`, { method: 'POST', body: { ready }, token });
    },
    async leaveWaitingRoom(code, token) {
      await request(`${seg(code)}/leave`, { method: 'POST', token });
    },
    voiceUrl(code) {
      const url = new URL(`${root}${seg(code)}/voice`, window.location.href);
      url.protocol = url.protocol === 'https:' ? 'wss:' : 'ws:';
      return url.href;
    },
    async reportVoice(code, token, playerId, category, channel = 'VOICE') {
      await request(`${seg(code)}/voice/reports`, {
        method: 'POST', body: { player_id: playerId, category, channel }, token,
      });
    },
    async createRoom(name, avatarId, challengeDeck) {
      const body = { ...playerInput(name, avatarId), ...(challengeDeck ? { challenge_deck: challengeDeck } : {}) };
      return toJoinResult(await request<RegistrationWire>('', { method: 'POST', body }));
    },
    async listChallengeDecks() {
      // Not under /api/sessions: loading the home page never touches session routes.
      const wire = await request<{ decks: ChallengeDeck[] }>('', { method: 'GET', url: `${apiRoot}/challenge-decks` });
      return wire.decks.map(({ id, name, description }) => ({ id, name, description }));
    },
    async joinRoom(code, name, token, avatarId) {
      return toJoinResult(
        await request<RegistrationWire>(`${seg(code)}/join`, { method: 'POST', body: playerInput(name, avatarId), token }),
      );
    },
    async getRoom(code, token) {
      return toRoom(await request<LobbyWire>(seg(code), { method: 'GET', token }));
    },
    async getPrivateState(code, token) {
      return toPrivateState(await request<PrivateStateWire>(`${seg(code)}/state`, { method: 'GET', token }), code);
    },
    async leaveRoom() {
      // No leave endpoint in the backend yet; the caller clears this tab's seat locally.
    },
    async startGame(code, token) {
      return toStartResult(await request<StartedGameWire>(`${seg(code)}/start`, { method: 'POST', body: {}, token }));
    },
    async getChallenges(code, token) {
      return toChallengeBoard(await request<ChallengeBoardWire>(`${seg(code)}/challenges`, { method: 'GET', token }));
    },
    async submitAnswer(code, token, challengeId, answer, round) {
      const body: Record<string, unknown> = { challenge_id: challengeId, answer };
      if (round !== undefined) body.round = round;
      return toAnswerResult(await request<AnswerResultWire>(`${seg(code)}/answers`, { method: 'POST', body, token }));
    },
    async getGame(code, token) {
      return toGameSnapshot(await request<GameSnapshotWire>(`${seg(code)}/game`, { method: 'GET', token }), code);
    },
    async castVote(code, token, round, candidateId): Promise<VoteResult> {
      const w = await request<{ round: number; phase: GamePhase; state_version: number }>(`${seg(code)}/votes`, {
        method: 'POST',
        body: candidateId === null ? { round, abstain: true } : { round, candidate_player_id: candidateId },
        token,
      });
      return { round: w.round, phase: w.phase, stateVersion: w.state_version };
    },
    async setDiscussionReady(code, token, round, ready) {
      await request(`${seg(code)}/discussion/ready`, { method: 'POST', body: { round, ready }, token });
    },
    async getChat(code, token, after) {
      const w = await request<{ messages: ChatMessageWire[]; players: ChatPlayerWire[]; can_send: boolean; voice_enabled: boolean }>(
        `${seg(code)}/chat?after=${after}`, { method: 'GET', token },
      );
      if (!Array.isArray(w.messages) || !Array.isArray(w.players)
        || typeof w.can_send !== 'boolean' || typeof w.voice_enabled !== 'boolean') throw new ApiError('UNKNOWN');
      return {
        messages: w.messages.map(toChatMessage),
        players: w.players.map((p) => ({ id: p.player_id, name: p.display_name, ...avatar(p),
          isBot: p.is_bot, isActive: p.is_active })),
        canSend: w.can_send,
        voiceEnabled: w.voice_enabled,
      };
    },
    async sendChat(code, token, clientId, text) {
      return toChatMessage(await request<ChatMessageWire>(`${seg(code)}/chat`, {
        method: 'POST', body: { client_id: clientId, text }, token,
      }));
    },
    async sabotage(code, token, round, action): Promise<SabotageResult> {
      const w = await request<{ round: number; action: SabotageAction; remaining_sabotages: number; state_version: number }>(
        `${seg(code)}/sabotage`,
        { method: 'POST', body: { round, action }, token },
      );
      return { round: w.round, action: w.action, remainingSabotages: w.remaining_sabotages, stateVersion: w.state_version };
    },
    async getResults(code, token) {
      return toResults(await request<ResultsWire>(`${seg(code)}/results`, { method: 'GET', token }));
    },
    async useRoleAbility(code, token, ability) {
      return toAbilityReceipt(await request<AbilityReceiptWire>(`${seg(code)}/role-abilities`, {
        method: 'POST',
        token,
        body: { round: ability.round, action: ability.action, request_id: ability.requestId,
          ...(ability.targetId ? { target_player_id: ability.targetId } : {}) },
      }));
    },
  };
}
