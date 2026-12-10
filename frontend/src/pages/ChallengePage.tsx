import { ChallengePrompt } from '../components/game/ChallengePrompt';
import { challengeObjective, missionName } from '../lib/missions';
import { useEffect, useId, useRef, useState } from 'react';
import type { FormEvent } from 'react';
import { Link, Navigate, useNavigate, useParams } from 'react-router-dom';
import { useApi } from '../api/ApiProvider';
import type { AnswerResult, Challenge, ChallengeBoard, TryRule } from '../api/types';
import { Banner } from '../components/Banner';
import { Button } from '../components/Button';
import { ErrorState } from '../components/ErrorState';
import { LoadingState } from '../components/Spinner';
import { useChallengeBoard } from '../hooks/useChallengeBoard';
import { useMutation } from '../hooks/useMutation';
import { normalizeCode } from '../lib/validation';
import { useSession } from '../session/SessionProvider';

/** Seconds -> "m:ss". */
export function formatClock(seconds: number): string {
  const safe = Math.max(0, Math.floor(seconds));
  return `${Math.floor(safe / 60)}:${String(safe % 60).padStart(2, '0')}`;
}

const WARNING_SECONDS = 30;

/** Fold one answer result into the board so the screen updates before the next poll. */
function applyResult(board: ChallengeBoard, result: AnswerResult): ChallengeBoard {
  return {
    ...board,
    phase: result.phase,
    solvedCount: result.solvedCount,
    escapeTarget: result.escapeTarget,
    deadline: result.deadline,
    secondsRemaining: result.secondsRemaining,
    winner: result.winner,
    challenges: board.challenges.map(
      (c): Challenge =>
        c.id === result.challengeId
          ? {
              ...c,
              attemptsLeft: result.attemptsLeft,
              triesLeft: result.triesLeft ?? c.triesLeft,
              youTried: c.triesLeft != null ? true : c.youTried,
              status: result.correct ? 'SOLVED' : c.status,
            }
          : c,
    ),
  };
}

/** Counts down locally from the server's last `secondsRemaining`, resyncing on every poll. */
export function useCountdown(secondsRemaining: number | null | undefined, syncKey: unknown): number | null {
  const [left, setLeft] = useState<number | null>(secondsRemaining ?? null);

  useEffect(() => {
    setLeft(secondsRemaining ?? null);
    if (secondsRemaining == null || secondsRemaining <= 0) return;
    const timer = setInterval(() => {
      setLeft((s) => (s == null ? s : Math.max(0, s - 1)));
    }, 1000);
    return () => clearInterval(timer);
  }, [secondsRemaining, syncKey]);

  return left;
}

function Timer({ seconds }: { seconds: number | null }) {
  if (seconds == null) return <p className="challenge-timer challenge-timer--idle">No timer running</p>;
  if (seconds <= 0) {
    return (
      <p className="challenge-timer challenge-timer--done" role="status">
        Time’s up
      </p>
    );
  }
  const warning = seconds <= WARNING_SECONDS;
  return (
    <p className={`challenge-timer${warning ? ' challenge-timer--warning' : ''}`} aria-label={`Time left ${formatClock(seconds)}`}>
      <span className="challenge-timer__label">Time left</span>
      <span className="challenge-timer__value">{formatClock(seconds)}</span>
    </p>
  );
}

function Progress({ solved, target, total }: { solved: number; target: number; total: number }) {
  const pct = total > 0 ? Math.min(100, (solved / total) * 100) : 0;
  const targetPct = total > 0 ? Math.min(100, (target / total) * 100) : 0;
  return (
    <section className="escape-progress" aria-labelledby="escape-progress-label">
      <p id="escape-progress-label" className="escape-progress__label">
        {solved} / {total} solved — {target} to escape
      </p>
      <div
        className="escape-progress__track"
        role="progressbar"
        aria-labelledby="escape-progress-label"
        aria-valuemin={0}
        aria-valuemax={total}
        aria-valuenow={solved}
      >
        <div className="escape-progress__fill" style={{ width: `${pct}%` }} />
        <div className="escape-progress__marker" style={{ left: `${targetPct}%` }} title={`${target} to escape`} />
      </div>
    </section>
  );
}

type Feedback = { kind: 'correct' | 'wrong'; text: string } | null;

/*
 * Gabriella's challenge formats: multiple-choice (A–D) and number questions, code with line
 * numbers, hints, and the explanation once nobody can answer anymore. Plain text challenges
 * (no answerType / options / code) look and work exactly as before.
 */

/** Every line of the code, blank lines included, so "which line?" answers match. */
export function codeLines(code: string): string[] {
  return code.replace(/\r\n/g, '\n').split('\n');
}

