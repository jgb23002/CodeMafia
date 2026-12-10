import { useEffect, useRef, useState } from 'react';
import type { FormEvent, PointerEvent } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { useApi } from '../api/ApiProvider';
import { ApiError } from '../api/errors';
import { STANDARD_DECK } from '../api/types';
import type { ChallengeDeck, JoinResult } from '../api/types';
import { Button } from '../components/Button';
import { Avatar } from '../components/Avatar';
import { ExitDoor } from '../components/ExitDoor';
import { PhaseLoop } from '../components/landing/PhaseLoop';
import { RoleCards } from '../components/landing/RoleCards';
import { WinConditions } from '../components/landing/WinConditions';
import { TextField } from '../components/TextField';
import { useMutation } from '../hooks/useMutation';
import { usePrefersReducedMotion } from '../hooks/usePrefersReducedMotion';
import { normalizeCode, normalizeName, validateCode, validateName } from '../lib/validation';
import { AVATARS, DEFAULT_AVATAR } from '../lib/avatars';
import type { AvatarId } from '../lib/avatars';
import { useSession } from '../session/SessionProvider';
import { readPreferences, savePreferences } from '../session/preferences';

const AVATAR_IDS = Object.keys(AVATARS) as AvatarId[];

const SEARCH_KEY = 'codemafia.matchmakingSearch';

function savedSearchToken(): string | null {
  try { return sessionStorage.getItem(SEARCH_KEY); } catch { return null; }
}

function saveSearchToken(token: string | null) {
  try {
    if (token) sessionStorage.setItem(SEARCH_KEY, token);
    else sessionStorage.removeItem(SEARCH_KEY);
  } catch { /* In-memory retry is still available for this screen. */ }
}

