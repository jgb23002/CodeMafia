export const AVATARS = {
  orbit: { label: 'Orbit', glyph: '◉' },
  circuit: { label: 'Circuit', glyph: '▦' },
  pulse: { label: 'Pulse', glyph: '✦' },
  signal: { label: 'Signal', glyph: '◈' },
  beacon: { label: 'Beacon', glyph: '▲' },
  wave: { label: 'Wave', glyph: '≈' },
} as const;

export type AvatarId = keyof typeof AVATARS;
export const DEFAULT_AVATAR: AvatarId = 'orbit';

export function isAvatarId(value: unknown): value is AvatarId {
  return typeof value === 'string' && Object.prototype.hasOwnProperty.call(AVATARS, value);
}
