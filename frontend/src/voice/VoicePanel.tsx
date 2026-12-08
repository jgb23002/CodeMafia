import { useEffect, useRef, useState } from 'react';
import type { ChatPlayer } from '../api/types';
import { Avatar } from '../components/Avatar';
import { Button } from '../components/Button';
import { PlayerName } from '../components/PlayerName';
import { UNSUPPORTED, captureMicrophone, permissionMessage, voiceSupported } from './useVoice';
import type { Voice } from './useVoice';
import type { VoicePeer } from './VoiceMesh';

function MicrophoneCheck() {
  const [pending, setPending] = useState(false);
  const [status, setStatus] = useState('');
  const [failure, setFailure] = useState('');

  async function check() {
    setStatus('');
    setFailure('');
    if (!voiceSupported()) {
      setFailure(UNSUPPORTED);
      return;
    }
    setPending(true);
    try {
      const microphone = await captureMicrophone();
      microphone.getTracks().forEach((track) => track.stop());
      setStatus('Microphone is available. Join voice when you’re ready.');
    } catch (error) {
      setFailure(permissionMessage(error));
    } finally {
      setPending(false);
    }
  }

  return (
    <div>
      <Button variant="ghost" loading={pending} loadingText="Checking microphone…" onClick={() => void check()}>
        Test microphone
      </Button>
      {status && <p role="status">{status}</p>}
      {failure && <p role="alert" className="form-error">{failure}</p>}
    </div>
  );
}

function useAudioLevel(context: AudioContext | undefined, stream: MediaStream | undefined): number {
  const [level, setLevel] = useState(0);
  useEffect(() => {
    setLevel(0);
    if (!context || !stream || context.state === 'closed') return;
    const source = context.createMediaStreamSource(stream);
    const analyser = context.createAnalyser();
    analyser.fftSize = 256;
    source.connect(analyser);
    const data = new Float32Array(analyser.fftSize);
    const timer = setInterval(() => {
      analyser.getFloatTimeDomainData(data);
      const rms = Math.sqrt(data.reduce((sum, value) => sum + value * value, 0) / data.length);
      setLevel(rms);
    }, 120);
    return () => {
      clearInterval(timer);
      source.disconnect();
      analyser.disconnect();
    };
  }, [context, stream]);
  return level;
}

function RemoteAudio({ name, stream, muted }: { name: string; stream: MediaStream; muted: boolean }) {
  const ref = useRef<HTMLAudioElement>(null);
  const [blocked, setBlocked] = useState(false);
  useEffect(() => {
    const audio = ref.current;
    if (!audio) return;
    let active = true;
    audio.srcObject = stream;
    void audio.play().then(() => { if (active) setBlocked(false); }, () => { if (active) setBlocked(true); });
    return () => {
      active = false;
      audio.pause();
      audio.srcObject = null;
    };
  }, [stream]);
  return (
    <>
      <audio ref={ref} autoPlay muted={muted} data-testid="voice-playback" />
      {blocked && !muted && <Button variant="ghost" onClick={() => {
        void ref.current?.play().then(() => setBlocked(false), () => setBlocked(true));
      }}>Play audio from {name}</Button>}
    </>
  );
}

function Participant({
  player, peer, context, stream, own, muted, deafened, blocked, onMute, onReport, onBlock,
}: {
  player: ChatPlayer; peer?: VoicePeer; context?: AudioContext; stream?: MediaStream;
  own: boolean; muted: boolean; deafened: boolean; blocked: boolean;
  onMute?: () => void; onReport?: () => void; onBlock?: () => void;
}) {
  const { name, avatarId } = player;
  const menu = useRef<HTMLDetailsElement>(null);
  const input = stream ?? peer?.stream;
  const level = useAudioLevel(context, input);
  const micMuted = own ? (stream ? muted : undefined) : peer?.muted;
  const speaking = !micMuted && level > 0.025;
  const linkLabel = peer?.link === 'lost' ? 'Can’t connect' : peer?.link === 'connecting' ? 'Connecting…' : null;
  return (
    <li className="slot slot--filled voice-participant">
      <div className="voice-participant__row">
        <span className="player-label">
          <Avatar id={avatarId} />
          <PlayerName name={name} />
          {own && <span className="tag tag--you">You</span>}
        </span>
        {onMute && peer && <Button variant="ghost" aria-label={muted ? `Unmute ${name}` : `Mute ${name}`}
          aria-pressed={muted} onClick={onMute}>
          {muted ? 'Unmute' : 'Mute'}
        </Button>}
        {(onReport || onBlock) && <details className="voice-participant__menu" ref={menu} onKeyDown={(event) => {
          if (event.key === 'Escape' && menu.current?.open) {
            event.stopPropagation();
            menu.current.open = false;
            menu.current.querySelector('summary')?.focus();
          }
        }}>
          <summary aria-label={`More options for ${name}`}>⋯</summary>
          <div className="voice-participant__menu-actions">
            {onReport && <Button variant="ghost" aria-label={`Report ${name}`} onClick={() => {
              if (menu.current) menu.current.open = false;
              onReport();
            }}>Report</Button>}
            {onBlock && <Button variant="ghost" aria-label={`${blocked ? 'Unblock' : 'Block'} ${name}`} onClick={() => {
              if (menu.current) menu.current.open = false;
              onBlock();
              menu.current?.querySelector('summary')?.focus();
            }}>{blocked ? 'Unblock' : 'Block'}</Button>}
          </div>
        </details>}
      </div>
      <span className="slot__tags">
        <span className={`tag${speaking ? ' tag--you' : ''}`} data-testid={own ? 'voice-self-status' : undefined}>
          {linkLabel ?? (micMuted === undefined ? 'Voice off' : micMuted ? 'Mic muted' : speaking ? 'Speaking' : 'Mic on')}
        </span>
        {own && stream && <meter min={0} max={0.35} value={Math.min(0.35, level)} aria-label="Microphone level" />}
        {blocked && <span className="tag">Blocked</span>}
      </span>
      {!own && peer?.stream && <RemoteAudio name={name} stream={peer.stream} muted={muted || deafened} />}
    </li>
  );
}

