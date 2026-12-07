import { useCallback, useEffect, useRef, useState } from 'react';
import { useApi } from '../api/ApiProvider';
import { toApiError } from '../api/errors';
import type { ApiError } from '../api/errors';
import type { ChatMessage } from '../api/types';

const RETRY_MS = 2000;
const MAX_RETRY_MS = 8000;

export interface ChatState {
  messages: ChatMessage[];
  /** The latest fetch failed; it is being retried. */
  offline: boolean;
  ended: boolean;
  sending: boolean;
  sendError: ApiError | null;
  /** Resolves true once the server stored the message. */
  send: (text: string) => Promise<boolean>;
}

/**
 * Room chat. `lastId` comes from the game snapshot every client already polls, so
 * an idle chat costs no extra requests and new messages arrive with the next poll.
 * Mount one per room and seat.
 */
export function useChat(code: string, token: string, lastId: number): ChatState {
  const api = useApi();
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [offline, setOffline] = useState(false);
  const [ended, setEnded] = useState(false);
  const [sending, setSending] = useState(false);
  const [sendError, setSendError] = useState<ApiError | null>(null);
  const target = useRef(lastId);
  // Only fetches move the cursor. A sent message can be newer than others not fetched yet.
  const cursor = useRef(0);
  const loading = useRef(false);
  const stopped = useRef(false);
  const failures = useRef(0);
  const submitting = useRef(false);
  const alive = useRef(false);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const draft = useRef<{ text: string; clientId: string } | null>(null);

  const merge = useCallback((incoming: ChatMessage[]) => {
    setMessages((current) => {
      const known = new Set(current.map((m) => m.id));
      const added = incoming.filter((m) => !known.has(m.id));
      return added.length ? [...current, ...added].sort((a, b) => a.id - b.id) : current;
    });
  }, []);

  const pull = useCallback(async () => {
    if (loading.current || stopped.current) return;
    loading.current = true;
    clearTimeout(timer.current);
    timer.current = undefined;
    try {
      while (alive.current && cursor.current < target.current) {
        const page = await api.getChat(code, token, cursor.current);
        if (!alive.current || stopped.current) return;
        const newest = page[page.length - 1];
        if (!newest) break;
        cursor.current = newest.id;
        merge(page);
      }
      failures.current = 0;
      setOffline(false);
    } catch (err) {
      if (!alive.current) return;
      if (toApiError(err).isTerminal) {
        stopped.current = true;
        setEnded(true);
      } else {
        setOffline(true);
        const delay = Math.min(RETRY_MS * 2 ** failures.current, MAX_RETRY_MS);
        failures.current = Math.min(2, failures.current + 1);
        timer.current = setTimeout(() => void pull(), delay);
      }
    } finally {
      loading.current = false;
    }
  }, [api, code, token, merge]);

  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
      clearTimeout(timer.current);
      timer.current = undefined;
    };
  }, []);

  useEffect(() => {
    target.current = Math.max(target.current, lastId);
    if (cursor.current < target.current && timer.current === undefined) void pull();
  }, [lastId, pull]);

  useEffect(() => {
    const reconnect = () => {
      if (cursor.current < target.current) void pull();
    };
    window.addEventListener('online', reconnect);
    return () => window.removeEventListener('online', reconnect);
  }, [pull]);

  const send = useCallback(async (text: string) => {
    if (submitting.current || stopped.current) return false;
    submitting.current = true;
    // Retrying the same text after a lost response reuses its ID, so it posts once.
    if (draft.current?.text !== text) draft.current = { text, clientId: crypto.randomUUID() };
    setSending(true);
    setSendError(null);
    try {
      const sent = await api.sendChat(code, token, draft.current.clientId, text);
      draft.current = null;
      if (alive.current) merge([sent]);
      return true;
    } catch (err) {
      if (alive.current) {
        const error = toApiError(err);
        setSendError(error);
        if (error.isTerminal) { stopped.current = true; setEnded(true); }
      }
      return false;
    } finally {
      submitting.current = false;
      if (alive.current) setSending(false);
    }
  }, [api, code, token, merge]);

  return { messages, offline, ended, sending, sendError, send };
}
