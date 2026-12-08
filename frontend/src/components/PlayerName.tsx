/** Keep the full name available to assistive technology and on pointer hover. */
export function PlayerName({ name }: { name: string }) {
  return <span className="slot__name" title={name}>{name}</span>;
}
