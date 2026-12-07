import { useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { Button } from '../components/Button';
import { ChallengePrompt } from '../components/game/ChallengePrompt';
import { RoleCards } from '../components/landing/RoleCards';
import { readPreferences, savePreferences } from '../session/preferences';

const LESSONS = [
  { title: 'Find a crew', lines: [
    'Four players enter the system together. Use Find a Match for a public room, where bots may fill open seats. Confirm you’re ready to start.',
    'For a private game, share the room code. The host starts when all four players have joined.',
  ] },
  { title: 'Keep your role secret', lines: [
    'Everyone sees their own role. The Mafia can sabotage the team. The Detective, Hacker and Civilian share the same actions and escape objective.',
  ] },
  { title: 'Recover the escape components', lines: [
    'Each round contains a coding exercise and an escape puzzle. Solve each once to recover its component. A wrong answer costs the team 15 seconds.',
    'The Mafia can shorten the challenge timer or hide a clue, at most once per round and three times per match.',
  ] },
  { title: 'Discuss, then vote', lines: [
    'Use room chat or voice when available. Discussion ends when all active humans agree to move on or the timer expires.',
    'Rounds 1 and 2 record suspicion only. Starting in round 3, a strict majority can eliminate someone. You can also skip your vote. Eliminated players can watch.',
  ] },
  { title: 'Escape and review your score', lines: [
    'The crew wins by solving eight unique challenges or eliminating the Mafia. The Mafia wins if only one crew member remains or the fifth round ends before the crew wins.',
    'Players on the winning side earn 100 points. The first solver of a challenge earns 10 points. Check Results for scores and revealed roles.',
  ] },
] as const;

const EXERCISES = {
  beginner: { code: 'print(4 + 9)', choices: [11, 13, 49], expected: 13 },
  intermediate: { code: 'print(sum(x for x in range(6) if x % 2))', choices: [6, 9, 15], expected: 9 },
  advanced: { code: 'a = [3, 1, 4, 1, 5]\nprint(sum(sorted(set(a))[-2:]))', choices: [6, 8, 9], expected: 9 },
} as const;

function Practice() {
  const [difficulty, setDifficulty] = useState<keyof typeof EXERCISES>('beginner');
  const [phase, setPhase] = useState<'setup' | 'challenge' | 'discussion' | 'vote' | 'done'>('setup');
  const [answer, setAnswer] = useState<number | null>(null);
  const [wrong, setWrong] = useState(false);
  const stage = useRef<HTMLElement>(null);
  const exercise = EXERCISES[difficulty];

  function advance(next: typeof phase) {
    setPhase(next);
    requestAnimationFrame(() => stage.current?.focus());
  }

  return (
    <section className="phase-panel tutorial__practice" ref={stage} tabIndex={-1} aria-labelledby="practice-title">
      <h2 id="practice-title">Practice with bots</h2>
      <p className="field__hint">Try an offline training round with three practice bots. Training stays out of live games, scores, and match history.</p>
      {phase === 'setup' && <>
        <label htmlFor="practice-difficulty">Practice difficulty</label>
        <select id="practice-difficulty" className="field__input" value={difficulty} onChange={(event) => setDifficulty(event.target.value as keyof typeof EXERCISES)}>
          <option value="beginner">Beginner</option><option value="intermediate">Intermediate</option><option value="advanced">Advanced</option>
        </select>
        <Button onClick={() => advance('challenge')}>Start practice</Button>
      </>}
      {phase !== 'setup' && <ul className="tutorial__crew" aria-label="Practice crew">
        <li>You</li><li>Relay Bot</li><li>Signal Bot</li><li>Trace Bot</li>
      </ul>}
      {phase === 'challenge' && <form onSubmit={(event) => {
        event.preventDefault();
        if (answer === exercise.expected) { setWrong(false); advance('discussion'); }
        else setWrong(true);
      }}>
        <p><strong>Your practice role is Detective.</strong> Repair the entry terminal by identifying the program output.</p>
        <ChallengePrompt text={'```python\n' + exercise.code + '\n```'} coding />
        <fieldset className="tutorial__answers">
          <legend>Choose the output</legend>
          {exercise.choices.map((choice) => <label key={choice} className="vote-option">
            <input type="radio" name="practice-output" checked={answer === choice} onChange={() => { setAnswer(choice); setWrong(false); }} /> {choice}
          </label>)}
        </fieldset>
        {wrong && <p role="status">Try tracing each operation in order.</p>}
        <Button type="submit" disabled={answer === null}>Check output</Button>
      </form>}
      {phase === 'discussion' && <>
        <p role="status">Entry pass recovered. The practice bots are ready to continue.</p>
        <Button onClick={() => advance('vote')}>Ready to Vote</Button>
      </>}
      {phase === 'vote' && <>
        <p>It’s round 1. A vote can record suspicion, and nobody is eliminated. Practice abstaining when you’re unsure.</p>
        <Button onClick={() => advance('done')}>Abstain</Button>
      </>}
      {phase === 'done' && <>
        <p role="status">Practice complete. You earned 10 example points for the first solve.</p>
        <Button variant="secondary" onClick={() => { setAnswer(null); advance('setup'); }}>Practice again</Button>
      </>}
    </section>
  );
}

export default function TutorialPage() {
  const [step, setStep] = useState(0);
  const heading = useRef<HTMLHeadingElement>(null);
  const lesson = LESSONS[step];
  const finished = !lesson;

  function move(to: number) {
    if (to === LESSONS.length) savePreferences({ tutorial: 'completed' });
    setStep(to);
    requestAnimationFrame(() => heading.current?.focus());
  }

  return (
    <div className="tutorial">
      <h1>How to Play</h1>
      <section className="phase-panel" aria-labelledby="lesson-heading">
        <progress className="tutorial__progress" max={LESSONS.length} value={Math.min(step + 1, LESSONS.length)} aria-label="Tutorial progress" />
        <p className="field__hint">{finished ? 'All lessons completed' : `Step ${step + 1} of ${LESSONS.length}`}</p>
        <h2 id="lesson-heading" ref={heading} tabIndex={-1}>{lesson?.title ?? 'Tutorial complete'}</h2>
        {lesson?.lines.map((line) => <p key={line}>{line}</p>)}
        {step === 1 && <RoleCards />}
        <div className="sabotage-actions">
          {!finished && <Button onClick={() => move(step + 1)}>{step + 1 === LESSONS.length ? 'Finish tutorial' : 'Next'}</Button>}
          {step > 0 && <Button variant="ghost" onClick={() => move(finished ? 0 : step - 1)}>{finished ? 'Review tutorial' : 'Back'}</Button>}
          <Link className="button button--ghost" to="/" onClick={() => {
            if (!finished && readPreferences().tutorial === 'new') savePreferences({ tutorial: 'skipped' });
          }}>
            {finished ? 'Back to lobby options' : 'Skip tutorial'}
          </Link>
        </div>
      </section>
      <Practice />
    </div>
  );
}