/** Voice controls and participants. The session itself lives in useVoice, so hiding this never drops audio. */
export function VoicePanel({ players, playerId, voice, blocked, onReport, onBlock }: {
  players: ChatPlayer[];
  playerId: string;
  voice: Voice;
  blocked: ReadonlySet<string>;
  onBlock: (playerId: string) => void;
  onReport?: (player: ChatPlayer) => void;
}) {
  const { status, message, peers, muted } = voice;
  const [deafened, setDeafened] = useState(false);
  const [localMutes, setLocalMutes] = useState<string[]>([]);
  const humans = players.filter((player) => player.isActive && !player.isBot);
  const connectionLost = Object.values(peers).some((peer) => peer.link === 'lost');

  return (
    <>
      <p className="field__hint">Voice is optional and audio is never recorded. Direct connections can expose network addresses to peers.</p>
      <p role="status">{{
        off: 'Not in voice', permission: 'Waiting for microphone permission…', connecting: 'Connecting voice…',
        reconnecting: 'Connection lost. Reconnecting voice…', connected: 'Voice connected',
      }[status]}</p>
      {message && <p role="alert" className="form-error">{message}</p>}
      {connectionLost && (
        <div>
          <p className="field__hint">Voice couldn’t connect to everyone. Room chat is still available.</p>
          <Button variant="ghost" onClick={voice.reconnect}>Retry voice connections</Button>
        </div>
      )}
      <div className="voice-actions">
        {status === 'off' && <Button onClick={() => void voice.join()}>{message ? 'Reconnect voice' : 'Join voice'}</Button>}
        {status === 'connected' && (
          <>
            <Button aria-label={muted ? 'Unmute microphone' : 'Mute microphone'} variant="ghost" onClick={voice.toggleMuted}>
              {muted ? 'Unmute mic' : 'Mute mic'}
            </Button>
            <Button variant="ghost" aria-pressed={deafened} onClick={() => setDeafened(!deafened)}>
              {deafened ? 'Undeafen' : 'Deafen'}
            </Button>
          </>
        )}
        {status !== 'off' && <Button variant="ghost" onClick={voice.leave}>Leave voice</Button>}
      </div>
      {status === 'off' && <MicrophoneCheck />}
      {voice.inputs.length > 1 && voice.microphone && (
        <details>
          <summary>Microphone settings</summary>
          <label htmlFor="voice-input">Microphone input</label>
          <select id="voice-input" className="field__input" value={voice.inputId}
            disabled={voice.switching || status !== 'connected'} onChange={(event) => void voice.switchInput(event.target.value)}>
            {!voice.inputs.some((input) => input.id === voice.inputId) && <option value={voice.inputId}>Current microphone</option>}
            {voice.inputs.map((input) => <option key={input.id} value={input.id}>{input.label}</option>)}
          </select>
          {voice.switching && <p role="status">Switching microphone…</p>}
        </details>
      )}
      <ul className="slots" aria-label="Voice participants">
        {humans.map((player) => {
          const own = player.id === playerId;
          const isBlocked = blocked.has(player.id);
          return <Participant key={player.id} player={player} own={own} context={voice.context}
            stream={own ? voice.microphone : undefined} peer={peers[player.id]}
            muted={own ? muted : isBlocked || localMutes.includes(player.id)} deafened={deafened} blocked={isBlocked}
            onBlock={own ? undefined : () => onBlock(player.id)}
            onMute={own || isBlocked ? undefined : () => setLocalMutes((previous) =>
              previous.includes(player.id) ? previous.filter((id) => id !== player.id) : [...previous, player.id])}
            onReport={own || !onReport ? undefined : () => onReport(player)} />;
        })}
      </ul>
    </>
  );
}