function CodeBlock({ code }: { code: string }) {
  return (
    <pre className="challenge-snippet challenge-code" tabIndex={0} aria-label="Code, with line numbers">
      <code>
        {codeLines(code).map((line, index) => (
          <span key={index} className="challenge-code__line">
            <span className="challenge-code__number" aria-hidden="true">
              {index + 1}
            </span>
            {line || ' '}
          </span>
        ))}
      </code>
    </pre>
  );
}

/** Tries text: the team rule (per player) or the PROPOSED shared team tries. */
export function triesText(challenge: Challenge): string {
  if (challenge.triesLeft == null) return `${challenge.attemptsLeft} of 3 tries left`;
  if (challenge.youTried) return 'You used your try. A teammate can still answer.';
  return `${challenge.triesLeft} team ${challenge.triesLeft === 1 ? 'try' : 'tries'} left · 1 try each`;
}

function AnswerReview({ challenge }: { challenge: Challenge }) {
  if (!challenge.explanation && !challenge.correctAnswer) return null;
  const correctOption = challenge.options?.find((option) => option.id === challenge.correctAnswer);
  return (
    <section className="challenge-card__review" aria-label="Explanation">
      {challenge.correctAnswer && (
        <p className="challenge-card__correct">
          Correct answer:{' '}
          <strong>{correctOption ? `${correctOption.id}. ${correctOption.text}` : challenge.correctAnswer}</strong>
        </p>
      )}
      {challenge.explanation && <p>{challenge.explanation}</p>}
    </section>
  );
}

interface ChallengeCardProps {
  code: string;
  token: string;
  /** Round this screen shows; sent with the answer so a stale screen can't act on a newer round. */
  round: number;
  challenge: Challenge;
  timeUp: boolean;
  onResult: (result: AnswerResult) => void;
  onStale: () => void;
}

function ChallengeCard({ code, token, round, challenge, timeUp, onResult, onStale }: ChallengeCardProps) {
  const api = useApi();
  const inputId = useId();
  const [answer, setAnswer] = useState('');
  const answerType = challenge.answerType ?? 'TEXT';
  const [feedback, setFeedback] = useState<Feedback>(null);
  const submit = useMutation((value: string) => api.submitAnswer(code, token, challenge.id, value, round));

  const solved = challenge.status === 'SOLVED';
  const closed = challenge.status === 'CLOSED' || timeUp;
  const outOfTries = challenge.attemptsLeft <= 0;
  const locked = solved || closed || outOfTries;

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    if (locked || submit.pending) return;
    const value = answer.trim();
    if (!value) {
      setFeedback({ kind: 'wrong', text: 'Type an answer first.' });
      return;
    }
    setFeedback(null);
    const result = await submit.run(value);
    if (result.ok) {
      onResult(result.data);
      if (result.data.alreadySolved) {
        setFeedback({ kind: 'correct', text: 'Correct! A teammate solved it first, so it only counts once.' });
        setAnswer('');
      } else if (result.data.correct) {
        setFeedback({ kind: 'correct', text: 'Correct!' });
        setAnswer('');
      } else {
        setFeedback({
          kind: 'wrong',
          text: `Not quite — ${result.data.penaltySeconds || 15} seconds lost.`,
        });
      }
    } else if (result.error.code === 'INVALID_ANSWER' && answerType !== 'TEXT') {
      // The server refused the format before counting it: say what it expects.
      submit.reset();
      setFeedback({ kind: 'wrong', text: FORMAT_HINTS[answerType] });
    } else if (['CHALLENGE_RESOLVED', 'TIME_EXPIRED', 'WRONG_PHASE', 'ATTEMPT_LIMIT', 'ALREADY_TRIED', 'STALE_STATE', 'CHALLENGE_NOT_FOUND'].includes(result.error.code)) {
      // The board changed under us: fetch the latest state.
      onStale();
    }
  }

  const statusLabel = solved ? 'Solved ✓' : closed ? 'Closed' : outOfTries ? 'No tries left' : 'Open';

  return (
    <article className={`challenge-card challenge-card--${solved ? 'solved' : locked ? 'locked' : 'open'}`}>
      <header className="challenge-card__header">
        <span className={`challenge-badge challenge-badge--${challenge.type.toLowerCase()}`}>
          {challenge.type === 'CODING' ? 'Coding' : 'Escape room'}
        </span>
        <span className="challenge-card__id">{challenge.id}</span>
        <span className="challenge-card__status">{statusLabel}</span>
      </header>

      <p className="challenge-card__objective">{challengeObjective(round, challenge.type)}</p>
      {challenge.title && <h3 className="challenge-card__title">{challenge.title}</h3>}
      {challenge.background && <p className="challenge-card__background">{challenge.background}</p>}
      {challenge.code ? (
        <>
          <ChallengePrompt text={challenge.prompt} coding={false} />
          <CodeBlock code={challenge.code} />
        </>
      ) : (
        <ChallengePrompt text={challenge.prompt} coding={challenge.type === 'CODING'} />
      )}
      {challenge.hint && (
        <details className="challenge-card__hint">
          <summary>Hint</summary>
          <p>{challenge.hint}</p>
        </details>
      )}

      <form className="challenge-card__form" onSubmit={handleSubmit} noValidate>
        {answerType === 'CHOICE' && challenge.options ? (
          <fieldset className="challenge-choices" disabled={locked}>
            <legend className="visually-hidden">Answer for {challenge.id}</legend>
            {challenge.options.map((option) => (
              <label key={option.id} className="challenge-choice">
                <input
                  type="radio"
                  name={inputId}
                  value={option.id}
                  checked={answer === option.id}
                  onChange={() => setAnswer(option.id)}
                />
                <span className="challenge-choice__id">{option.id}</span>
                <span className="challenge-choice__text">{option.text}</span>
              </label>
            ))}
          </fieldset>
        ) : (
          <>
            <label htmlFor={inputId} className="visually-hidden">
              Answer for {challenge.id}
            </label>
            <input
              id={inputId}
              className="field__input challenge-card__input"
              value={answer}
              onChange={(e) => setAnswer(e.target.value)}
              maxLength={2000}
              autoComplete="off"
              spellCheck={false}
              inputMode={answerType === 'NUMBER' ? 'decimal' : undefined}
              placeholder={solved ? 'Solved' : answerType === 'NUMBER' ? 'A number' : 'Your answer'}
              disabled={locked}
            />
          </>
        )}
        <Button type="submit" loading={submit.pending} loadingText="Checking…" disabled={locked}>
          Submit
        </Button>
      </form>

      <p className="challenge-card__attempts">
        {solved ? 'Component recovered. Your team solved this one.' : triesText(challenge)}
      </p>
      <AnswerReview challenge={challenge} />

      <div className="challenge-card__feedback" aria-live="polite">
        {feedback && (
          <p className={`challenge-feedback challenge-feedback--${feedback.kind}`}>{feedback.text}</p>
        )}
        {submit.error && (
          <p className="form-error" role="alert">
            {submit.error.message}
          </p>
        )}
      </div>
    </article>
  );
}

