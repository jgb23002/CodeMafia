import { useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { ROLES } from '../api/types';
import type { Role } from '../api/types';
import { Button } from '../components/Button';
import { ChallengePrompt } from '../components/game/ChallengePrompt';
import { RoleCards } from '../components/landing/RoleCards';
import { ROLE_GUIDES } from '../lib/roleGuides';
import { readPreferences, savePreferences } from '../session/preferences';

const LESSONS = [
  { title: 'Find a crew', lines: [
    'Four players enter the system together. Use Find a Match for a public room, where bots may fill open seats. Confirm you’re ready to start.',
    'For a private game, share the room code. The host starts when all four players have joined.',
  ] },
  { title: 'Keep your role secret', lines: [
    'Everyone sees their own role and limited-use abilities. Other players see neutral names and avatars.',
  ] },
  { title: 'Recover the escape components', lines: [
    'Each round contains a coding exercise and an escape puzzle. Solve each once to recover its component. A wrong answer costs the team 15 seconds.',
    'The Mafia can shorten the challenge timer or hide a clue, at most once per round and three times per match.',
    'The Hacker can reverse one eligible sabotage. The Civilian can add 15 seconds once, even without sabotage.',
  ] },
  { title: 'Discuss, then vote', lines: [
    'Use room chat or voice when available. Discussion ends when all active humans agree to move on or the timer expires.',
    'Rounds 1 and 2 record suspicion only. Starting in round 3, a strict majority can eliminate someone. You can also skip your vote. Eliminated players can watch.',
    'From Round 3, the Detective can privately check one active player during Discussion. Investigation never casts a vote.',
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
  const [role, setRole] = useState<Role>('DETECTIVE');
  const [phase, setPhase] = useState<'setup' | 'sabotage' | 'challenge' | 'discussion' | 'vote' | 'done'>('setup');
  const [answer, setAnswer] = useState<number | null>(null);
  const [wrong, setWrong] = useState(false);
  const [scenario, setScenario] = useState<'clue' | 'time'>('clue');
  const [notice, setNotice] = useState('');
  const [used, setUsed] = useState(false);
  const [suspect, setSuspect] = useState('Signal Bot');
  const stage = useRef<HTMLElement>(null);
  const exercise = EXERCISES[difficulty];

  function advance(next: typeof phase) {
    setPhase(next);
    requestAnimationFrame(() => stage.current?.focus());
  }

  function usePracticeAbility(message: string) {
    if (used) return;
    setUsed(true);
    setNotice(message);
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
        <label htmlFor="practice-role">Practice role</label>
        <select id="practice-role" className="field__input" value={role} onChange={(event) => {
          const next = ROLES.find((candidate) => candidate === event.target.value);
          if (next) setRole(next);
        }}>
          {ROLES.map((key) => <option key={key} value={key}>{ROLE_GUIDES[key].name}</option>)}
        </select>
        {role === 'HACKER' && <>
          <label htmlFor="practice-sabotage">Simulated sabotage</label>
          <select id="practice-sabotage" className="field__input" value={scenario} onChange={(event) => setScenario(event.target.value === 'time' ? 'time' : 'clue')}>
            <option value="clue">Hidden clue</option><option value="time">Reduced time</option>
          </select>
        </>}
        <Button onClick={() => { setUsed(false); setNotice(''); advance(role === 'MAFIA' ? 'sabotage' : 'challenge'); }}>Start practice</Button>
      </>}
      {phase !== 'setup' && <ul className="tutorial__crew" aria-label="Practice crew">
        <li>You</li><li>Relay Bot</li><li>Signal Bot</li><li>Trace Bot</li>
      </ul>}
      {phase === 'sabotage' && <>
        <p>The next challenge can be sabotaged once this round.</p>
        <div className="sabotage-actions">
          <Button disabled={used} onClick={() => usePracticeAbility('Sample deadline reduced from 60 to 30 seconds.')}>Reduce time</Button>
          <Button disabled={used} onClick={() => usePracticeAbility('Sample escape clue hidden for 30 seconds.')}>Hide clue</Button>
          <Button variant="secondary" onClick={() => advance('challenge')}>Continue to challenge</Button>
        </div>
      </>}
      {phase === 'challenge' && <form onSubmit={(event) => {
        event.preventDefault();
        if (answer === exercise.expected) { setWrong(false); advance('discussion'); }
        else setWrong(true);
      }}>
        <p><strong>Your practice role is {ROLE_GUIDES[role].name}.</strong> Repair the entry terminal by identifying the program output.</p>
        {role === 'HACKER' && <div className="sabotage-actions">
          <p>{scenario === 'clue' ? 'The sample escape clue is hidden.' : 'Sabotage took 30 seconds from a 60-second timer.'}</p>
          <Button type="button" disabled={used} onClick={() => usePracticeAbility(scenario === 'clue'
            ? 'Clue restored. The sample clue reads “Check the relay”.' : 'Restored the 30 seconds removed by sabotage.')}>
            {scenario === 'clue' ? 'Recover Hidden Clue' : 'Restore Sabotaged Time'}
          </Button>
        </div>}
        {role === 'CIVILIAN' && <Button type="button" disabled={used} onClick={() => usePracticeAbility('15 seconds added to the sample timer, from 20 to 35.')}>Extend Challenge Time +15s</Button>}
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
        {role === 'DETECTIVE' && <>
          <label htmlFor="practice-suspect">Round 3 example · choose a practice suspect</label>
          <select id="practice-suspect" className="field__input" value={suspect} disabled={used} onChange={(event) => setSuspect(event.target.value)}>
            <option>Signal Bot</option><option>Relay Bot</option><option>Trace Bot</option>
          </select>
          <Button disabled={used} onClick={() => usePracticeAbility(`${suspect} is ${suspect === 'Signal Bot' ? '' : 'not '}the Mafia. Only you see this practice result.`)}>Investigate Player</Button>
        </>}
        <Button onClick={() => advance('vote')}>Ready to Vote</Button>
      </>}
      {phase === 'vote' && <>
        <p>{role === 'DETECTIVE' ? 'From Round 3 a strict majority can eliminate a player.' : 'Round 1 records suspicion only.'} Practice abstaining when you’re unsure.</p>
        <Button onClick={() => advance('done')}>Abstain</Button>
      </>}
      {phase === 'done' && <>
        <p role="status">Practice complete. You earned 10 example points for the first solve.</p>
        <Button variant="secondary" onClick={() => { setAnswer(null); advance('setup'); }}>Practice again</Button>
      </>}
      {phase !== 'setup' && notice && <p role="status">{notice}</p>}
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
        {step === 1 && <>
          <RoleCards />
          <details>
            <summary>Role ability rules and tips</summary>
            {ROLES.map((role) => <div key={role}>
              <h3>{ROLE_GUIDES[role].name}</h3>
              <p>{ROLE_GUIDES[role].objective} {ROLE_GUIDES[role].ability} {ROLE_GUIDES[role].limits}</p>
              <p className="field__hint">{ROLE_GUIDES[role].tip}</p>
            </div>)}
          </details>
        </>}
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
