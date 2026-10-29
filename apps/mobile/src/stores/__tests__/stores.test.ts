import { getDateLocale } from '@mantapa/shared';

import i18n from '@/i18n';
import { storage } from '@/lib/storage';

import { deviceLanguage, useLanguageStore } from '../language';
import { useBookingDraft } from '../booking-draft';
import { useModeStore } from '../mode';
import { useThemeStore } from '../theme';

const slotA = {
  slotRuleId: 'rule-1',
  startsAt: '2026-11-14T12:30:00Z',
  endsAt: '2026-11-14T17:30:00Z',
};
const slotB = { ...slotA, slotRuleId: 'rule-2' };

describe('theme store', () => {
  it('defaults to system and persists the choice', () => {
    expect(useThemeStore.getState().preference).toBe('system');
    useThemeStore.getState().setPreference('dark');
    expect(useThemeStore.getState().preference).toBe('dark');
    expect(JSON.parse(storage.getString('theme')!).state.preference).toBe('dark');
  });
});

describe('mode store', () => {
  it('persists the mode', () => {
    useModeStore.getState().setMode('manager');
    expect(JSON.parse(storage.getString('mode')!).state.mode).toBe('manager');
  });
});

describe('booking draft idempotency key', () => {
  beforeEach(() => useBookingDraft.getState().reset());
  const draft = () => useBookingDraft.getState();

  it('is created when the slot screen opens', () => {
    draft().startDraft('hall-1');
    expect(draft().idempotencyKey).toMatch(/^[0-9a-f-]{36}$/);
  });

  it('is kept on the first slot pick, re-entry and retries of the same slot', () => {
    draft().startDraft('hall-1');
    const key = draft().idempotencyKey;
    draft().selectSlot(slotA);
    draft().startDraft('hall-1');
    draft().selectSlot({ ...slotA });
    expect(draft().idempotencyKey).toBe(key);
    expect(draft().slot).toEqual(slotA);
  });

  it('changes when a different slot is picked', () => {
    draft().startDraft('hall-1');
    draft().selectSlot(slotA);
    const key = draft().idempotencyKey;
    draft().selectSlot(slotB);
    expect(draft().idempotencyKey).not.toBe(key);
  });

  it('starts fresh for a different hall', () => {
    draft().startDraft('hall-1');
    draft().selectSlot(slotA);
    const key = draft().idempotencyKey;
    draft().startDraft('hall-2');
    expect(draft()).toMatchObject({ hallId: 'hall-2', slot: null });
    expect(draft().idempotencyKey).not.toBe(key);
  });

  it('clears on reset', () => {
    draft().startDraft('hall-1');
    draft().reset();
    expect(draft().idempotencyKey).toBeNull();
  });
});

describe('language store', () => {
  it('defaults to a supported device language, else English', () => {
    expect(deviceLanguage('kn')).toBe('kn');
    expect(deviceLanguage('hi')).toBe('hi');
    expect(deviceLanguage('fr')).toBe('en');
    expect(deviceLanguage(null)).toBe('en');
  });

  it('persists the choice and switches i18next and the date locale at once', () => {
    useLanguageStore.getState().setLanguage('kn');
    expect(JSON.parse(storage.getString('language')!).state.language).toBe('kn');
    expect(i18n.language).toBe('kn');
    expect(i18n.t('tabs.profile')).not.toBe('Profile');
    expect(getDateLocale()?.code).toBe('kn');
    useLanguageStore.getState().setLanguage('en');
    expect(i18n.t('tabs.profile')).toBe('Profile');
    expect(getDateLocale()).toBeUndefined();
  });
});
