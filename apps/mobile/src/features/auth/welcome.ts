import { storage } from '@/lib/storage';

const KEY = 'welcome-seen';

export function welcomeSeen(): boolean {
  return storage.getBoolean(KEY) === true;
}

export function markWelcomeSeen() {
  storage.set(KEY, true);
}
