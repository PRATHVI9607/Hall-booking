import type { NotificationCategory } from '@mantapa/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import { refreshProfile } from '@/features/auth/listener';
import { invokeFunction } from '@/lib/functions';
import { supabase } from '@/lib/supabase';
import { useAuthStore } from '@/stores/auth';

/** `profiles.notification_prefs`: a category set to false mutes its push; missing = on. */
export type NotificationPrefs = Partial<Record<NotificationCategory, boolean>>;

export type ProfileRow = {
  id: string;
  full_name: string;
  phone: string | null;
  notification_prefs: NotificationPrefs;
  is_manager: boolean;
};

export const profileKey = (userId: string) => ['profile', userId] as const;

export function useProfile() {
  const userId = useAuthStore((s) => s.user?.id);
  return useQuery({
    queryKey: profileKey(userId ?? ''),
    enabled: !!userId,
    queryFn: async (): Promise<ProfileRow> => {
      const { data, error } = await supabase
        .from('profiles')
        .select('id, full_name, phone, notification_prefs, is_manager')
        .eq('id', userId!)
        .single();
      if (error) throw error;
      return data as ProfileRow;
    },
  });
}

/** Owner-scoped profile fields the client may write directly (PRD §9 design rules). */
export function useUpdateProfile() {
  const qc = useQueryClient();
  const userId = useAuthStore((s) => s.user?.id);
  return useMutation({
    mutationFn: async (
      patch: Partial<Pick<ProfileRow, 'full_name' | 'phone' | 'notification_prefs'>>,
    ) => {
      const { error } = await supabase.from('profiles').update(patch).eq('id', userId!);
      if (error) throw error;
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: profileKey(userId ?? '') }),
  });
}

export function useBecomeManager() {
  const userId = useAuthStore((s) => s.user?.id);
  return useMutation({
    mutationFn: async () => {
      const { error } = await supabase.rpc('become_manager');
      if (error) throw error;
      await refreshProfile(userId!);
    },
  });
}

export function deleteAccount() {
  return invokeFunction<{ deleted: true }>('account-delete', {});
}
