import { Link } from 'react-router-dom';

export function NotFoundPage() {
  return (
    <section className="placeholder">
      <h1>Page not found</h1>
      <p>There’s nothing at this address.</p>
      <p>
        <Link to="/">Go to the home page</Link> to create or join a room.
      </p>
    </section>
  );
}
