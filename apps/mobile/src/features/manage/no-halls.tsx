import { router } from 'expo-router';
import Building from 'lucide-react-native/icons/building';
import { useTranslation } from 'react-i18next';

import { EmptyState } from '@/components/ui/empty-state';
import { errorMessage } from '@/lib/errors';
import { useColors } from '@/theme/hooks';

/** Manager tabs before the first hall exists, or when the hall list failed to load. */
export function NoHalls({ error, onRetry }: { error?: unknown; onRetry?: () => void }) {
  const { t } = useTranslation();
  const c = useColors();
  if (error) {
    return (
      <EmptyState
        title={t('manage.loadFailed')}
        body={errorMessage(error)}
        actionLabel={t('common.retry')}
        onAction={onRetry}
      />
    );
  }
  return (
    <EmptyState
      icon={<Building color={c.accent} size={40} />}
      title={t('manage.noHallsTitle')}
      body={t('manage.noHallsBody')}
      actionLabel={t('manage.listHall')}
      onAction={() => router.push('/manage/hall/new/basics')}
    />
  );
}
