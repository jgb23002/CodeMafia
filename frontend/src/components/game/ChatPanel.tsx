import { useEffect, useRef, useState } from 'react';
import type { FormEvent } from 'react';
import type { GameSnapshot } from '../../api/types';
import type { ChatState } from '../../hooks/useChat';
import { Avatar } from '../Avatar';
import { Button } from '../Button';

export const MAX_MESSAGE_LENGTH = 300;

function clock(iso: string): string {
  return new Date(iso).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
}

/** Messages render as plain text only. Open state lives in the dock. */
export function ChatPanel({ game, chat, open }: { game: GameSnapshot; chat: ChatState; open: boolean }) {
  const [text, setText] = useState('');
  const log = useRef<HTMLDivElement>(null);
  const input = useRef<HTMLInputElement>(null);
  const followNewest = useRef(true);
  const { messages } = chat;
  const canSend = game.me.isActive && game.phase !== 'WAITING' && game.phase !== 'GAME_OVER';

  useEffect(() => {
    if (!open) return;
    followNewest.current = true;
    input.current?.focus();
  }, [open]);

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
          const own = m.playerId === game.me.id;
          return (
            <article key={m.id} className={`chat__message${own ? ' chat__message--own' : ''}`} data-testid="chat-message">
              <p className="chat__meta">
                <Avatar id={game.players.find((p) => p.id === m.playerId)?.avatarId} />
                <strong>{m.playerName}{own ? ' (you)' : ''}</strong> <time dateTime={m.sentAt}>{clock(m.sentAt)}</time>
              </p>
              <p className="chat__text">{m.text}</p>
            </article>
          );
        })}
      </div>
      {chat.ended && <p className="field__hint" role="status">Chat is unavailable for this seat.</p>}
      {chat.offline && !chat.ended && <p className="field__hint" role="status">Chat is reconnecting…</p>}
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
      ) : !chat.ended && <p className="field__hint">{game.me.isActive ? 'Chat is read-only in this phase.' : 'You’ve been voted out. You can read the chat, but not post.'}</p>}
      {text.length > MAX_MESSAGE_LENGTH - 50 && <p className="field__hint">{MAX_MESSAGE_LENGTH - text.length} characters left</p>}
      {chat.sendError && <p role="alert" className="form-error">{chat.sendError.message}</p>}
    </>
  );
}
