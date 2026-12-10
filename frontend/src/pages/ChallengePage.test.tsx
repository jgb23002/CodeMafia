import { act, fireEvent, screen, within } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { ApiError } from '../api/errors';
import type { AnswerResult, Challenge, ChallengeBoard } from '../api/types';
import { SEAT, fakeApi, makeBoard, renderApp } from '../test/renderApp';
import { CHALLENGE_INSTRUCTIONS, SHARED_TRIES_INSTRUCTIONS, codeLines, formatClock, triesText } from './ChallengePage';

const PAGE = '/room/ABC234/challenge';

/** Let pending promises and timers up to `ms` run (fake timers only). */
const advance = (ms = 0) => act(() => vi.advanceTimersByTimeAsync(ms));

function answerResult(overrides: Partial<AnswerResult> = {}): AnswerResult {
  return {
    challengeId: 'CM01',
    correct: true,
    solvedCount: 1,
    escapeTarget: 8,
    attemptsLeft: 2,
    penaltySeconds: 0,
    deadline: '2026-11-19T18:30:00+00:00',
    secondsRemaining: 110,
    phase: 'CHALLENGE',
    winner: null,
    ...overrides,
  };
}

/** The card (article) holding a challenge id. */
async function card(id: string) {
  return (await screen.findByText(id)).closest('article') as HTMLElement;
}

function answer(cardEl: HTMLElement, value: string) {
  fireEvent.change(within(cardEl).getByRole('textbox'), { target: { value } });
  fireEvent.click(within(cardEl).getByRole('button', { name: 'Submit' }));
}

