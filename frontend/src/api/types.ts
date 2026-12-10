/**
 * Frontend domain types. Shapes follow Jiya's implemented session contract
 * (API.md, /api/sessions), converted to camelCase by the API clients.
 *
 * Anything marked PROPOSED is not in the backend yet and only exists in the mock.
 */

import type { AvatarId } from '../lib/avatars';

export const MAX_PLAYERS = 4;
export const ROLES = ['MAFIA', 'DETECTIVE', 'HACKER', 'CIVILIAN'] as const;
export type Role = (typeof ROLES)[number];
export const PHASES = ['WAITING', 'SABOTAGE', 'CHALLENGE', 'DISCUSSION', 'VOTING', 'ROUND_RESULTS', 'GAME_OVER'] as const;
export type Phase = (typeof PHASES)[number];

/** This caller's private state. Contains no roster or other players' assignments. */
export interface PrivateState {
  roomCode: string;
  phase: Phase;
  round: number;
  myPlayerId: string;
  myRole: Role | null;
}

/**
 * Client-side lifecycle derived from the backend `phase`:
 * WAITING -> waiting, GAME_OVER -> finished, every other phase -> in_progress.
 * `expired` is PROPOSED, not in backend (mock only).
 */
export type RoomStatus = 'waiting' | 'in_progress' | 'finished' | 'expired';

export interface Player {
  isBot?: boolean;
  avatarId?: AvatarId;
  id: string;
  name: string;
  isHost: boolean;
  isActive: boolean;
  connected?: boolean;
  ready?: boolean;
}

export interface Room {
  code: string;
  status: RoomStatus;
  hostId: string;
  publicMatch?: { countdownEndsAt: string | null; serverTime: string };
  players: Player[];
  maxPlayers: typeof MAX_PLAYERS;
  /** PROPOSED, not in backend: ISO timestamp when an unstarted room expires. Always null from the real API. */
  expiresAt: string | null;
  /** Challenge deck the host chose. Absent from servers before decks existed (Classic). */
  challengeDeck?: { id: string; name: string };
}

/** The original deck. Every public match and every room without a choice plays it. */
export const STANDARD_DECK = 'STANDARD';

/** A challenge deck a host can choose for a private room. */
export interface ChallengeDeck {
  id: string;
  name: string;
  description: string;
}

/** Returned by create and join. The token is private to this tab: never log it or put it in a URL. */
export interface JoinResult {
  sessionId: string;
  roomCode: string;
  playerId: string;
  playerToken: string;
  isHost: boolean;
  playerCount: number;
}

export interface StartResult {
  roomCode: string;
  status: RoomStatus;
}

export type ApiErrorCode =
  // Backend session codes (API.md)
  | 'PUBLIC_MATCH_ONLY'
  | 'DECK_UNAVAILABLE'
  | 'QUEUE_ENDED'
  | 'MATCHMAKING_DISABLED'
  | 'MATCHMAKING_UNAVAILABLE'
  | 'RATE_LIMITED'
  | 'INVALID_REPORT_TARGET'
  | 'HTTP_ERROR'
  | 'UNAUTHORIZED'
  | 'NOT_ROOM_MEMBER'
  | 'HOST_ONLY'
  | 'ROOM_NOT_FOUND'
  | 'ROOM_FULL'
  | 'ALREADY_JOINED'
  | 'GAME_ALREADY_STARTED'
  | 'FOUR_PLAYERS_REQUIRED'
  | 'INACTIVE_PLAYERS'
  | 'ROLES_ALREADY_ASSIGNED'
  | 'STATE_CONFLICT'
  | 'INVALID_REQUEST'
  | 'INVALID_ROOM_CODE'
  | 'ROOM_CREATION_FAILED'
  | 'IDENTITY_CREATION_FAILED'
  | 'PERSISTENCE_ERROR'
  | 'INTERNAL_ERROR'
  // Backend challenge codes (Gabriella's answer/progress endpoints)
  | 'GAME_NOT_STARTED'
  | 'WRONG_PHASE'
  | 'PLAYER_ELIMINATED'
  | 'CHALLENGE_NOT_FOUND'
  | 'CHALLENGE_RESOLVED'
  | 'TIME_EXPIRED'
  | 'ATTEMPT_LIMIT'
  | 'INVALID_ANSWER'
  | 'ROLE_UNAVAILABLE'
  // Round engine, voting, sabotage and results
  | 'STALE_STATE'
  | 'DUPLICATE_VOTE'
  | 'INELIGIBLE_CANDIDATE'
  | 'CANDIDATE_NOT_FOUND'
  | 'MAFIA_ONLY'
  | 'ABILITY_ROLE'
  | 'ABILITY_USED'
  | 'ABILITY_LOCKED'
  | 'ABILITY_TARGET'
  | 'ABILITY_NO_SABOTAGE'
  | 'ABILITY_CHALLENGE_CLOSED'
  | 'ABILITY_GAME_OVER'
  | 'ABILITY_REQUEST_CONFLICT'
  | 'SABOTAGE_LIMIT'
  | 'INVALID_SABOTAGE'
  | 'GAME_NOT_OVER'
  | 'INVALID_MESSAGE'
  | 'CHAT_RATE_LIMITED'
  // PROPOSED, not in backend (mock only)
  | 'ROOM_EXPIRED'
  // Client-side
  | 'NETWORK_ERROR'
  | 'UNKNOWN';

