import { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import type { AvatarId } from '../lib/avatars';
import { Avatar } from './Avatar';

interface Toast {
  id: number;
  title: string;
  lines: string[];
  avatarId?: AvatarId;
}

type Notify = (toast: Omit<Toast, 'id'>) => void;

export const TOAST_MS = 4500;
const ToastContext = createContext<Notify>(() => undefined);

/** Lives in the layout, so a notification survives the move from the game to its results. */
export function ToastProvider({ children }: { children: ReactNode }) {
  const [toasts, setToasts] = useState<Toast[]>([]);
  const nextId = useRef(0);
  const dismiss = useCallback((id: number) => setToasts((all) => all.filter((t) => t.id !== id)), []);
  const notify = useCallback<Notify>((toast) => {
    const id = ++nextId.current;
    setToasts((all) => [...all, { ...toast, id }]);
  }, []);

  return (
    <ToastContext.Provider value={notify}>
      <div className="toasts" aria-live="polite" data-testid="toasts">
        {toasts.map((toast) => <ToastCard key={toast.id} toast={toast} onDismiss={dismiss} />)}
      </div>
      {children}
    </ToastContext.Provider>
  );
}

function ToastCard({ toast, onDismiss }: { toast: Toast; onDismiss: (id: number) => void }) {
  useEffect(() => {
    const timer = setTimeout(() => onDismiss(toast.id), TOAST_MS);
    return () => clearTimeout(timer);
  }, [toast.id, onDismiss]);
  return (
    <div className="toast" data-testid="toast">
      <div>
        <p className="toast__title player-label">{toast.avatarId && <Avatar id={toast.avatarId} />}{toast.title}</p>
        {toast.lines.map((line) => <p key={line}>{line}</p>)}
      </div>
      <button type="button" className="toast__close" aria-label="Dismiss notification" onClick={() => onDismiss(toast.id)}>
        ×
      </button>
    </div>
  );
}

export function useNotify(): Notify {
  return useContext(ToastContext);
}
