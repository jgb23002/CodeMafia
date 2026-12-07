import { useEffect, useRef, useState } from 'react';
import type { GameSnapshot } from '../../api/types';
import { useChat } from '../../hooks/useChat';
import { VoicePanel } from '../../voice/VoicePanel';
import { useVoice } from '../../voice/useVoice';
import { Button } from '../Button';
import { ChatPanel } from './ChatPanel';

type Panel = 'chat' | 'voice';

const VOICE_LABEL = {
  off: 'Voice off', permission: 'Voice…', connecting: 'Voice…', reconnecting: 'Voice reconnecting…', connected: 'Voice on',
} as const;

/**
 * Chat and voice for the whole match. It sits outside the phase panels and both
 * panels stay mounted while collapsed, so messages, drafts and live audio carry
 * over between phases and rounds.
 */
export function CommsDock({ game, code, token }: { game: GameSnapshot; code: string; token: string }) {
  const [open, setOpen] = useState<Panel | null>(null);
  const dock = useRef<HTMLElement>(null);
  const chat = useChat(code, token, game.chatLastId ?? 0);
  const voice = useVoice(game, code, token);
  const toggles = { chat: useRef<HTMLButtonElement>(null), voice: useRef<HTMLButtonElement>(null) };

  // Messages from before this screen opened are history, not news.
  const [read, setRead] = useState(game.chatLastId ?? 0);
  const newest = chat.messages[chat.messages.length - 1]?.id ?? 0;
  useEffect(() => {
    if (open === 'chat') setRead((previous) => Math.max(previous, newest));
  }, [open, newest]);
  useEffect(() => {
    const viewport = window.visualViewport;
    const element = dock.current;
    if (!open || !viewport || !element) return;
    const position = () => {
      element.style.setProperty('--comms-visible-height', `${viewport.height}px`);
      element.style.setProperty('--comms-keyboard-inset', `${Math.max(0, window.innerHeight - viewport.height - viewport.offsetTop)}px`);
    };
    position();
    viewport.addEventListener('resize', position);
    viewport.addEventListener('scroll', position);
    return () => {
      viewport.removeEventListener('resize', position);
      viewport.removeEventListener('scroll', position);
      element.style.removeProperty('--comms-visible-height');
      element.style.removeProperty('--comms-keyboard-inset');
    };
  }, [open]);
  const unread = chat.messages.filter((m) => m.id > read && m.playerId !== game.me.id).length;

  const toggle = (panel: Panel) => setOpen((current) => (current === panel ? null : panel));
  function close() {
    if (open) toggles[open].current?.focus();
    setOpen(null);
  }
  const closeButton = <button type="button" className="toast__close" aria-label={`Close ${open ?? ''}`} onClick={close}>×</button>;

  return (
    <aside ref={dock} className="comms" aria-label="Chat and voice" onKeyDown={(event) => {
      if (event.key === 'Escape' && open) close();
    }}>
      <section id="comms-chat" className="comms__panel comms__panel--chat" hidden={open !== 'chat'} aria-labelledby="chat-heading">
        <header className="comms__header"><h2 id="chat-heading">Room chat</h2>{closeButton}</header>
        <ChatPanel game={game} chat={chat} open={open === 'chat'} />
      </section>
      {voice.offered && (
        <section id="comms-voice" className="comms__panel" hidden={open !== 'voice'} aria-labelledby="voice-heading">
          <header className="comms__header"><h2 id="voice-heading">Voice chat</h2>{closeButton}</header>
          <VoicePanel game={game} code={code} token={token} voice={voice} />
        </section>
      )}
      <div className="comms__bar">
        <button type="button" ref={toggles.chat} className="button button--secondary" aria-expanded={open === 'chat'}
          aria-controls="comms-chat" onClick={() => toggle('chat')}>
          Chat{unread > 0 && <>{' '}<span className="comms__badge">{unread > 99 ? '99+' : unread} new</span></>}
        </button>
        {voice.offered && (
          <button type="button" ref={toggles.voice} className="button button--secondary" aria-expanded={open === 'voice'}
            aria-controls="comms-voice" onClick={() => toggle('voice')}>
            {VOICE_LABEL[voice.status]}{voice.message && voice.status === 'off' && <>{' '}<span className="comms__badge">check</span></>}
          </button>
        )}
        {voice.status === 'connected' && (
          <Button aria-label={voice.muted ? 'Unmute microphone' : 'Mute microphone'} variant={voice.muted ? 'secondary' : 'primary'} onClick={voice.toggleMuted}>
            {voice.muted ? 'Unmute' : 'Mute'}
          </Button>
        )}
      </div>
    </aside>
  );
}
