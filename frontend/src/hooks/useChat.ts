import { useCallback, useEffect, useRef, useState } from 'react';
import { useApi } from '../api/ApiProvider';
import { toApiError } from '../api/errors';
import type { ApiError } from '../api/errors';
import type { ChatHistory, ChatMessage } from '../api/types';

const POLL_MS = 1000;
const PAGE_SIZE = 200;
const VISIBLE_HISTORY = 500;

export interface ChatState {
  messages: ChatMessage[];
  room: Omit<ChatHistory, 'messages'> | null;
  initialLastId: number | null;
  offline: boolean;
  ended: boolean;
  sending: boolean;
  sendError: ApiError | null;
  send: (text: string) => Promise<boolean>;
}

/** One cursor per seat, independent of the game clock and the current screen. */
export function useChat(code: string, token: string): ChatState {
  const api = useApi();
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [room, setRoom] = useState<ChatState['room']>(null);
  const [initialLastId, setInitialLastId] = useState<number | null>(null);
  const [offline, setOffline] = useState(false);
  const [ended, setEnded] = useState(false);
  const [sending, setSending] = useState(false);
  const [sendError, setSendError] = useState<ApiError | null>(null);
  const stopped = useRef(false);
  const submitting = useRef(false);
  const alive = useRef(false);
  const refresh = useRef<() => void>(() => undefined);
  const draft = useRef<{ text: string; clientId: string } | null>(null);

  const merge = useCallback((incoming: ChatMessage[]) => {
    if (!incoming.length) return;
    setMessages((current) => {
      const known = new Set(current.map((m) => m.id));
      const added = incoming.filter((m) => !known.has(m.id));
      return added.length ? [...current, ...added].sort((a, b) => a.id - b.id).slice(-VISIBLE_HISTORY) : current;
    });
  }, []);

  useEffect(() => {
    alive.current = true;
    let cancelled = false;
    let cursor = 0;
    let failures = 0;
    let inFlight = false;
    let timer: ReturnType<typeof setTimeout> | undefined;

    async function pull() {
      if (cancelled || stopped.current || inFlight) return;
      inFlight = true;
      clearTimeout(timer);
      try {
        let after: number;
        let batch: ChatMessage[];
        do {
          after = cursor;
          const { messages: page, ...permissions } = await api.getChat(code, token, after);
          if (cancelled || stopped.current) return;
          batch = page;
          cursor = page[page.length - 1]?.id ?? cursor;
          const newest = cursor;
          setInitialLastId((previous) => previous ?? newest);
          setRoom(permissions);
          merge(batch);
        } while (after > 0 && batch.length === PAGE_SIZE && cursor > after);
        setOffline(false);
        failures = 0;
      } catch (err) {
        if (cancelled) return;
        if (toApiError(err).isTerminal) {
          stopped.current = true;
          setEnded(true);
        } else {
          setOffline(true);
          failures = Math.min(3, failures + 1);
        }
      } finally {
        inFlight = false;
      }
      if (!stopped.current && !cancelled) timer = setTimeout(() => void pull(), POLL_MS * 2 ** failures);
    }

    const resume = () => { void pull(); };
    refresh.current = resume;
    window.addEventListener('online', resume);
    void pull();
    return () => {
      alive.current = false;
      cancelled = true;
      clearTimeout(timer);
      window.removeEventListener('online', resume);
    };
  }, [api, code, token, merge]);

  const send = useCallback(async (text: string) => {
    if (submitting.current || stopped.current) return false;
    submitting.current = true;
    if (draft.current?.text !== text) draft.current = { text, clientId: crypto.randomUUID() };
    setSending(true);
    setSendError(null);
    try {
      const sent = await api.sendChat(code, token, draft.current.clientId, text);
      draft.current = null;
      if (alive.current) {
        merge([sent]);
        refresh.current();
      }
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

  return { messages, room, initialLastId, offline, ended, sending, sendError, send };
}
