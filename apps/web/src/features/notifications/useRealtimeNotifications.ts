// FR-39: live notifications with Supabase Realtime. RLS ensures a user only
// receives rows where they are the recipient.
import { useQueryClient } from '@tanstack/react-query';
import { useEffect } from 'react';
import { useToast } from '../../components/Toaster';
import { supabase } from '../../lib/supabaseClient';
import type { AppNotification } from '../../lib/types';
import { notificationHref } from './links';

interface NotificationRow {
  id: string;
  type: AppNotification['type'];
  title: string;
  body: string;
  booking_id: string | null;
  resource_id: string | null;
}

export function useRealtimeNotifications(userId: string | undefined, accessToken: string | undefined) {
  const queryClient = useQueryClient();
  const toast = useToast();

  useEffect(() => {
    if (!userId || !accessToken) return;
    void supabase.realtime.setAuth(accessToken);
    const channel = supabase
      .channel(`notifications:${userId}`)
      .on(
        'postgres_changes',
        { event: 'INSERT', schema: 'public', table: 'notifications', filter: `recipient_id=eq.${userId}` },
        (payload) => {
          const row = payload.new as NotificationRow;
          void queryClient.invalidateQueries({ queryKey: ['notifications'] });
          void queryClient.invalidateQueries({ queryKey: ['bookings'] });
          void queryClient.invalidateQueries({ queryKey: ['booking'] });
          toast({
            title: row.title,
            body: row.body,
            tone: row.type === 'booking_rejected' || row.type === 'booking_cancelled' || row.type === 'booking_no_show' ? 'error' : 'info',
            href: notificationHref({ type: row.type, bookingId: row.booking_id, resourceId: row.resource_id }),
          });
        },
      )
      .subscribe();
    return () => {
      void supabase.removeChannel(channel);
    };
  }, [userId, accessToken, queryClient, toast]);
}
