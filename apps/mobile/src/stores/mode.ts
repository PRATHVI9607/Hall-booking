import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';

import { kvStorage } from '@/lib/storage';

export type AppMode = 'customer' | 'manager';

type ModeState = {
  mode: AppMode;
  setMode: (mode: AppMode) => void;
};

/** Customer or manager tabs (PRD §4.1). Persists across launches. */
export const useModeStore = create<ModeState>()(
  persist(
    (set) => ({
      mode: 'customer',
      setMode: (mode) => set({ mode }),
    }),
    { name: 'mode', storage: createJSONStorage(() => kvStorage) },
  ),
);