/** Backend game phases, as sent on the wire. Alias of Phase (single source: PHASES). */
export type GamePhase = Phase;

export type ChallengeType = 'CODING' | 'ESCAPE';

/** OPEN: can be answered now. SOLVED: someone on the team got it. CLOSED: time ran out or the phase moved on. */
export type ChallengeStatus = 'OPEN' | 'SOLVED' | 'CLOSED';

export type Winner = 'NON_MAFIA' | 'MAFIA';

/** One challenge as players see it. The answer key never leaves the server. */
/** How a challenge is answered (Gabriella's challenge formats). Plain text by default. */
export type AnswerType = 'TEXT' | 'NUMBER' | 'CHOICE';
/** PER_PLAYER: 3 tries per player (team rule). TEAM_SHARED: Gabriella's PROPOSED shared tries. */
export type TryRule = 'PER_PLAYER' | 'TEAM_SHARED';

export interface ChallengeOption {
  id: string;
  text: string;
}

export interface Challenge {
  id: string;
  type: ChallengeType;
  prompt: string;
  status: ChallengeStatus;
  /** Tries this player has left on this challenge (max 3; max 1 with TEAM_SHARED). */
  attemptsLeft: number;
  /* ---- Optional display fields (plain text challenges leave them empty) ---- */
  answerType?: AnswerType;
  title?: string | null;
  background?: string | null;
  /** Code shown with line numbers ("which line?" questions count blank lines too). */
  code?: string | null;
  options?: ChallengeOption[] | null;
  hint?: string | null;
  /** Only once nobody can answer the challenge anymore. */
  explanation?: string | null;
  correctAnswer?: string | null;
  /** TEAM_SHARED only: the team's remaining tries on this challenge. */
  triesLeft?: number | null;
  youTried?: boolean;
}

/** The current round's challenges plus the team's escape progress. */
export interface ChallengeBoard {
  roomCode: string;
  phase: GamePhase;
  round: number;
  solvedCount: number;
  /** Solves needed to escape (8). */
  escapeTarget: number;
  /** Challenges in the whole game (10). */
  totalChallenges: number;
  /** ISO timestamp when the shared challenge timer ends, or null if no timer is running. */
  deadline: string | null;
  /** Seconds left on the shared timer when the server answered, or null. */
  secondsRemaining: number | null;
  challenges: Challenge[];
  /** Which try rule the server uses. Older servers omit it (PER_PLAYER). */
  tryRule?: TryRule;
  /** Set while a HIDE_CLUE sabotage masks the escape prompt. */
  clueHiddenUntil?: string | null;
  winner: Winner | null;
}

/** What the server says after one answer. */
export interface AnswerResult {
  challengeId: string;
  correct: boolean;
  solvedCount: number;
  escapeTarget: number;
  attemptsLeft: number;
  /** TEAM_SHARED only: the team's tries left after this answer. */
  triesLeft?: number | null;
  /** TEAM_SHARED only: correct, but a teammate already solved it (never counted twice). */
  alreadySolved?: boolean;
  /** Seconds taken off the shared timer by this answer (15 when wrong, else 0). */
  penaltySeconds: number;
  deadline: string | null;
  secondsRemaining: number | null;
  phase: GamePhase;
  winner: Winner | null;
}