/** Shown when the server refuses an answer's format. No try is used and no time is lost. */
const FORMAT_HINTS = {
  NUMBER: 'Enter a number, for example 6 or 6.5. That didn’t use a try.',
  CHOICE: 'Pick one of the options. That didn’t use a try.',
} as const;

/** One line telling players the rules of the challenge phase (team rule, the default). */
export const CHALLENGE_INSTRUCTIONS =
  'Solve both challenges before the timer runs out. Each player gets 3 tries per challenge, and every wrong answer costs the whole team 15 seconds. Capitals and extra spaces don’t matter.';

/** Rules line for Gabriella's PROPOSED shared team tries (CODEMAFIA_CHALLENGE_TRY_RULE=TEAM_SHARED). */
export const SHARED_TRIES_INSTRUCTIONS =
  'Solve both challenges before the timer runs out. Each player gets 1 try per challenge, and your team shares 2 tries on multiple choice and 3 on other questions. Every wrong answer costs the whole team 15 seconds.';

export function instructionsFor(rule: TryRule | undefined): string {
  return rule === 'TEAM_SHARED' ? SHARED_TRIES_INSTRUCTIONS : CHALLENGE_INSTRUCTIONS;
}

const PENALTY_NOTICE_MS = 4000;

/**
 * Seconds the shared deadline just dropped within the same round (any player's
 * wrong answer), shown briefly so everyone notices the penalty, not only the
 * person who answered. Null when there's nothing to show.
 */
function usePenaltyNotice(board: ChallengeBoard | null): number | null {
  const [lost, setLost] = useState<number | null>(null);
  const previous = useRef<{ round: number; deadline: string | null } | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const round = board?.round;
  const deadline = board?.deadline ?? null;

  useEffect(() => {
    if (round == null) return;
    const last = previous.current;
    previous.current = { round, deadline };
    if (!last || last.round !== round || !last.deadline || !deadline) return;
    const seconds = Math.round((Date.parse(last.deadline) - Date.parse(deadline)) / 1000);
    if (seconds < 1) return;
    setLost(seconds);
    clearTimeout(timer.current);
    timer.current = setTimeout(() => setLost(null), PENALTY_NOTICE_MS);
  }, [round, deadline]);

  useEffect(() => () => clearTimeout(timer.current), []);
  return lost;
}

function PenaltyNotice({ seconds }: { seconds: number | null }) {
  if (seconds == null) return null;
  return (
    <p className="penalty-notice" role="status">
      −{seconds} s: a wrong answer cost the team time.
    </p>
  );
}

