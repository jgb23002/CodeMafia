import { useEffect, useRef } from 'react';
import { Link, Outlet, useLocation, useMatch } from 'react-router-dom';
import { ToastProvider } from '../components/Toasts';

export function Layout() {
  const roomMatch = useMatch('/room/:code/*');
  const roomCode = roomMatch?.params.code;
  const isLanding = useMatch('/') !== null;
  const { pathname } = useLocation();
  const previousPath = useRef(pathname);
  const main = useRef<HTMLElement>(null);
  useEffect(() => {
    if (previousPath.current !== pathname) {
      previousPath.current = pathname;
      if (!document.activeElement?.closest('.comms')) main.current?.focus();
    }
  }, [pathname]);

  return (
    <div className="app-shell">
      <a href="#main-content" className="skip-link">Skip to content</a>
      <header className="app-header">
        <Link to="/" className="app-logo" aria-label="CodeMafia home">
          Code<span className="app-logo__accent">Mafia</span>
        </Link>
        <Link to="/history" className="app-history">Match history</Link>
        {roomCode && (
          <p className="app-header__room">
            Room <span className="room-code">{roomCode}</span>
          </p>
        )}
      </header>
      <main id="main-content" ref={main} tabIndex={-1}
        className={`app-main${isLanding ? ' app-main--wide' : roomMatch ? ' app-main--room' : ''}`}>
        <ToastProvider><Outlet /></ToastProvider>
      </main>
      <footer className="app-footer">CodeMafia: Escape the System · CSE 4095</footer>
    </div>
  );
}
