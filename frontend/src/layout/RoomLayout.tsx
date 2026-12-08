import { Outlet, useParams } from 'react-router-dom';
import { CommsDock } from '../components/game/CommsDock';
import { normalizeCode } from '../lib/validation';
import { useSession } from '../session/SessionProvider';

/** Keep one communication session across every route for the same authenticated seat. */
export function RoomLayout() {
  const { seat } = useSession();
  const code = normalizeCode(useParams().code ?? '');
  const roomSeat = seat?.roomCode === code ? seat : null;

  return (
    <div className={`room-layout${roomSeat ? ' room-layout--comms' : ''}`}>
      {roomSeat && <CommsDock key={roomSeat.playerId} seat={roomSeat} />}
      <div className="room-layout__content"><Outlet /></div>
    </div>
  );
}