describe('ChallengePage', () => {
  it('sends a tab without a seat to Join with the code prefilled', async () => {
    const api = fakeApi();
    renderApp(PAGE, api);
    expect(await screen.findByLabelText('Room code')).toHaveValue('ABC234');
    expect(api.getChallenges).not.toHaveBeenCalled();
  });

  it('shows a loading state until the board arrives', () => {
    renderApp(PAGE, fakeApi({ getChallenges: () => new Promise<ChallengeBoard>(() => {}) }), SEAT);
    expect(screen.getByRole('status')).toHaveTextContent('Loading challenges…');
  });

  it('shows both prompts, the round, the timer and escape progress', async () => {
    const api = fakeApi({ getChallenges: async () => makeBoard({ solvedCount: 3 }) });
    renderApp(PAGE, api, SEAT);

    expect(await screen.findByText('What integer does sum(...) return?')).toBeInTheDocument();
    expect(screen.getByText('Decode KHOOR.')).toBeInTheDocument();
    expect(screen.getByText('Round 1 of 5')).toBeInTheDocument();
    expect(screen.getByText('2:00')).toBeInTheDocument();
    expect(screen.getByText('3 / 10 solved — 8 to escape')).toBeInTheDocument();
    expect(screen.getByRole('progressbar')).toHaveAttribute('aria-valuenow', '3');
    expect(screen.getByText('Coding')).toBeInTheDocument();
    expect(screen.getByText('Escape room')).toBeInTheDocument();
    expect(api.getChallenges).toHaveBeenCalledWith('ABC234', 'token-p1');
  });

  it('a correct answer shows feedback, marks the card solved and locks it', async () => {
    const api = fakeApi({
      getChallenges: async () => makeBoard(),
      submitAnswer: async () => answerResult(),
    });
    renderApp(PAGE, api, SEAT);

    const cm01 = await card('CM01');
    answer(cm01, ' 12 ');

    expect(await within(cm01).findByText('Correct!')).toBeInTheDocument();
    expect(api.submitAnswer).toHaveBeenCalledWith('ABC234', 'token-p1', 'CM01', '12', 1);
    expect(within(cm01).getByText('Solved ✓')).toBeInTheDocument();
    expect(within(cm01).getByRole('textbox')).toBeDisabled();
    expect(within(cm01).getByRole('button', { name: 'Submit' })).toBeDisabled();
    expect(screen.getByText('1 / 10 solved — 8 to escape')).toBeInTheDocument();
  });

  it('a wrong answer shows the 15 second penalty and one fewer try', async () => {
    const api = fakeApi({
      getChallenges: async () => makeBoard(),
      submitAnswer: async () =>
        answerResult({ correct: false, solvedCount: 0, penaltySeconds: 15, secondsRemaining: 105 }),
    });
    renderApp(PAGE, api, SEAT);

    const cm01 = await card('CM01');
    answer(cm01, '11');

    expect(await within(cm01).findByText('Not quite — 15 seconds lost.')).toBeInTheDocument();
    expect(within(cm01).getByText('2 of 3 tries left')).toBeInTheDocument();
    expect(screen.getByText('1:45')).toBeInTheDocument();
    expect(within(cm01).getByRole('textbox')).toBeEnabled();
  });

  it('does not submit a blank answer', async () => {
    const api = fakeApi({ getChallenges: async () => makeBoard() });
    renderApp(PAGE, api, SEAT);

    const cm01 = await card('CM01');
    answer(cm01, '   ');

    expect(await within(cm01).findByText('Type an answer first.')).toBeInTheDocument();
    expect(api.submitAnswer).not.toHaveBeenCalled();
  });

  it('shows the server message when an answer is rejected', async () => {
    const api = fakeApi({
      getChallenges: async () => makeBoard(),
      submitAnswer: () => Promise.reject(new ApiError('ATTEMPT_LIMIT', 409)),
    });
    renderApp(PAGE, api, SEAT);

    const cm01 = await card('CM01');
    answer(cm01, '12');

    expect(await within(cm01).findByRole('alert')).toHaveTextContent('You’ve used all 3 tries on that challenge.');
  });

  it('locks a challenge with no tries left or already solved by a teammate', async () => {
    const board = makeBoard();
    board.challenges[0] = { ...board.challenges[0]!, attemptsLeft: 0 };
    board.challenges[1] = { ...board.challenges[1]!, status: 'SOLVED' };
    renderApp(PAGE, fakeApi({ getChallenges: async () => board }), SEAT);

    const cm01 = await card('CM01');
    expect(within(cm01).getByText('No tries left')).toBeInTheDocument();
    expect(within(cm01).getByRole('textbox')).toBeDisabled();
    const cm02 = await card('CM02');
    expect(within(cm02).getByText('Solved ✓')).toBeInTheDocument();
    expect(within(cm02).getByRole('textbox')).toBeDisabled();
  });

  it('counts down every second and shows "Time’s up" at zero', async () => {
    vi.useFakeTimers();
    renderApp(PAGE, fakeApi({ getChallenges: async () => makeBoard({ secondsRemaining: 2 }) }), SEAT);
    await advance();

    expect(screen.getByText('0:02')).toBeInTheDocument();
    await advance(1000);
    expect(screen.getByText('0:01')).toBeInTheDocument();
    await advance(1000);
    expect(screen.getByText('Time’s up')).toBeInTheDocument();
    expect(screen.getAllByRole('textbox').every((input) => (input as HTMLInputElement).disabled)).toBe(true);
  });

  it('polls so teammates’ solves appear', async () => {
    vi.useFakeTimers();
    const getChallenges = vi
      .fn<() => Promise<ChallengeBoard>>()
      .mockResolvedValueOnce(makeBoard())
      .mockResolvedValue(makeBoard({ solvedCount: 1 }));
    renderApp(PAGE, fakeApi({ getChallenges }), SEAT);
    await advance();
    expect(screen.getByText('0 / 10 solved — 8 to escape')).toBeInTheDocument();

    await advance(3000);
    expect(screen.getByText('1 / 10 solved — 8 to escape')).toBeInTheDocument();
    expect(getChallenges).toHaveBeenCalledTimes(2);
  });

  it('explains the rules of the challenge phase', async () => {
    renderApp(PAGE, fakeApi({ getChallenges: async () => makeBoard() }), SEAT);
    expect(await screen.findByText(CHALLENGE_INSTRUCTIONS)).toBeInTheDocument();
    expect(CHALLENGE_INSTRUCTIONS).toContain('3 tries');
    expect(CHALLENGE_INSTRUCTIONS).toContain('15 seconds');
  });

  it('tells everyone when a teammate’s wrong answer cuts the shared timer', async () => {
    vi.useFakeTimers();
    const getChallenges = vi
      .fn<() => Promise<ChallengeBoard>>()
      .mockResolvedValueOnce(makeBoard())
      .mockResolvedValue(makeBoard({ deadline: '2026-11-19T18:29:45+00:00', secondsRemaining: 102 }));
    renderApp(PAGE, fakeApi({ getChallenges }), SEAT);
    await advance();
    expect(screen.queryByText(/cost the team time/)).not.toBeInTheDocument();

    await advance(3000);
    expect(screen.getByText('−15 s: a wrong answer cost the team time.')).toBeInTheDocument();

    await advance(4000);
    expect(screen.queryByText(/cost the team time/)).not.toBeInTheDocument();
  });

  it('does not show a penalty when a new round starts with a different timer', async () => {
    vi.useFakeTimers();
    const getChallenges = vi
      .fn<() => Promise<ChallengeBoard>>()
      .mockResolvedValueOnce(makeBoard())
      .mockResolvedValue(makeBoard({ round: 2, deadline: '2026-11-19T18:20:00+00:00' }));
    renderApp(PAGE, fakeApi({ getChallenges }), SEAT);
    await advance();
    await advance(3000);
    expect(screen.getByText('Round 2 of 5')).toBeInTheDocument();
    expect(screen.queryByText(/cost the team time/)).not.toBeInTheDocument();
  });

  it('shows the escape banner with a link to the results when the team wins', async () => {
    renderApp(
      PAGE,
      fakeApi({ getChallenges: async () => makeBoard({ phase: 'GAME_OVER', solvedCount: 8, winner: 'NON_MAFIA' }) }),
      SEAT,
    );

    expect(await screen.findByText(/You escaped!/)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'See the results' })).toHaveAttribute('href', '/room/ABC234/result');
  });

  it('shows an error with a retry when the first load fails', async () => {
    const getChallenges = vi
      .fn<() => Promise<ChallengeBoard>>()
      .mockRejectedValueOnce(new ApiError('NETWORK_ERROR'))
      .mockResolvedValue(makeBoard());
    renderApp(PAGE, fakeApi({ getChallenges }), SEAT);

    fireEvent.click(await screen.findByRole('button', { name: 'Try again' }));
    expect(await screen.findByText('Decode KHOOR.')).toBeInTheDocument();
  });
});

