import { Outlet, useParams } from 'react-router-dom';
import { CommsDock } from '../components/game/CommsDock';
import { normalizeCode } from '../lib/validation';
import { useSession } from '../session/SessionProvider';

/** Keep one communication session across every route for the same authenticated seat. */
export function RoomLayout() {
  const { seat } = useSession();
  const code = normalizeCode(useParams().code ?? '');

  return (
    <div className="room-layout">
      {seat?.roomCode === code && <CommsDock key={seat.playerId} seat={seat} />}
      <div className="room-layout__content"><Outlet /></div>
    </div>
  );
}