export type SabotageAction = 'HIDE_CLUE' | 'REDUCE_TIME';
export type RoleAbilityAction = 'INVESTIGATE' | 'RECOVER_CLUE' | 'RESTORE_TIME' | 'EXTEND_TIME';
export type AbilityAvailability = 'AVAILABLE' | 'ELIMINATED' | 'FINISHED' | 'USED' | 'LOCKED_ROUND' |
  'WRONG_PHASE' | 'NO_TARGET' | 'NO_SABOTAGE' | 'CHALLENGE_CLOSED';
export type SystemAbilityEvent = { round: number; action: Exclude<RoleAbilityAction, 'INVESTIGATE'> };

export interface AbilityReceipt {
  action: RoleAbilityAction;
  round: number;
  investigation: { playerId: string; displayName: string; isMafia: boolean } | null;
  secondsAdded: number | null;
}

export interface RoleAbilityRequest {
  action: RoleAbilityAction;
  round: number;
  requestId: string;
  targetId?: string;
}
export type WinReason = 'ESCAPED' | 'MAFIA_ELIMINATED' | 'MAFIA_PARITY' | 'ROUND_LIMIT';

export interface GamePlayer {
  isBot?: boolean;
  avatarId?: AvatarId;
  id: string;
  name: string;
  isHost: boolean;
  /** False once voted out. */
  isActive: boolean;
  /** Polled the server in the last few seconds. Disconnects never pause the game. */
  connected: boolean;
}

/** One challenge's first validated solve. Carries no answer and no role. */
export interface Solve {
  challengeId: string;
  playerId: string;
  points: number;
}

export interface ChatMessage {
  /** Increases within a room; also the cursor for fetching newer messages. */
  id: number;
  playerId: string | null;
  playerName: string | null;
  avatarId?: AvatarId;
  isBot?: boolean;
  text: string;
  sentAt: string;
}

export interface ChatPlayer {
  id: string;
  name: string;
  avatarId?: AvatarId;
  isBot: boolean;
  isActive: boolean;
}

export interface ChatHistory {
  messages: ChatMessage[];
  players: ChatPlayer[];
  canSend: boolean;
  voiceEnabled: boolean;
}

/**
 * The synchronized game state, as this caller may see it (GET /game).
 * Every browser in the room gets the same phase/round/deadline/version;
 * `me.role`, private action state and the caller's ballot are seat-scoped.
 */
export interface GameSnapshot {
  voiceEnabled?: boolean;
  roomCode: string;
  /** Increases on every server change. The UI never replaces a newer snapshot with an older one. */
  stateVersion: number;
  phase: GamePhase;
  round: number;
  finalRound: number;
  phaseDeadline: string | null;
  secondsRemaining: number | null;
  solvedCount: number;
  escapeTarget: number;
  solves?: Solve[];
  /** Newest chat message in the room. Chat is fetched only when this grows. */
  chatLastId?: number;
  me: { id: string; name: string; isHost: boolean; isActive: boolean; role: Role };
  players: GamePlayer[];
  /** Skip Discussion progress; only during DISCUSSION. */
  discussion?: { readyCount: number; eligiblePlayers: number; isReady: boolean } | null;
  voting: {
    /** Completed ballots, including skipped votes. */
    votesCast: number;
    eligibleVoters: number;
    hasVoted: boolean;
    /** Null with hasVoted means this player skipped the vote. */
    myVote: string | null;
    canEliminate: boolean;
    threshold: number;
  } | null;
  /** Only in the Mafia player's own snapshot. */
  sabotage: { remaining: number; usedThisRound: SabotageAction | null; canAct: boolean } | null;
  roleAbility?: {
    remaining: number;
    options: Partial<Record<RoleAbilityAction, AbilityAvailability>>;
    eligibleTargetIds: string[];
    lastUse: AbilityReceipt | null;
  } | null;
  systemEvents?: SystemAbilityEvent[];
  effects: { timeReduced: boolean; clueHiddenUntil: string | null };
  lastRound: { round: number; votesCast: number; abstentions?: number; eliminatedPlayerId: string | null; eliminationRound: boolean } | null;
  result: { winner: Winner; reason: WinReason } | null;
}