describe('formatClock', () => {
  it.each([
    [120, '2:00'],
    [105, '1:45'],
    [9, '0:09'],
    [0, '0:00'],
    [-5, '0:00'],
  ])('%i seconds -> %s', (seconds, expected) => {
    expect(formatClock(seconds)).toBe(expected);
  });
});

/* ---- Gabriella's challenge formats (multiple choice, numbers, code, hints, shared tries) ---- */

const NUMBER_CARD: Challenge = {
  id: 'CM01',
  type: 'CODING',
  prompt: 'Which line has the bug? Enter the line number.',
  status: 'OPEN',
  attemptsLeft: 3,
  answerType: 'NUMBER',
  title: 'The 80/20 Split That Isn’t',
  code: 'from sklearn.model_selection import train_test_split\n\nX = df[cols]\ny = df["exam_score"]\n\nX_train, X_test, y_train, y_test = train_test_split(X, y, test_size=0.80)\nprint("train:", X_train.shape)',
  hint: 'test_size describes the test set.',
};
const CHOICE_CARD: Challenge = {
  id: 'CM02',
  type: 'ESCAPE',
  prompt: 'I fill the holes with the middle of my kind. What am I?',
  status: 'OPEN',
  attemptsLeft: 3,
  answerType: 'CHOICE',
  title: 'Filling the Holes',
  options: [
    { id: 'A', text: 'StandardScaler' },
    { id: 'B', text: 'SimpleImputer' },
    { id: 'C', text: 'OneHotEncoder' },
    { id: 'D', text: 'ColumnTransformer' },
  ],
};
const formatBoard = (overrides: Partial<ChallengeBoard> = {}) =>
  makeBoard({ challenges: [NUMBER_CARD, CHOICE_CARD], ...overrides });

