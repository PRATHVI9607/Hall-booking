import { MIN_PHOTOS } from './photos';
import type { ManagedHall } from './types';

/** Wizard steps, in order (PRD §4.3). Also the edit sections. */
export const STEPS = [
  'basics',
  'location',
  'capacity',
  'facilities',
  'pricing',
  'upi',
  'photos',
] as const;
export type StepKey = (typeof STEPS)[number];

export function isStep(value: unknown): value is StepKey {
  return (STEPS as readonly unknown[]).includes(value);
}

export type CheckItem = {
  key: 'phone' | 'address' | 'city' | 'photos' | 'slots' | 'policy' | 'upi' | 'eventTypes';
  ok: boolean;
  step: StepKey;
};

/**
 * What submit_hall_for_review checks, in words the manager can act on. The RPC only says
 * HALL_INCOMPLETE; this list explains which step to fix. Display only: the RPC decides.
 */
export function submitChecklist(h: ManagedHall, upiReady: boolean): CheckItem[] {
  const filled = (v: string | null) => !!v && v.trim() !== '';
  return [
    { key: 'phone', ok: filled(h.contact_phone), step: 'basics' },
    { key: 'address', ok: filled(h.address), step: 'location' },
    { key: 'city', ok: filled(h.city), step: 'location' },
    { key: 'slots', ok: h.slot_rules.length > 0, step: 'pricing' },
    {
      key: 'policy',
      ok: Array.isArray(h.cancellation_tiers) && h.cancellation_tiers.length > 0,
      step: 'pricing',
    },
    { key: 'upi', ok: upiReady, step: 'upi' },
    { key: 'photos', ok: h.hall_photos.length >= MIN_PHOTOS, step: 'photos' },
    { key: 'eventTypes', ok: h.allowed_event_types.length > 0, step: 'photos' },
  ];
}
