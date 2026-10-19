import { useTranslation } from 'react-i18next';

import { EmptyState } from '@/components/ui/empty-state';
import { Screen } from '@/components/ui/screen';

type PlaceholderProps = {
  screen: string;
  actionLabel?: string;
  onAction?: () => void;
  children?: React.ReactNode;
};

/** Stand-in for screens not built yet; feature work replaces each usage. */
export function PlaceholderScreen({ screen, actionLabel, onAction, children }: PlaceholderProps) {
  const { t } = useTranslation();
  return (
    <Screen>
      <EmptyState
        title={t('placeholder.title', { screen })}
        body={t('placeholder.body')}
        actionLabel={actionLabel}
        onAction={onAction}
      />
      {children}
    </Screen>
  );
}