interface ChallengePageProps {
  /** Rendered inside the game screen, which already shows the round, timer and progress. */
  embedded?: boolean;
  /** Called after any answer or stale-state refresh, so the game screen can resync. */
  onChange?: () => void;
  /** The game screen's newer solve count: when it grows, fetch the board without waiting for its next poll. */
  solvedCount?: number;
  clockChange?: string;
}

export function ChallengePage({ embedded = false, onChange, solvedCount, clockChange }: ChallengePageProps = {}) {
  const navigate = useNavigate();
  const { seat, clearSeat } = useSession();
  const code = normalizeCode(useParams().code ?? '');
  const mySeat = seat?.roomCode === code ? seat : null;

  const { board, error, loading, stale, replace, retry } = useChallengeBoard(code, mySeat?.playerToken);
  const boardSolved = useRef(0);
  const lastClockChange = useRef(clockChange);
  boardSolved.current = board?.solvedCount ?? solvedCount ?? 0;
  useEffect(() => {
    const clockChanged = lastClockChange.current !== clockChange;
    lastClockChange.current = clockChange;
    if (clockChanged || (solvedCount !== undefined && solvedCount > boardSolved.current)) retry();
  }, [clockChange, solvedCount, retry]);
  const secondsLeft = useCountdown(board?.secondsRemaining, board);
  const penaltyLost = usePenaltyNotice(board);

  if (!mySeat) return <Navigate to={`/?code=${encodeURIComponent(code)}`} replace />;
  if (loading) return <LoadingState label="Loading challenges…" />;

  const terminal = error?.isTerminal ?? false;
  if (!board || terminal) {
    return (
      <ErrorState
        title="Can’t load the challenges"
        message={error?.message ?? ''}
        actionLabel={terminal ? 'Back to home' : 'Try again'}
        onAction={
          terminal
            ? () => {
                clearSeat();
                navigate('/');
              }
            : retry
        }
      />
    );
  }

  const token = mySeat.playerToken;
  const timeUp = board.phase === 'CHALLENGE' && secondsLeft != null && secondsLeft <= 0;

  const stale_ = () => {
    retry();
    onChange?.();
  };

  if (embedded) {
    return (
      <div className="challenge-page challenge-page--embedded">
        {stale && <Banner>Connection lost. Showing the last known challenges while we reconnect…</Banner>}
        <p className="challenge-instructions">{instructionsFor(board.tryRule)}</p>
        <PenaltyNotice seconds={penaltyLost} />
        {board.clueHiddenUntil && (
          <Banner>The Mafia sabotaged this round: the escape clue is hidden for a moment.</Banner>
        )}
        <div className="challenge-list">
          {board.challenges.map((challenge) => (
            <ChallengeCard
              key={challenge.id}
              code={code}
              token={token}
              round={board.round}
              challenge={challenge}
              timeUp={timeUp || board.phase !== 'CHALLENGE'}
              onResult={(result) => {
                replace(applyResult(board, result));
                onChange?.();
              }}
              onStale={stale_}
            />
          ))}
        </div>
      </div>
    );
  }

  return (
    <div className="challenge-page">
      {stale && <Banner>Connection lost. Showing the last known challenges while we reconnect…</Banner>}

      {board.winner === 'NON_MAFIA' && (
        <Banner>
          You escaped! Your team solved {board.solvedCount} challenges.{' '}
          <Link to={`/room/${code}/result`}>See the results</Link>
        </Banner>
      )}
      {board.winner === 'MAFIA' && (
        <Banner>
          The Mafia won this time. <Link to={`/room/${code}/result`}>See the results</Link>
        </Banner>
      )}

      <header className="challenge-page__header">
        <div>
          <p className="challenge-page__round">Round {board.round} of 5</p>
          <p className="field__hint">{missionName(board.round)}</p>
          <h1>Challenges</h1>
        </div>
        {board.phase === 'CHALLENGE' && <Timer seconds={secondsLeft} />}
      </header>

      <Progress solved={board.solvedCount} target={board.escapeTarget} total={board.totalChallenges} />
      <p className="challenge-instructions">{instructionsFor(board.tryRule)}</p>
      <PenaltyNotice seconds={penaltyLost} />

      {board.phase !== 'CHALLENGE' && board.phase !== 'GAME_OVER' && (
        <p className="challenge-page__note">Challenges open during the challenge phase. Hang tight…</p>
      )}

      <div className="challenge-list">
        {board.challenges.map((challenge) => (
          <ChallengeCard
            key={challenge.id}
            code={code}
            token={token}
            round={board.round}
            challenge={challenge}
            timeUp={timeUp || board.phase !== 'CHALLENGE'}
            onResult={(result) => replace(applyResult(board, result))}
            onStale={stale_}
          />
        ))}
      </div>
    </div>
  );
}
