import { act, renderHook } from '@testing-library/react';
import type { ReactNode } from 'react';
import { afterEach, expect, it, vi } from 'vitest';
import { ApiProvider } from '../api/ApiProvider';
import { ApiError } from '../api/errors';
import type { ChatMessage, GameApi } from '../api/types';
import { deferred, fakeApi } from '../test/renderApp';
import { useChat } from './useChat';

const entry: ChatMessage = { id: 2, playerId: 'p1', playerName: 'Harper', text: 'Ready', sentAt: '2026-12-03T00:00:00Z' };

function renderChat(api: GameApi, lastId = 0) {
  const wrapper = ({ children }: { children: ReactNode }) => <ApiProvider api={api}>{children}</ApiProvider>;
  return renderHook(({ newest }) => useChat('ABC234', 'seat', newest), { wrapper, initialProps: { newest: lastId } });
}

afterEach(() => vi.useRealTimers());

it('backs off when the server is unreachable and retries promptly when online', async () => {
  vi.useFakeTimers();
  const getChat = vi.fn<GameApi['getChat']>()
    .mockRejectedValueOnce(new TypeError('Offline'))
    .mockRejectedValueOnce(new TypeError('Offline'))
    .mockResolvedValue([entry]);
  const { result, rerender } = renderChat(fakeApi({ getChat }), 1);
  await act(async () => {});
  expect(result.current.offline).toBe(true);
  rerender({ newest: 2 });
  await act(() => vi.advanceTimersByTimeAsync(1999));
  expect(getChat).toHaveBeenCalledTimes(1);
  await act(() => vi.advanceTimersByTimeAsync(1));
  expect(getChat).toHaveBeenCalledTimes(2);
  await act(() => vi.advanceTimersByTimeAsync(3999));
  expect(getChat).toHaveBeenCalledTimes(2);
  await act(async () => { window.dispatchEvent(new Event('online')); });
  expect(getChat).toHaveBeenCalledTimes(3);
  expect(result.current.messages).toEqual([entry]);
  expect(result.current.offline).toBe(false);
});

it('ends after a terminal authorization error and stops retrying', async () => {
  vi.useFakeTimers();
  const getChat = vi.fn<GameApi['getChat']>().mockRejectedValue(new ApiError('NOT_ROOM_MEMBER', 403));
  const sendChat = vi.fn<GameApi['sendChat']>();
  const { result, rerender } = renderChat(fakeApi({ getChat, sendChat }), 1);
  await act(async () => {});
  expect(result.current.ended).toBe(true);
  rerender({ newest: 2 });
  await act(async () => {
    window.dispatchEvent(new Event('online'));
    expect(await result.current.send('Ready')).toBe(false);
    await vi.advanceTimersByTimeAsync(20_000);
  });
  expect(getChat).toHaveBeenCalledTimes(1);
  expect(sendChat).not.toHaveBeenCalled();
});

it('allows only one in-flight send and retries an uncertain write with the same ID', async () => {
  const pending = deferred<ChatMessage>();
  const sendChat = vi.fn<GameApi['sendChat']>().mockReturnValueOnce(pending.promise).mockResolvedValue(entry);
  const { result } = renderChat(fakeApi({ sendChat }));
  let first: Promise<boolean>;
  await act(async () => {
    first = result.current.send('Ready');
    expect(await result.current.send('Ready')).toBe(false);
  });
  expect(sendChat).toHaveBeenCalledTimes(1);
  await act(async () => {
    pending.reject(new TypeError('Response lost'));
    expect(await first).toBe(false);
    expect(await result.current.send('Ready')).toBe(true);
  });
  expect(sendChat).toHaveBeenCalledTimes(2);
  expect(sendChat.mock.calls[0]).toEqual(sendChat.mock.calls[1]);
  expect(result.current.messages).toEqual([entry]);
});
