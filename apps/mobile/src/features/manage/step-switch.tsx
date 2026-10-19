import { useTranslation } from 'react-i18next';
import { View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { EmptyState } from '@/components/ui/empty-state';
import { Skeleton } from '@/components/ui/skeleton';
import { TopBar } from '@/components/ui/top-bar';
import { errorMessage } from '@/lib/errors';

import type { StepKey } from './checklist';
import { useManagedHall } from './hooks';
import type { StepMode } from './step-form';
import { BasicsStep } from './steps/basics';
import { CapacityStep } from './steps/capacity';
import { FacilitiesStep } from './steps/facilities';
import { LocationStep } from './steps/location';
import { PhotosStep } from './steps/photos';
import { PricingStep } from './steps/pricing';
import { UpiStep } from './steps/upi';

/**
 * Loads the hall and renders one step form, for both the wizard and the edit sections. The form
 * mounts once per hall (key), so a refetch after saving never overwrites what is being typed.
 */
export function StepSwitch({
  step,
  hallId,
  mode,
  onDone,
  onFix,
}: {
  step: StepKey;
  hallId: string | undefined;
  mode: StepMode;
  onDone: (hallId: string) => void;
  onFix: (step: StepKey) => void;
}) {
  const { t } = useTranslation();
  const insets = useSafeAreaInsets();
  const hall = useManagedHall(hallId);

  if (step === 'basics' && !hallId) return <BasicsStep hall={null} mode={mode} onDone={onDone} />;

  if (hall.isPending || !hall.data) {
    return (
      <View className="flex-1 gap-4 bg-bg px-gutter" style={{ paddingTop: insets.top }}>
        <TopBar title={t(`wizard.step.${step}`)} />
        {hall.isPending ? (
          <>
            <Skeleton className="h-12 w-full" />
            <Skeleton className="h-12 w-full" />
            <Skeleton className="h-28 w-full" />
          </>
        ) : (
          <EmptyState
            title={t('manage.hallMissing')}
            body={hall.error ? errorMessage(hall.error) : undefined}
            actionLabel={t('common.retry')}
            onAction={() => void hall.refetch()}
          />
        )}
      </View>
    );
  }

  const props = { hall: hall.data, mode, onDone };
  const key = `${hall.data.id}:${step}`;
  switch (step) {
    case 'basics':
      return <BasicsStep key={key} {...props} />;
    case 'location':
      return <LocationStep key={key} {...props} />;
    case 'capacity':
      return <CapacityStep key={key} {...props} />;
    case 'facilities':
      return <FacilitiesStep key={key} {...props} />;
    case 'pricing':
      return <PricingStep key={key} {...props} />;
    case 'upi':
      return <UpiStep key={key} {...props} />;
    case 'photos':
      return <PhotosStep key={key} {...props} onFix={onFix} />;
  }
}