export interface VoteResult {
  round: number;
  phase: GamePhase;
  stateVersion: number;
}

export interface SabotageResult {
  round: number;
  action: SabotageAction;
  remainingSabotages: number;
  stateVersion: number;
}

export interface MatchResults {
  winner: Winner;
  reason: WinReason;
  solvedCount: number;
  finalRound: number;
  completedAt: string;
  /** Roles are revealed to room members only after GAME_OVER. */
  players: { id: string; role: Role; score: number; isBot?: boolean; avatarId?: AvatarId }[];
}

/** Wire error envelope: { "error": { "code", "message", "details" } } */
export interface ApiErrorBody {
  error: { code: string; message: string; details?: Record<string, unknown> };
}

/**
 * The API surface the UI depends on. Implemented by httpApi (real server) and,
 * for local development and tests, an in-memory mock.
 */
export type VoiceReportCategory = 'HARASSMENT' | 'HATE' | 'THREATS' | 'OTHER';

export interface GameApi {
  findMatch?(name: string, searchToken: string, avatarId?: AvatarId): Promise<JoinResult>;
  getMatch?(code: string, token: string): Promise<Room>;
  setMatchReady?(code: string, token: string, ready: boolean): Promise<void>;
  leaveWaitingRoom?(code: string, token: string): Promise<void>;
  voiceUrl?(code: string): string;
  reportVoice?(code: string, token: string, playerId: string, category: VoiceReportCategory, channel?: 'TEXT' | 'VOICE'): Promise<void>;
  /** `challengeDeck` is a deck ID from listChallengeDecks; omitted means the Classic deck. */
  createRoom(name: string, avatarId?: AvatarId, challengeDeck?: string): Promise<JoinResult>;
  /** Decks available for private rooms. Optional: without it, only Classic is offered. */
  listChallengeDecks?(): Promise<ChallengeDeck[]>;
  joinRoom(code: string, name: string, token?: string, avatarId?: AvatarId): Promise<JoinResult>;
  getRoom(code: string, token: string): Promise<Room>;
  getPrivateState(code: string, token: string): Promise<PrivateState>;
  /** No backend endpoint yet: the HTTP client resolves without a request and the caller clears the local seat. */
  leaveRoom(code: string, token: string): Promise<void>;
  startGame(code: string, token: string): Promise<StartResult>;
  /** Current round's challenges and the team's progress. Never includes answers. */
  getChallenges(code: string, token: string): Promise<ChallengeBoard>;
  /**
   * Submit one answer. The server checks it; wrong answers cost the team 15 seconds.
   * `round` is the round this screen shows; the server rejects it (STALE_STATE) if the game moved on.
   */
  submitAnswer(code: string, token: string, challengeId: string, answer: string, round?: number): Promise<AnswerResult>;
  /** Synchronized game state. Polling it also lets the server apply due phase changes. */
  getGame(code: string, token: string): Promise<GameSnapshot>;
  /** `candidateId` null skips the vote (an explicit abstention). Final either way. */
  castVote(code: string, token: string, round: number, candidateId: string | null): Promise<VoteResult>;
  /** Agree (or stop agreeing) to end this round's discussion early. */
  setDiscussionReady(code: string, token: string, round: number, ready: boolean): Promise<void>;
  /** Messages after a cursor, oldest first. `after` 0 returns the newest page. */
  getChat(code: string, token: string, after: number): Promise<ChatHistory>;
  /** `clientId` identifies one message, so retrying a failed send can't post it twice. */
  sendChat(code: string, token: string, clientId: string, text: string): Promise<ChatMessage>;
  sabotage(code: string, token: string, round: number, action: SabotageAction): Promise<SabotageResult>;
  useRoleAbility?(code: string, token: string, request: RoleAbilityRequest): Promise<AbilityReceipt>;
  /** Final results with every role. Only after GAME_OVER (409 GAME_NOT_OVER before). */
  getResults(code: string, token: string): Promise<MatchResults>;
}
