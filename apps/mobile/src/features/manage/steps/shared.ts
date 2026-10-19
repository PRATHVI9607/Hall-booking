import { useQueryClient } from '@tanstack/react-query';

import { manageKeys } from '../hooks';
import type { StepMode } from '../step-form';
import type { ManagedHall } from '../types';

export type StepProps = {
  hall: ManagedHall;
  mode: StepMode;
  /** Called after a successful button save. */
  onDone: (hallId: string) => void;
};

/** Drafts autosave; live halls save only on the button (each change is audited). */
export const autosaves = (hall: ManagedHall | null) => !hall || hall.status === 'draft';

/** Refreshes the hall everywhere after a save (wizard, Halls tab, public hall page). */
export function useHallSaved() {
  const qc = useQueryClient();
  return (hallId: string) =>
    Promise.all([
      qc.invalidateQueries({ queryKey: manageKeys.hall(hallId) }),
      qc.invalidateQueries({ queryKey: manageKeys.halls }),
      qc.invalidateQueries({ queryKey: ['hall', hallId] }),
    ]);
}
