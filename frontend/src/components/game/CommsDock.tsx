import { useEffect, useMemo, useRef, useState } from 'react';
import { useApi } from '../../api/ApiProvider';
import type { VoiceReportCategory } from '../../api/types';
import { useChat } from '../../hooks/useChat';
import { useMutation } from '../../hooks/useMutation';
import type { Seat } from '../../session/SessionProvider';
import { VoicePanel } from '../../voice/VoicePanel';
import { useVoice } from '../../voice/useVoice';
import { Button } from '../Button';
import { PlayerName } from '../PlayerName';
import { ChatPanel } from './ChatPanel';

type Panel = 'chat' | 'voice';
type ReportTarget = { id: string; name: string; channel: 'TEXT' | 'VOICE' };

function storedBlocks(key: string): Set<string> {
  try {
    const value: unknown = JSON.parse(sessionStorage.getItem(key) ?? '[]');
    if (Array.isArray(value)) return new Set(value.filter((id): id is string => typeof id === 'string'));
  } catch { /* Local blocking still works when storage is unavailable. */ }
  return new Set();
}

function ReportForm({ target, seat, onClose, onSent }: {
  target: ReportTarget; seat: Seat; onClose: () => void; onSent: () => void;
}) {
  const api = useApi();
  const report = useMutation((category: VoiceReportCategory) =>
    api.reportVoice!(seat.roomCode, seat.playerToken, target.id, category, target.channel));
  const [category, setCategory] = useState<VoiceReportCategory>('HARASSMENT');
  const reason = useRef<HTMLSelectElement>(null);
  useEffect(() => { reason.current?.focus(); }, []);
  return (
    <form className="voice-report" onSubmit={async (event) => {
      event.preventDefault();
      if ((await report.run(category)).ok) onSent();
    }}>
      <label htmlFor="room-report-category">Reason for reporting {target.name}</label>
      <select ref={reason} id="room-report-category" value={category}
        onChange={(event) => setCategory(event.target.value as VoiceReportCategory)}>
        <option value="HARASSMENT">Harassment</option><option value="HATE">Hate speech</option>
        <option value="THREATS">Threats</option><option value="OTHER">Other inappropriate behavior</option>
      </select>
      <Button type="submit" loading={report.pending}>Send report</Button>
      <Button variant="ghost" type="button" onClick={onClose}>Cancel report</Button>
      {report.error && <p role="alert" className="form-error">{report.error.message}</p>}
    </form>
  );
}

