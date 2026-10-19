import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import * as Notifications from 'expo-notifications';
import { router } from 'expo-router';
import { useEffect } from 'react';

import { supabase } from '@/lib/supabase';
import { useAuthStore } from '@/stores/auth';

import { refreshPushToken } from './push';

export type InboxItem = {
  id: string;
  type: string;
  title: string;
  body: string;
  data: { booking_id?: string; hall_id?: string } | null;
  read_at: string | null;
  created_at: string;
};

export const notificationsKey = ['notifications'] as const;

export function useInbox() {
  const userId = useAuthStore((s) => s.user?.id);
  return useQuery({
    queryKey: notificationsKey,
    enabled: !!userId,
    queryFn: async (): Promise<InboxItem[]> => {
      const { data, error } = await supabase
        .from('notifications')
        .select('id, type, title, body, data, read_at, created_at')
        .order('created_at', { ascending: false })
        .limit(100);
      if (error) throw error;
      return data as InboxItem[];
    },
  });
}

export function useUnreadCount(): number {
  const { data } = useInbox();
  return data?.filter((n) => !n.read_at).length ?? 0;
}

/** Marks given ids (or everything, with no ids) read; updates the cache first. */
export function useMarkRead() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (ids?: string[]) => {
      const { error } = await supabase.rpc('mark_notifications_read', ids ? { p_ids: ids } : {});
      if (error) throw error;
    },
    onMutate: (ids) => {
      const now = new Date().toISOString();
      qc.setQueryData<InboxItem[]>(notificationsKey, (list) =>
        list?.map((n) => (!n.read_at && (!ids || ids.includes(n.id)) ? { ...n, read_at: now } : n)),
      );
    },
    onSettled: () => qc.invalidateQueries({ queryKey: notificationsKey }),
  });
}

export function openNotificationTarget(data: InboxItem['data']) {
  if (data?.booking_id) router.push({ pathname: '/booking/[id]', params: { id: data.booking_id } });
}

/**
 * Mounted once in the customer tabs: live inbox updates (Realtime on own rows), refreshed push
 * token, and taps on push notifications open the booking.
 */
export function useNotificationsSync() {
  const qc = useQueryClient();
  const userId = useAuthStore((s) => s.user?.id);
  useEffect(() => {
    if (!userId) return;
    void refreshPushToken();
    // Unique topic: supabase-js reuses a channel with the same topic until removeChannel settles,
    // and `.on()` on an already subscribed channel throws (crashed the tabs on quick re-login).
    const channel = supabase
      .channel(`inbox:${userId}:${Date.now()}`)
      .on(
        'postgres_changes',
        {
          event: 'INSERT',
          schema: 'public',
          table: 'notifications',
          filter: `user_id=eq.${userId}`,
        },
        () => void qc.invalidateQueries({ queryKey: notificationsKey }),
      )
      .subscribe();
    const tap = Notifications.addNotificationResponseReceivedListener((res) =>
      openNotificationTarget(res.notification.request.content.data as InboxItem['data']),
    );
    return () => {
      void supabase.removeChannel(channel);
      tap.remove();
    };
  }, [userId, qc]);
}
