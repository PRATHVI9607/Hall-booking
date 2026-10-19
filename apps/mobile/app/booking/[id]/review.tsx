import { router, useLocalSearchParams } from 'expo-router';
import { useTranslation } from 'react-i18next';

import { Screen } from '@/components/ui/screen';
import { Skeleton } from '@/components/ui/skeleton';
import { Text } from '@/components/ui/text';
import { toast } from '@/components/ui/toast';
import { TopBar } from '@/components/ui/top-bar';
import { useBooking, useSaveReview } from '@/features/bookings/hooks';
import { ReviewForm } from '@/features/bookings/review-form';
import { errorMessage } from '@/lib/errors';

/** "Rate your event" / edit within 7 days (PRD §7). */
export default function RateEvent() {
  const { t } = useTranslation();
  const { id } = useLocalSearchParams<{ id: string }>();
  const booking = useBooking(id);
  const review = booking.data?.review ?? null;
  const save = useSaveReview(id, review?.id ?? null);

  return (
    <Screen scroll edges={['top', 'bottom']} className="gap-4 pb-section">
      <TopBar title={t(review ? 'review.editTitle' : 'review.title')} />
      {booking.isPending ? (
        <Skeleton className="h-40 w-full" />
      ) : (
        <>
          <Text tone="muted">{booking.data?.hall?.name}</Text>
          <ReviewForm
            initial={review ?? undefined}
            busy={save.isPending}
            error={save.error ? errorMessage(save.error) : null}
            onSubmit={(v) =>
              save.mutate(v, {
                onSuccess: () => {
                  toast(t(review ? 'review.updated' : 'review.thanks'));
                  router.back();
                },
              })
            }
          />
        </>
      )}
    </Screen>
  );
}
