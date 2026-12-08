import { useEffect, useRef, useState } from 'react';
import type { FormEvent, ReactNode } from 'react';
import type { ChatState } from '../../hooks/useChat';
import { Avatar } from '../Avatar';
import { Button } from '../Button';

export const MAX_MESSAGE_LENGTH = 300;

function clock(iso: string): string {
  return new Date(iso).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
}

/** Messages render as plain text only. Open state lives in the dock. */
export function ChatPanel({ playerId, chat, open, children }: {
  playerId: string; chat: ChatState; open: boolean; children: ReactNode;
}) {
  const [text, setText] = useState('');
  const log = useRef<HTMLDivElement>(null);
  const input = useRef<HTMLInputElement>(null);
  const followNewest = useRef(true);
  const { messages } = chat;
  const canSend = chat.room?.canSend === true;

  useEffect(() => {
    if (!open) return;
    followNewest.current = true;
    input.current?.focus();
  }, [open, canSend]);

  useEffect(() => {
    // Keep the reader's place when they scrolled up to older messages.
    if (open && followNewest.current && log.current) log.current.scrollTop = log.current.scrollHeight;
  }, [open, messages]);

  async function submit(event: FormEvent) {
    event.preventDefault();
    const value = text.trim();
    if (!value || chat.sending || !canSend) return;
    followNewest.current = true;
    // Clear only what was sent: the player may already be typing the next message.
    if (await chat.send(value)) setText((current) => (current.trim() === value ? '' : current));
  }

  return (
    <>
      <div
        ref={log}
        className="chat__log"
        role="log"
        aria-label="Chat messages"
        tabIndex={0}
        onScroll={(event) => {
          const el = event.currentTarget;
          followNewest.current = el.scrollHeight - el.scrollTop - el.clientHeight < 48;
        }}
      >
        {messages.length === 0 && <p className="field__hint">No messages yet. Only players in this room can see this chat.</p>}
        {messages.map((m) => {
          const own = m.playerId === playerId;
          return (
            <article key={m.id} className={`chat__message${own ? ' chat__message--own' : ''}`}
              data-testid={m.playerId === null ? 'chat-system-message' : 'chat-message'}>
              <p className="chat__meta">
                {m.playerId && <Avatar id={m.avatarId} />}
                <strong>{m.playerName ?? 'System'}{own ? ' (you)' : ''}</strong>
                {m.isBot && <span className="tag">Bot</span>}
                <time dateTime={m.sentAt}>{clock(m.sentAt)}</time>
              </p>
              <p className="chat__text">{m.text}</p>
            </article>
          );
        })}
      </div>
      <div className="chat__tools">{children}</div>
      <div className="chat__composer">
        {chat.ended && <p className="field__hint" role="status">Chat is unavailable for this seat.</p>}
        {chat.offline && !chat.ended && <p className="field__hint" role="status">Chat is reconnecting…</p>}
        {!chat.ended && !chat.offline && <p className="field__hint" role="status">{chat.room ? 'Chat connected' : 'Connecting to chat…'}</p>}
        {canSend && !chat.ended ? (
          <form className="chat__form" onSubmit={(event) => void submit(event)}>
            <label htmlFor="chat-input" className="visually-hidden">Message the room</label>
            <input
              id="chat-input"
              ref={input}
              className="field__input"
              value={text}
              onChange={(event) => setText(event.target.value)}
              maxLength={MAX_MESSAGE_LENGTH}
              autoComplete="off"
              placeholder="Message the room"
              enterKeyHint="send"
            />
            <Button type="submit" loading={chat.sending} loadingText="Sending…" disabled={!text.trim()}>Send</Button>
          </form>
        ) : !chat.ended && chat.room && <p className="field__hint">You’ve been voted out. You can still read the chat.</p>}
        {text.length > MAX_MESSAGE_LENGTH - 50 && <p className="field__hint">{MAX_MESSAGE_LENGTH - text.length} characters left</p>}
        {chat.sendError && <p role="alert" className="form-error">{chat.sendError.message}</p>}
      </div>
    </>
  );
}