describe('ChallengePage: challenge formats', () => {
  it('multiple choice: shows A–D buttons and sends the chosen letter', async () => {
    const api = fakeApi({ getChallenges: async () => formatBoard(), submitAnswer: async () => answerResult({ challengeId: 'CM02' }) });
    renderApp(PAGE, api, SEAT);
    const cm02 = await card('CM02');
    expect(within(cm02).getByText('Filling the Holes')).toBeInTheDocument();
    expect(within(cm02).getAllByRole('radio')).toHaveLength(4);
    expect(within(cm02).queryByRole('textbox')).not.toBeInTheDocument();
    fireEvent.click(within(cm02).getByRole('radio', { name: /SimpleImputer/ }));
    fireEvent.click(within(cm02).getByRole('button', { name: 'Submit' }));
    expect(await within(cm02).findByText('Correct!')).toBeInTheDocument();
    expect(api.submitAnswer).toHaveBeenCalledWith('ABC234', 'token-p1', 'CM02', 'B', 1);
  });

  it('number questions: a number box, code with line numbers (blank lines count) and a hint', async () => {
    renderApp(PAGE, fakeApi({ getChallenges: async () => formatBoard() }), SEAT);
    const cm01 = await card('CM01');
    expect(within(cm01).getByRole('textbox')).toHaveAttribute('inputmode', 'decimal');
    const code = within(cm01).getByLabelText('Code, with line numbers');
    expect(code.querySelectorAll('.challenge-code__line')).toHaveLength(7);
    expect(code.querySelectorAll('.challenge-code__line')[5]).toHaveTextContent(/^6.*test_size=0.80/);
    expect(within(cm01).getByText('Hint')).toBeInTheDocument();
  });

  it('a number answer in the wrong format says what to enter and that no try was used', async () => {
    const api = fakeApi({
      getChallenges: async () => formatBoard(),
      submitAnswer: () => Promise.reject(new ApiError('INVALID_ANSWER', 422)),
    });
    renderApp(PAGE, api, SEAT);
    const cm01 = await card('CM01');
    fireEvent.change(within(cm01).getByRole('textbox'), { target: { value: 'six' } });
    fireEvent.click(within(cm01).getByRole('button', { name: 'Submit' }));
    expect(await within(cm01).findByText(/Enter a number, for example 6 or 6\.5\. That didn’t use a try\./)).toBeInTheDocument();
    expect(within(cm01).queryByRole('alert')).not.toBeInTheDocument();
    expect(within(cm01).getByText('3 of 3 tries left')).toBeInTheDocument();
  });

  it('shows the correct answer and explanation once a challenge is closed', async () => {
    const closed: Challenge = {
      ...CHOICE_CARD,
      status: 'CLOSED',
      attemptsLeft: 0,
      correctAnswer: 'B',
      explanation: 'SimpleImputer(strategy="median") fills missing values.',
    };
    renderApp(PAGE, fakeApi({ getChallenges: async () => formatBoard({ challenges: [NUMBER_CARD, closed] }) }), SEAT);
    const cm02 = await card('CM02');
    expect(within(cm02).getByText('B. SimpleImputer')).toBeInTheDocument();
    expect(within(cm02).getByText(/fills missing values/)).toBeInTheDocument();
    expect(within(cm02).getByRole('button', { name: 'Submit' })).toBeDisabled();
  });

  it('PROPOSED shared tries: explains the rule and shows the team’s tries', async () => {
    const shared = formatBoard({
      tryRule: 'TEAM_SHARED',
      challenges: [
        { ...NUMBER_CARD, attemptsLeft: 1, triesLeft: 3 },
        { ...CHOICE_CARD, attemptsLeft: 0, triesLeft: 1, youTried: true },
      ],
    });
    renderApp(PAGE, fakeApi({ getChallenges: async () => shared }), SEAT);
    expect(await screen.findByText(SHARED_TRIES_INSTRUCTIONS)).toBeInTheDocument();
    expect(screen.queryByText(CHALLENGE_INSTRUCTIONS)).not.toBeInTheDocument();
    expect(within(await card('CM01')).getByText('3 team tries left · 1 try each')).toBeInTheDocument();
    const cm02 = await card('CM02');
    expect(within(cm02).getByText('You used your try. A teammate can still answer.')).toBeInTheDocument();
    expect(within(cm02).getByRole('button', { name: 'Submit' })).toBeDisabled();
  });

  it('a correct answer to an already-solved challenge gets a positive reply', async () => {
    const api = fakeApi({
      getChallenges: async () => formatBoard({ tryRule: 'TEAM_SHARED' }),
      submitAnswer: async () => answerResult({ alreadySolved: true, attemptsLeft: 0 }),
    });
    renderApp(PAGE, api, SEAT);
    const cm01 = await card('CM01');
    answer(cm01, '6.0');
    expect(await within(cm01).findByText('Correct! A teammate solved it first, so it only counts once.')).toBeInTheDocument();
  });
});

describe('challenge format helpers', () => {
  it('codeLines keeps blank lines', () => {
    expect(codeLines('a\n\nb\r\nc')).toEqual(['a', '', 'b', 'c']);
  });

  it('triesText follows the try rule', () => {
    const base: Challenge = { id: 'X', type: 'CODING', prompt: 'p', status: 'OPEN', attemptsLeft: 2 };
    expect(triesText(base)).toBe('2 of 3 tries left');
    expect(triesText({ ...base, triesLeft: 1 })).toBe('1 team try left · 1 try each');
    expect(triesText({ ...base, triesLeft: 2, youTried: true })).toBe('You used your try. A teammate can still answer.');
  });
});
