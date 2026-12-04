import { useCallback, useEffect, useRef, useState } from 'react';
import { useApi } from '../api/ApiProvider';
import type { GameSnapshot } from '../api/types';
import { VoiceMesh } from './VoiceMesh';
import type { VoicePeer } from './VoiceMesh';

export type VoiceStatus = 'off' | 'permission' | 'connecting' | 'reconnecting' | 'connected';

interface VoiceSession {
  microphone?: MediaStream;
  context?: AudioContext;
  mesh?: VoiceMesh;
  muted: boolean;
  retries: number;
  connectedAt: number;
  retryTimer?: ReturnType<typeof setTimeout>;
}

const RETRY_DELAYS_MS = [1000, 2000, 4000, 8000];
/** A connection that lasted this long earns a fresh set of retries. */
const STABLE_MS = 10_000;

export const UNSUPPORTED = 'This browser cannot use microphone voice here. Try a current browser on HTTPS.';

export function voiceSupported(): boolean {
  return Boolean(navigator.mediaDevices?.getUserMedia) && typeof RTCPeerConnection !== 'undefined'
    && typeof WebSocket !== 'undefined';
}

export function permissionMessage(error: unknown): string {
  const name = error instanceof DOMException ? error.name : '';
  if (name === 'NotAllowedError' || name === 'SecurityError') return 'Microphone permission was denied. Allow it in your browser to use voice.';
  if (name === 'NotFoundError') return 'No microphone was found. Connect a microphone and try again.';
  if (name === 'NotReadableError' || name === 'AbortError') return 'The microphone is unavailable. Check that it is connected and free to use.';
  return 'Voice could not start. You can continue playing and vote as usual.';
}

export function captureMicrophone(): Promise<MediaStream> {
  return navigator.mediaDevices.getUserMedia({
    audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true },
    video: false,
  });
}

export interface Voice {
  /** Voice is enabled for this match and this player has another human to talk to. */
  offered: boolean;
  status: VoiceStatus;
  message: string;
  peers: Record<string, VoicePeer>;
  muted: boolean;
  microphone: MediaStream | undefined;
  context: AudioContext | undefined;
  join: () => Promise<void>;
  leave: () => void;
  toggleMuted: () => void;
}

/**
 * One voice session for the whole match. The microphone is requested only by `join`,
 * starts muted, and is released on leave, elimination, refusal, page exit and unmount.
 */
export function useVoice(game: GameSnapshot, code: string, token: string): Voice {
  const api = useApi();
  const [status, setStatus] = useState<VoiceStatus>('off');
  const [message, setMessage] = useState('');
  const [peers, setPeers] = useState<Record<string, VoicePeer>>({});
  const [muted, setMuted] = useState(true);
  const current = useRef<VoiceSession | null>(null);
  const offered = game.voiceEnabled !== false && Boolean(api.voiceUrl) && game.me.isActive
    && game.players.some((p) => p.id !== game.me.id && p.isActive && !p.isBot);

  const release = useCallback(() => {
    const session = current.current;
    current.current = null;
    if (!session) return;
    clearTimeout(session.retryTimer);
    session.mesh?.close();
    session.microphone?.getTracks().forEach((track) => track.stop());
    if (session.context && session.context.state !== 'closed') void session.context.close().catch(() => {});
  }, []);

  const stop = useCallback((reason = '') => {
    release();
    setPeers({});
    setMuted(true);
    setStatus('off');
    setMessage(reason);
  }, [release]);

  useEffect(() => {
    const leavePage = () => stop();
    window.addEventListener('pagehide', leavePage);
    return () => {
      window.removeEventListener('pagehide', leavePage);
      release();
    };
  }, [stop, release]);

  useEffect(() => {
    if (!offered && current.current) stop('Voice has ended for you in this match.');
  }, [offered, stop]);

  function connect(session: VoiceSession, microphone: MediaStream) {
    session.mesh = new VoiceMesh(api.voiceUrl!(code), token, microphone,
      (update) => { if (current.current === session) setPeers(update); },
      () => {
        if (current.current !== session) return;
        session.connectedAt = Date.now();
        setStatus('connected');
      },
      (reason, retryable) => {
        if (current.current !== session) return;
        if (session.connectedAt && Date.now() - session.connectedAt > STABLE_MS) session.retries = 0;
        session.connectedAt = 0;
        const delay = RETRY_DELAYS_MS[session.retries];
        if (!retryable || delay === undefined) {
          stop(reason);
          return;
        }
        session.retries += 1;
        setPeers({});
        setStatus('reconnecting');
        session.retryTimer = setTimeout(() => {
          if (current.current === session) connect(session, microphone);
        }, delay);
      },
      session.muted);
  }

  async function join() {
    if (!offered || current.current) return;
    if (!voiceSupported()) {
      setMessage(UNSUPPORTED);
      return;
    }
    const session: VoiceSession = { muted: true, retries: 0, connectedAt: 0 };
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
      connect(session, mic);
    } catch (error) {
      if (current.current === session) stop(permissionMessage(error));
    }
  }

  function toggleMuted() {
    const session = current.current;
    if (!session?.mesh) return;
    session.muted = !session.muted;
    session.mesh.setMuted(session.muted);
    setMuted(session.muted);
  }

  return {
    offered, status, message, peers, muted, join, toggleMuted,
    leave: () => stop(),
    microphone: current.current?.microphone,
    context: current.current?.context,
  };
}
