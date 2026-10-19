import { onlineManager } from '@tanstack/react-query';
import { useSyncExternalStore } from 'react';

/** Online state as TanStack Query sees it (NetInfo-driven, see lib/query.ts). */
export function useIsOnline(): boolean {
  return useSyncExternalStore(
    (cb) => onlineManager.subscribe(cb),
    () => onlineManager.isOnline(),
  );
}
