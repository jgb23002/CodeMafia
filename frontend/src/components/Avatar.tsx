import { AVATARS, DEFAULT_AVATAR, isAvatarId } from '../lib/avatars';
import type { AvatarId } from '../lib/avatars';

export function Avatar({ id }: { id?: AvatarId }) {
  const avatar = isAvatarId(id) ? id : DEFAULT_AVATAR;
  return <span className="player-avatar" data-avatar={avatar} data-glyph={AVATARS[avatar].glyph} aria-hidden="true" />;
}
