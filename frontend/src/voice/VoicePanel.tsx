import { useEffect, useRef, useState } from 'react';
import { useApi } from '../api/ApiProvider';
import type { VoiceReportCategory, GameSnapshot } from '../api/types';
import { Button } from '../components/Button';
import { useMutation } from '../hooks/useMutation';
import { formatClock, useCountdown } from '../pages/ChallengePage';
import { VoiceMesh } from './VoiceMesh';
import type { VoicePeer } from './VoiceMesh';

type Status = 'off' | 'permission' | 'connecting' | 'connected';

interface VoiceSession {
  microphone?: MediaStream;
  context?: AudioContext;
  mesh?: VoiceMesh;
}

function permissionMessage(error: unknown): string {
  const name = error instanceof DOMException ? error.name : '';
  if (name === 'NotAllowedError' || name === 'SecurityError') return 'Microphone permission was denied. Allow it in your browser to use voice.';
  if (name === 'NotFoundError') return 'No microphone was found. Connect a microphone and try again.';
  if (name === 'NotReadableError' || name === 'AbortError') return 'The microphone is unavailable. Check that it is connected and free to use.';
  return 'Voice could not start. You can continue playing and vote as usual.';
}

function captureMicrophone(): Promise<MediaStream> {
  return navigator.mediaDevices.getUserMedia({
    audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true },
    video: false,
  });
}

