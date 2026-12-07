import { useEffect, useRef, useState } from 'react';
import { useApi } from '../api/ApiProvider';
import type { VoiceReportCategory, GameSnapshot } from '../api/types';
import { Button } from '../components/Button';
import { useMutation } from '../hooks/useMutation';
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
  name, peer, context, stream, own, muted, deafened, onMute, onReport,
}: {
  name: string; peer?: VoicePeer; context?: AudioContext; stream?: MediaStream;
  own: boolean; muted: boolean; deafened: boolean; onMute?: () => void; onReport?: () => void;
}) {
  const input = stream ?? peer?.stream;
  const level = useAudioLevel(context, input);
  const micMuted = own ? (stream ? muted : undefined) : peer?.muted;
  const speaking = !micMuted && level > 0.025;
  const linkLabel = peer?.link === 'lost' ? 'Can’t connect' : peer?.link === 'connecting' ? 'Connecting…' : null;
  return (
    <li className="slot slot--filled voice-participant">
      <div className="voice-participant__identity">
        <span className="voice-participant__avatar" aria-hidden="true">{Array.from(name)[0]?.toUpperCase()}</span>
        <span className="slot__name">{name}{own ? ' (you)' : ''}</span>
      </div>
      <span className="slot__tags">
        <span className={`tag${speaking ? ' tag--you' : ''}`} data-testid={own ? 'voice-self-status' : undefined}>
          {linkLabel ?? (micMuted === undefined ? 'Voice off' : micMuted ? 'Mic muted' : speaking ? 'Speaking' : 'Mic on')}
        </span>
        {own && stream && <meter min={0} max={0.35} value={Math.min(0.35, level)} aria-label="Microphone level" />}
        {onMute && peer && <Button variant="ghost" aria-pressed={muted} onClick={onMute}>
          {muted ? `Unmute ${name}` : `Mute ${name}`}
        </Button>}
        {onReport && <Button variant="ghost" onClick={onReport}>Report {name}</Button>}
      </span>
      {!own && peer?.stream && <RemoteAudio name={name} stream={peer.stream} muted={muted || deafened} />}
    </li>
  );
}

/** Voice controls and participants. The session itself lives in useVoice, so hiding this never drops audio. */
export function VoicePanel({ game, code, token, voice }: { game: GameSnapshot; code: string; token: string; voice: Voice }) {
  const api = useApi();
  const { status, message, peers, muted } = voice;
  const [deafened, setDeafened] = useState(false);
  const [localMutes, setLocalMutes] = useState<string[]>([]);
  const [reported, setReported] = useState<string | null>(null);
  const [reportSent, setReportSent] = useState(false);
  const [category, setCategory] = useState<VoiceReportCategory>('HARASSMENT');
  const humans = game.players.filter((player) => player.isActive && !player.isBot);
  const report = useMutation((id: string, reason: VoiceReportCategory) => api.reportVoice!(code, token, id, reason));
  const connectionLost = Object.values(peers).some((peer) => peer.link === 'lost');

  return (
    <>
      <p className="field__hint">Optional, never recorded, and open for the whole match. Keep personal information private. Direct connections can expose network addresses to peers.</p>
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
      <div className="sabotage-actions">
        {status === 'off' && <Button onClick={() => void voice.join()}>{message ? 'Reconnect voice' : 'Join voice'}</Button>}
        {status === 'connected' && (
          <Button variant="ghost" aria-pressed={deafened} onClick={() => setDeafened(!deafened)}>
            {deafened ? 'Undeafen' : 'Deafen'}
          </Button>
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
          const own = player.id === game.me.id;
          return <Participant key={player.id} name={player.name} own={own} context={voice.context}
            stream={own ? voice.microphone : undefined} peer={peers[player.id]}
            muted={own ? muted : localMutes.includes(player.id)} deafened={deafened}
            onMute={own ? undefined : () => setLocalMutes((previous) =>
              previous.includes(player.id) ? previous.filter((id) => id !== player.id) : [...previous, player.id])}
            onReport={own || !api.reportVoice ? undefined : () => {
              report.reset();
              setReportSent(false);
              setReported(player.id);
            }} />;
        })}
      </ul>
      {reported && <form className="voice-report" onSubmit={async (event) => {
        event.preventDefault();
        const result = await report.run(reported, category);
        if (result.ok) { setReported(null); setReportSent(true); }
      }}>
        <label htmlFor="voice-report-category">Reason for reporting {game.players.find((player) => player.id === reported)?.name}</label>
        <select id="voice-report-category" value={category} onChange={(event) => setCategory(event.target.value as VoiceReportCategory)}>
          <option value="HARASSMENT">Harassment</option><option value="HATE">Hate speech</option>
          <option value="THREATS">Threats</option><option value="OTHER">Other inappropriate behavior</option>
        </select>
        <Button type="submit" loading={report.pending}>Send report</Button>
        <Button variant="ghost" type="button" onClick={() => setReported(null)}>Cancel report</Button>
        {report.error && <p role="alert" className="form-error">{report.error.message}</p>}
      </form>}
      {reportSent && <p role="status">Report saved for moderator review.</p>}
    </>
  );
}
