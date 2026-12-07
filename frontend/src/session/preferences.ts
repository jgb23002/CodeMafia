import { DEFAULT_AVATAR, isAvatarId } from '../lib/avatars';
import type { AvatarId } from '../lib/avatars';
import { validateName } from '../lib/validation';

const KEY = 'codemafia.preferences';

export interface Preferences {
  name: string;
  avatarId: AvatarId;
  tutorial: 'new' | 'skipped' | 'completed';
}

export function readPreferences(): Preferences {
  try {
    const saved = JSON.parse(localStorage.getItem(KEY) ?? 'null');
    return {
      name: typeof saved?.name === 'string' && !validateName(saved.name) ? saved.name : '',
      avatarId: isAvatarId(saved?.avatarId) ? saved.avatarId : DEFAULT_AVATAR,
      tutorial: saved?.tutorial === 'skipped' || saved?.tutorial === 'completed' ? saved.tutorial : 'new',
    };
  } catch {
    return { name: '', avatarId: DEFAULT_AVATAR, tutorial: 'new' };
  }
}

export function savePreferences(change: Partial<Preferences>): void {
  try {
    localStorage.setItem(KEY, JSON.stringify({ ...readPreferences(), ...change }));
  } catch {
    // The current tab still works when browser storage is restricted.
  }
}