export function MicrophoneCheck() {
  const [pending, setPending] = useState(false);
  const [status, setStatus] = useState('');
  const [failure, setFailure] = useState('');

  async function check() {
    setStatus('');
    setFailure('');
    if (!navigator.mediaDevices?.getUserMedia || typeof RTCPeerConnection === 'undefined') {
      setFailure('This browser cannot use microphone voice here. Try a current browser on HTTPS.');
      return;
    }
    setPending(true);
    try {
      const microphone = await captureMicrophone();
      microphone.getTracks().forEach((track) => track.stop());
      setStatus('Microphone is available. Enable voice chat when discussion begins.');
    } catch (error) {
      setFailure(permissionMessage(error));
    } finally {
      setPending(false);
    }
  }

  return (
    <div>
      <Button variant="ghost" loading={pending} loadingText="Checking microphone…" onClick={() => void check()}>
        Test microphone for discussion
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
  return (
    <li className="slot slot--filled voice-participant">
      <div className="voice-participant__identity">
        <span className="voice-participant__avatar" aria-hidden="true">{Array.from(name)[0]?.toUpperCase()}</span>
        <span className="slot__name">{name}{own ? ' (you)' : ''}</span>
      </div>
      <span className="slot__tags">
        <span className={`tag${speaking ? ' tag--you' : ''}`} data-testid={own ? 'voice-self-status' : undefined}>
          {micMuted === undefined ? 'Voice off' : micMuted ? 'Mic muted' : speaking ? 'Speaking' : 'Mic on'}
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

export function VoicePanel({ game, code, token }: { game: GameSnapshot; code: string; token: string }) {
  const api = useApi();
  const [status, setStatus] = useState<Status>('off');
  const [message, setMessage] = useState('');
  const [peers, setPeers] = useState<Record<string, VoicePeer>>({});
  const [muted, setMuted] = useState(true);
  const [deafened, setDeafened] = useState(false);
  const [localMutes, setLocalMutes] = useState<string[]>([]);
  const [reported, setReported] = useState<string | null>(null);
  const [reportSent, setReportSent] = useState(false);
  const [category, setCategory] = useState<VoiceReportCategory>('HARASSMENT');
  const current = useRef<VoiceSession | null>(null);
  const seconds = useCountdown(game.secondsRemaining, `${game.stateVersion}-${game.phaseDeadline}`);
  const supported = game.voiceEnabled !== false && Boolean(api.voiceUrl);
  const humans = game.players.filter((player) => player.isActive && !player.isBot);
  const hasPartner = humans.some((player) => player.id !== game.me.id);
  const eligible = supported && hasPartner && game.me.isActive && seconds !== 0;
  const report = useMutation((id: string, reason: VoiceReportCategory) => api.reportVoice!(code, token, id, reason));

  function release() {
    const session = current.current;
    current.current = null;
    session?.mesh?.close();
    session?.microphone?.getTracks().forEach((track) => track.stop());
    if (session?.context && session.context.state !== 'closed') void session.context.close().catch(() => {});
  }

  function stop(reason = '') {
    release();
    setPeers({});
    setMuted(true);
    setStatus('off');
    setMessage(reason);
  }

  useEffect(() => {
    const leavePage = () => stop();
    window.addEventListener('pagehide', leavePage);
    return () => {
      window.removeEventListener('pagehide', leavePage);
      release();
    };
  }, []);

  useEffect(() => {
    if (!eligible && current.current) stop('Voice has ended for this discussion.');
  }, [eligible]);

  async function enable() {
    if (!eligible || current.current || !api.voiceUrl) return;
    if (!navigator.mediaDevices?.getUserMedia || typeof RTCPeerConnection === 'undefined'
        || typeof WebSocket === 'undefined') {
      setMessage('This browser cannot use microphone voice here. Try a current browser on HTTPS.');
      return;
    }
    const session: VoiceSession = {};
    current.current = session;
    setMessage('');
    setStatus('permission');
    try {
      if (typeof AudioContext !== 'undefined') {
        session.context = new AudioContext();
        void session.context.resume().catch(() => {});
      }
      const mic = await captureMicrophone();
      if (current.current !== session) {
        mic.getTracks().forEach((track) => track.stop());
        return;
      }
      session.microphone = mic;
      mic.getAudioTracks().forEach((track) => {
        track.enabled = false;
        track.onended = () => {
          if (current.current === session) stop('Your microphone was disconnected. Reconnect it and try again.');
        };
      });
      setMuted(true);
      setStatus('connecting');
      session.mesh = new VoiceMesh(api.voiceUrl(code), token, mic,
        (update) => { if (current.current === session) setPeers(update); },
        () => { if (current.current === session) setStatus('connected'); },
        (error) => { if (current.current === session) stop(error); });
    } catch (error) {
      if (current.current === session) stop(permissionMessage(error));
    }
  }

  return (
    <section className="phase-panel" aria-labelledby="discussion-heading">
      <h2 id="discussion-heading">Talk it over</h2>
      {seconds !== null && <p>Discussion time left <strong>{formatClock(seconds)}</strong></p>}
      <p>Share what you noticed. Voting opens when discussion ends.</p>
      <p className="field__hint">
        {game.round < 3 ? `Round ${game.round} uses suspicion voting. Nobody can be eliminated until round 3.` : 'This round’s vote can eliminate a player.'}
      </p>
      {!game.me.isActive ? <p>Discussion audio is limited to active players.</p> : !hasPartner
        ? <p>No other human players are available for voice chat.</p> : supported && (
        <>
          <h3>Voice chat</h3>
          <p className="field__hint">Keep personal information private. Voice is optional. Direct connections can expose network addresses to peers.</p>
          <p role="status">{{
            off: 'Voice off', permission: 'Waiting for microphone permission…',
            connecting: 'Connecting voice…', connected: 'Voice connected',
          }[status]}</p>
          {message && <p role="alert" className="form-error">{message}</p>}
          <div className="sabotage-actions">
            {status === 'off' && <Button disabled={!eligible} onClick={() => void enable()}>{message ? 'Reconnect voice' : 'Enable voice chat'}</Button>}
            {status === 'connected' && (
              <>
                <Button aria-pressed={!muted} onClick={() => {
                  current.current?.mesh?.setMuted(!muted);
                  setMuted(!muted);
                }}>{muted ? 'Unmute microphone' : 'Mute microphone'}</Button>
                <Button variant="ghost" aria-pressed={deafened} onClick={() => setDeafened(!deafened)}>
                  {deafened ? 'Undeafen' : 'Deafen'}
                </Button>
              </>
            )}
            {status !== 'off' && <Button variant="ghost" onClick={() => stop()}>Disable voice chat</Button>}
          </div>
          <ul className="slots" aria-label="Discussion participants">
            {humans.map((player) => {
              const own = player.id === game.me.id;
              return <Participant key={player.id} name={player.name} own={own} context={current.current?.context}
                stream={own ? current.current?.microphone : undefined} peer={peers[player.id]}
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
      )}
    </section>
  );
}