/** UI, polling, audio and drafts share the lifetime of the seat's room layout. */
export function CommsDock({ seat }: { seat: Seat }) {
  const { roomCode, playerId, playerToken } = seat;
  const api = useApi();
  const [open, setOpen] = useState<Panel | null>(null);
  const [reported, setReported] = useState<ReportTarget | null>(null);
  const [reportSent, setReportSent] = useState<Panel | null>(null);
  const key = 'codemafia.blocks.' + playerId;
  const [blocked, setBlocked] = useState(() => storedBlocks(key));
  const dock = useRef<HTMLElement>(null);
  const chat = useChat(roomCode, playerToken);
  const players = chat.room?.players ?? [];
  const hasPartner = players.some((p) => p.id !== playerId && p.isActive && !p.isBot);
  const voice = useVoice(!chat.ended && Boolean(chat.room?.voiceEnabled && chat.room.canSend && hasPartner), roomCode, playerToken);
  const toggles = { chat: useRef<HTMLButtonElement>(null), voice: useRef<HTMLButtonElement>(null) };

  const messages = useMemo(() => chat.messages.filter((m) => m.playerId === null || !blocked.has(m.playerId)),
    [chat.messages, blocked]);
  const [read, setRead] = useState(0);
  const newest = chat.messages[chat.messages.length - 1]?.id ?? 0;
  const unread = messages.filter((m) => m.id > Math.max(read, chat.initialLastId ?? newest) && m.playerId !== playerId).length;
  useEffect(() => {
    if (open === 'chat') setRead((previous) => Math.max(previous, newest));
  }, [open, newest]);

  useEffect(() => {
    const viewport = window.visualViewport;
    const element = dock.current;
    if (!open || !element) return;
    const measure = () => {
      element.style.setProperty('--comms-visible-height', `${viewport?.height ?? window.innerHeight}px`);
    };
    const resize = () => {
      measure();
      const active = document.activeElement;
      if ((active instanceof HTMLInputElement || active instanceof HTMLSelectElement) && element.contains(active)) {
        window.requestAnimationFrame(() => {
          const field = active.getBoundingClientRect();
          const top = viewport?.offsetTop ?? 0;
          const bottom = top + (viewport?.height ?? window.innerHeight);
          if (document.activeElement === active && (field.top < top || field.bottom > bottom)) {
            active.scrollIntoView?.({ block: 'center' });
          }
        });
      }
    };
    measure();
    viewport?.addEventListener('resize', resize);
    window.addEventListener('resize', resize);
    return () => {
      viewport?.removeEventListener('resize', resize);
      window.removeEventListener('resize', resize);
      element.style.removeProperty('--comms-visible-height');
    };
  }, [open]);

  const participants = new Map<string, string>();
  for (const p of players) {
    if (p.id !== playerId && !p.isBot) participants.set(p.id, p.name);
  }
  for (const m of chat.messages) {
    if (m.playerId && m.playerId !== playerId && !m.isBot && m.playerName) participants.set(m.playerId, m.playerName);
  }

  function toggleBlock(id: string) {
    const next = new Set(blocked);
    if (!next.delete(id)) next.add(id);
    setBlocked(next);
    try { sessionStorage.setItem(key, JSON.stringify([...next])); } catch { /* In-memory setting remains. */ }
  }

  const startReport = (target: ReportTarget) => { setReported(target); setReportSent(null); };
  const renderReport = (panel: Panel) => (
    <>
      {reported?.channel === (panel === 'chat' ? 'TEXT' : 'VOICE') && (
        <ReportForm key={reported.id} target={reported} seat={seat}
          onClose={() => { setReported(null); toggles[panel].current?.focus(); }}
          onSent={() => { setReported(null); setReportSent(panel); toggles[panel].current?.focus(); }} />
      )}
      {reportSent === panel && <p role="status">Report saved for moderator review.</p>}
    </>
  );
  const toggle = (panel: Panel) => setOpen((current) => current === panel ? null : panel);
  function close() {
    if (open) toggles[open].current?.focus();
    setOpen(null);
  }

  return (
    <aside ref={dock} className="comms" aria-label="Room communication" onKeyDown={(event) => {
      if (event.key === 'Escape' && open) close();
    }}>
      <div className="comms__bar">
        <button type="button" ref={toggles.chat} className="button button--secondary" aria-expanded={open === 'chat'}
          aria-controls="comms-chat" onClick={() => toggle('chat')}>
          Text Chat{unread > 0 && <>{' '}<span className="comms__badge">{unread > 99 ? '99+' : unread} new</span></>}
        </button>
        <button type="button" ref={toggles.voice} className="button button--secondary" aria-expanded={open === 'voice'}
          aria-controls="comms-voice" onClick={() => toggle('voice')}>Voice Chat</button>
      </div>
      {voice.status !== 'off' && open !== 'voice' && (
        <div className="comms__connection">
          <span role="status">{voice.status === 'connected' ? 'Voice connected' :
            voice.status === 'reconnecting' ? 'Reconnecting voice…' :
            voice.status === 'permission' ? 'Waiting for microphone…' : 'Connecting voice…'}</span>
          {voice.status === 'connected' && (
            <Button aria-label={voice.muted ? 'Unmute microphone' : 'Mute microphone'} variant="ghost" onClick={voice.toggleMuted}>
              {voice.muted ? 'Mic muted' : 'Mic on'}
            </Button>
          )}
        </div>
      )}
      <section id="comms-chat" className="comms__panel comms__panel--chat" hidden={open !== 'chat'} aria-labelledby="chat-heading">
        <header className="comms__header"><h2 id="chat-heading">Text Chat</h2>
          <button type="button" className="toast__close" aria-label="Close chat" onClick={close}>×</button></header>
        <ChatPanel playerId={playerId} chat={{ ...chat, messages }} open={open === 'chat'}>
          {participants.size > 0 && <details className="comms__moderation">
            <summary>Player controls</summary>
            <ul className="slots" aria-label="Text chat player controls">
              {[...participants].map(([id, name]) => <li className="slot slot--filled" key={id}>
                <PlayerName name={name} />
                <span className="slot__tags">
                  <Button variant="ghost" onClick={() => toggleBlock(id)}>{blocked.has(id) ? 'Unblock' : 'Block'} {name}</Button>
                  {!chat.ended && api.reportVoice && <Button variant="ghost" onClick={() => startReport({ id, name, channel: 'TEXT' })}>
                    Report {name}
                  </Button>}
                </span>
              </li>)}
            </ul>
          </details>}
          {renderReport('chat')}
        </ChatPanel>
      </section>
      <section id="comms-voice" className="comms__panel" hidden={open !== 'voice'} aria-labelledby="voice-heading">
        <header className="comms__header"><h2 id="voice-heading">Voice Chat</h2>
          <button type="button" className="toast__close" aria-label="Close voice" onClick={close}>×</button></header>
        {voice.offered ? <VoicePanel players={players} playerId={playerId} voice={voice} blocked={blocked} onBlock={toggleBlock}
          onReport={api.reportVoice ? (p) => startReport({ id: p.id, name: p.name, channel: 'VOICE' }) : undefined} />
          : <p role="status">{chat.ended ? 'Voice is unavailable for this seat.'
            : !chat.room ? 'Checking voice availability…'
            : !chat.room.canSend ? 'Voice is unavailable after elimination.'
            : !hasPartner ? 'No other human players are available for voice chat.'
            : 'Voice is unavailable in this room. You can still use text chat.'}</p>}
        {renderReport('voice')}
      </section>
    </aside>
  );
}