export function HomePage() {
  const api = useApi();
  const { seat, setSeat, recentSeats, forgetRecent } = useSession();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();

  const [preferences] = useState(readPreferences);
  const [name, setName] = useState(preferences.name);
  const [avatarId, setAvatarId] = useState(preferences.avatarId);
  const [tutorial, setTutorial] = useState(preferences.tutorial);
  const [code, setCode] = useState(() => normalizeCode(searchParams.get('code') ?? ''));
  const [nameError, setNameError] = useState<string | null>(null);
  const [codeError, setCodeError] = useState<string | null>(null);

  const [decks, setDecks] = useState<ChallengeDeck[]>([]);
  const [deck, setDeck] = useState(STANDARD_DECK);
  useEffect(() => {
    let active = true;
    // Without the list (older server, mock API, network error) hosts simply get Classic.
    api.listChallengeDecks?.().then((list) => { if (active) setDecks(list); }, () => {});
    return () => { active = false; };
  }, [api]);

  const create = useMutation((playerName: string) => {
    if (deck !== STANDARD_DECK) return api.createRoom(playerName, avatarId, deck);
    return avatarId === DEFAULT_AVATAR ? api.createRoom(playerName) : api.createRoom(playerName, avatarId);
  });
  const join = useMutation((roomCode: string, playerName: string) => avatarId === DEFAULT_AVATAR
    ? api.joinRoom(roomCode, playerName) : api.joinRoom(roomCode, playerName, undefined, avatarId));
  const searchToken = useRef<string | null>(null);
  const find = useMutation((playerName: string) => {
    if (!api.findMatch) throw new ApiError('MATCHMAKING_DISABLED');
    const token = searchToken.current ?? savedSearchToken()
      ?? btoa(String.fromCharCode(...crypto.getRandomValues(new Uint8Array(32)))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
    searchToken.current = token;
    saveSearchToken(token);
    return avatarId === DEFAULT_AVATAR ? api.findMatch(playerName, token) : api.findMatch(playerName, token, avatarId);
  });
  const pending = create.pending || join.pending || find.pending;
  const reducedMotion = usePrefersReducedMotion();

  /** Subtle hex parallax: mouse only, never with reduced motion. Writes CSS vars, no re-render. */
  function handleHeroPointer(event: PointerEvent<HTMLElement>) {
    if (reducedMotion || event.pointerType !== 'mouse') return;
    const box = event.currentTarget.getBoundingClientRect();
    event.currentTarget.style.setProperty('--px', ((event.clientX - box.left) / box.width - 0.5).toFixed(3));
    event.currentTarget.style.setProperty('--py', ((event.clientY - box.top) / box.height - 0.5).toFixed(3));
  }

  function enterRoom(result: JoinResult, playerName: string, mode: 'PUBLIC' | 'PRIVATE' = 'PRIVATE') {
    savePreferences({ name: playerName, avatarId });
    setSeat({
      roomCode: result.roomCode,
      playerId: result.playerId,
      playerName,
      playerToken: result.playerToken,
      ...(mode === 'PUBLIC' ? { mode } : {}),
    });
    navigate(`/room/${result.roomCode}`);
  }

  function checkName(): string | null {
    const playerName = normalizeName(name);
    const error = validateName(playerName);
    setNameError(error);
    return error ? null : playerName;
  }

  async function handleFind(event: FormEvent) {
    event.preventDefault();
    if (pending) return;
    if (seat?.mode === 'PUBLIC') {
      navigate(`/room/${seat.roomCode}`);
      return;
    }
    const playerName = checkName();
    if (!playerName) return;
    create.reset();
    join.reset();
    const result = await find.run(playerName);
    if (result.ok) enterRoom(result.data, playerName, 'PUBLIC');
    if (result.ok || result.error.code === 'QUEUE_ENDED') {
      searchToken.current = null;
      saveSearchToken(null);
    }
  }

  async function handleCreate(event: FormEvent) {
    event.preventDefault();
    join.reset();
    find.reset();
    const playerName = checkName();
    if (!playerName) return;
    const result = await create.run(playerName);
    if (result.ok) enterRoom(result.data, playerName);
  }

  async function handleJoin(event: FormEvent) {
    event.preventDefault();
    create.reset();
    find.reset();
    // This tab already has a seat in that room: resume it instead of registering again.
    if (seat?.roomCode === code) {
      navigate(`/room/${code}`);
      return;
    }
    const playerName = checkName();
    const roomCodeError = validateCode(code);
    setCodeError(roomCodeError);
    if (!playerName || roomCodeError) return;
    const result = await join.run(code, playerName);
    if (result.ok) enterRoom(result.data, playerName);
  }

  return (
    <div className="landing">
      <section className="hero" onPointerMove={handleHeroPointer} aria-labelledby="hero-title">
        <div className="hero__intro">
          <ExitDoor state={pending ? 'open' : 'closed'} className="hero__door" />
          <div className="hero__headline">
            <p className="eyebrow">4-player social deduction{'\u00a0'}· coding puzzles</p>
            <h1 id="hero-title" className="hero__title">
              <span className="hero__title-line">Escape</span>{' '}
              <span className="hero__title-line hero__title-line--accent">the System</span>
            </h1>
          </div>
        </div>
        <div className="hero__pitch">
          <p>Four players solve coding puzzles to escape, while one of them is secretly the <strong>Mafia</strong>.</p>
          <div className="sabotage-actions">
            <Link className="button button--secondary" to="/how-to-play">How to Play</Link>
            {tutorial === 'new' && <Button variant="ghost" onClick={() => {
              savePreferences({ tutorial: 'skipped' });
              setTutorial('skipped');
            }}>Skip tutorial</Button>}
            {tutorial === 'completed' && <span className="field__hint">Tutorial complete</span>}
          </div>
        </div>

        {/* Jiya's resume and reconnect (Week 13), unchanged. */}
        {seat && (
          <div className="banner">
            <p>Already playing as {seat.playerName} in room {seat.roomCode}?</p>
            <Button variant="ghost" onClick={() => navigate(`/room/${seat.roomCode}`)}>
              Resume my room
            </Button>
          </div>
        )}

        {recentSeats.filter((r) => r.playerId !== seat?.playerId).length > 0 && (
          <section className="card rejoin" aria-labelledby="rejoin-heading">
            <h2 id="rejoin-heading">Reconnect to a game</h2>
            <p className="card__text">Closed a tab by accident? Pick your seat to continue where the room is now.</p>
            <ul className="rejoin__list">
              {recentSeats
                .filter((r) => r.playerId !== seat?.playerId)
                .map((r) => (
                  <li key={r.playerId} className="rejoin__item">
                    <span>
                      {r.playerName} · room {r.roomCode}
                    </span>
                    <span className="rejoin__buttons">
                      <Button
                        variant="ghost"
                        onClick={() => {
                          setSeat(r);
                          navigate(`/room/${r.roomCode}`);
                        }}
                      >
                        Rejoin as {r.playerName}
                      </Button>
                      <Button
                        variant="ghost"
                        aria-label={`Forget ${r.playerName} in room ${r.roomCode}`}
                        onClick={() => forgetRecent(r.playerId)}
                      >
                        Forget
                      </Button>
                    </span>
                  </li>
                ))}
            </ul>
          </section>
        )}

        <div className="console">
          <div className="console__bar" aria-hidden="true">
            <span />
            <span />
            <span />
            <code>room.connect</code>
          </div>
          <div className="console__body">
            <TextField
              id="player-name"
              label="Your name"
              hint="1–40 characters"
              error={nameError}
              value={name}
              onChange={(e) => {
                setName(e.target.value);
                setNameError(null);
              }}
              autoComplete="nickname"
            />

            <fieldset className="avatar-picker">
              <legend>Player avatar</legend>
              <div className="avatar-picker__options">
                {AVATAR_IDS.map((id) => (
                  <label key={id} className="avatar-picker__option" title={AVATARS[id].label}>
                    <input type="radio" name="avatar" className="visually-hidden" checked={avatarId === id}
                      onChange={() => { setAvatarId(id); savePreferences({ avatarId: id }); }} />
                    <Avatar id={id} /><span className="visually-hidden">{AVATARS[id].label}</span>
                  </label>
                ))}
              </div>
            </fieldset>

            <div className="entry-modes">
              <section className="entry-mode" aria-labelledby="public-game-heading">
                <h2 id="public-game-heading">Public Game</h2>
                <p>Play with online players. Bots can fill open seats.</p>
                <form className="entry-mode__form" onSubmit={handleFind} noValidate>
                  <Button type="submit" loading={find.pending} loadingText="Finding available matches…" disabled={pending || !api.findMatch}>
                    Find a Match
                  </Button>
                  {!api.findMatch && <p className="field__hint">Public games require the live server.</p>}
                  {find.error && <p className="form-error" role="alert">{find.error.message}</p>}
                </form>
              </section>
              <section className="entry-mode" aria-labelledby="private-game-heading">
                <h2 id="private-game-heading">Private Game</h2>
                <p>Play with friends using a private room code.</p>
                <form className="entry-mode__form" onSubmit={handleCreate} aria-label="Create a room" noValidate>
                  {decks.length > 1 && (
                    <fieldset className="deck-picker" disabled={pending}>
                      <legend>Challenge deck</legend>
                      {decks.map((option) => (
                        <label key={option.id} className="deck-picker__option">
                          <input type="radio" name="challenge-deck" value={option.id} checked={deck === option.id}
                            onChange={() => { setDeck(option.id); create.reset(); }} />
                          <span className="deck-picker__text">
                            <span className="deck-picker__name">{option.name}</span>
                            <span className="deck-picker__description">{option.description}</span>
                          </span>
                        </label>
                      ))}
                    </fieldset>
                  )}
                  <Button type="submit" loading={create.pending} loadingText="Creating…" disabled={pending}>
                    Create Private Room
                  </Button>
                  {create.error && (
                    <p className="form-error" role="alert">
                      {create.error.message}
                    </p>
                  )}
                </form>

                <p className="console__divider">
                  <span>or join with a code</span>
                </p>

                <form className="entry-mode__form" onSubmit={handleJoin} aria-label="Join a room" noValidate>
                  <TextField
                    id="room-code"
                    label="Room code"
                    className="field__input--code"
                    error={codeError}
                    value={code}
                    onChange={(e) => {
                      setCode(normalizeCode(e.target.value));
                      setCodeError(null);
                      join.reset();
                    }}
                    placeholder="ABC234"
                    autoComplete="off"
                    autoCapitalize="characters"
                    spellCheck={false}
                  />
                  <Button type="submit" variant="secondary" loading={join.pending} loadingText="Joining…" disabled={pending}>
                    Join Private Room
                  </Button>
                  {join.error && (
                    <p className="form-error" role="alert">
                      {join.error.message}
                    </p>
                  )}
                </form>
              </section>
            </div>
          </div>
        </div>
      </section>

      <section className="landing-section" aria-labelledby="how-title">
        <p className="eyebrow">How it plays</p>
        <h2 id="how-title">Five phases. Up to five rounds.</h2>
        <PhaseLoop />
      </section>

      <section className="landing-section" aria-labelledby="roles-title">
        <p className="eyebrow">Roles</p>
        <h2 id="roles-title">Who’s in the room?</h2>
        <p className="landing-section__lede">
          Roles are dealt in secret. The Detective, Hacker and Civilian each bring a different ability to the escape team.
        </p>
        <RoleCards />
      </section>

      <section className="landing-section" aria-labelledby="win-title">
        <p className="eyebrow">How to win</p>
        <h2 id="win-title">Escape, or stop the escape.</h2>
        <WinConditions />
      </section>
    </div>
  );
}
