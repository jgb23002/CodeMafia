import { lazy, Suspense } from 'react';
import { Navigate, Route, Routes } from 'react-router-dom';
import { LoadingState } from './components/Spinner';
import { Layout } from './layout/Layout';
import { RoomLayout } from './layout/RoomLayout';
import { ChallengePage } from './pages/ChallengePage';
import { GamePage } from './pages/GamePage';
import { HomePage } from './pages/HomePage';
import { LobbyPage } from './pages/LobbyPage';
import { MatchHistoryPage } from './pages/MatchHistoryPage';
import { NotFoundPage } from './pages/NotFoundPage';
import { ResultPage } from './pages/ResultPage';
import { RolePage } from './pages/RolePage';

const TutorialPage = lazy(() => import('./pages/TutorialPage'));

/** Route table only; providers and the router are set up in main.tsx (and by tests). */
export function App() {
  return (
    <Routes>
      <Route element={<Layout />}>
        <Route index element={<HomePage />} />
        <Route path="how-to-play" element={<Suspense fallback={<LoadingState label="Opening the tutorial…" />}><TutorialPage /></Suspense>} />
        <Route path="history" element={<MatchHistoryPage />} />
        <Route path="room/:code" element={<RoomLayout />}>
          <Route index element={<LobbyPage />} />
          <Route path="role" element={<RolePage />} />
          <Route path="challenge" element={<ChallengePage />} />
          <Route path="play" element={<GamePage />} />
          <Route path="vote" element={<Navigate to="../play" relative="path" replace />} />
          <Route path="result" element={<ResultPage />} />
        </Route>
        <Route path="*" element={<NotFoundPage />} />
      </Route>
    </Routes>
  );
}
