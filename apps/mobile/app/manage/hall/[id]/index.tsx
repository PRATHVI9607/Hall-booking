import { router, useLocalSearchParams } from 'expo-router';
import Building from 'lucide-react-native/icons/building';
import CalendarClock from 'lucide-react-native/icons/calendar-clock';
import Eye from 'lucide-react-native/icons/eye';
import Images from 'lucide-react-native/icons/images';
import Info from 'lucide-react-native/icons/info';
import MapPin from 'lucide-react-native/icons/map-pin';
import Sparkles from 'lucide-react-native/icons/sparkles';
import Users from 'lucide-react-native/icons/users';
import Wallet from 'lucide-react-native/icons/wallet';
import { useState } from 'react';
import { RefreshControl, ScrollView, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTranslation } from 'react-i18next';

import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { EmptyState } from '@/components/ui/empty-state';
import { ListRow } from '@/components/ui/list-row';
import { OfflineBanner } from '@/components/ui/offline-banner';
import { SectionHeader } from '@/components/ui/section-header';
import { Skeleton } from '@/components/ui/skeleton';
import { Text } from '@/components/ui/text';
import { toast } from '@/components/ui/toast';
import { TopBar } from '@/components/ui/top-bar';
import { submitHallForReview } from '@/features/manage/api';
import { type StepKey, submitChecklist } from '@/features/manage/checklist';
import { ChecklistCard } from '@/features/manage/checklist-card';
import { useHallPrivate, useManagedHall } from '@/features/manage/hooks';
import { useHallSaved } from '@/features/manage/steps/shared';
import { errorMessage } from '@/lib/errors';
import { useIsOnline } from '@/lib/network';
import { useColors } from '@/theme/hooks';

const SECTIONS: { step: StepKey; icon: typeof Building }[] = [
  { step: 'basics', icon: Building },
  { step: 'location', icon: MapPin },
  { step: 'capacity', icon: Users },
  { step: 'facilities', icon: Sparkles },
  { step: 'pricing', icon: CalendarClock },
  { step: 'upi', icon: Wallet },
  { step: 'photos', icon: Images },
];

/** One hall: status, admin note, every section to edit, and Submit for verification. */
export default function ManageHall() {
  const { t } = useTranslation();
  const c = useColors();
  const insets = useSafeAreaInsets();
  const online = useIsOnline();
  const { id } = useLocalSearchParams<{ id: string }>();
  const hall = useManagedHall(id);
  const h = hall.data;
  const priv = useHallPrivate(id);
  const note = h?.status === 'rejected' || h?.status === 'suspended' ? priv.data?.admin_note : null;
  const saved = useHallSaved();
  const [submitting, setSubmitting] = useState(false);

  const edit = (step: StepKey) =>
    router.push({ pathname: '/manage/hall/[id]/edit/[section]', params: { id, section: step } });

  if (!h) {
    return (
      <View className="flex-1 gap-4 bg-bg px-gutter" style={{ paddingTop: insets.top }}>
        <TopBar />
        {hall.isPending ? (
          <>
            <Skeleton className="h-24 w-full" />
            <Skeleton className="h-64 w-full" />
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

  const canSubmit = h.status === 'draft' || h.status === 'rejected';
  const items = submitChecklist(h, !!priv.data?.upi_ready);
  const submit = async () => {
    if (!online) return toast.error(errorMessage('NETWORK_OFFLINE'));
    setSubmitting(true);
    try {
      await submitHallForReview(h.id);
      await saved(h.id);
      toast(t('wizard.submitted'));
    } catch (err) {
      toast.error(errorMessage(err));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <View className="flex-1 bg-bg">
      <View style={{ paddingTop: insets.top }} className="px-gutter">
        <OfflineBanner />
        <TopBar title={h.name} />
      </View>
      <ScrollView
        contentContainerClassName="gap-4 px-gutter pb-section"
        refreshControl={
          <RefreshControl
            refreshing={hall.isRefetching}
            onRefresh={() => void hall.refetch()}
            colors={[c.accent]}
          />
        }
      >
        <Card className="gap-2">
          <Badge kind="hall" status={h.status} />
          <Text>{t(`manage.statusBody.${h.status}`)}</Text>
          {note ? (
            <View className="flex-row gap-2 rounded-input bg-danger/10 p-3" accessible>
              <Info color={c.danger} size={18} />
              <Text variant="secondary" className="flex-1">
                {t('manage.adminNote', { note })}
              </Text>
            </View>
          ) : null}
        </Card>

        {canSubmit ? (
          <>
            <ChecklistCard items={items} onFix={edit} />
            <Button
              label={t('wizard.submit')}
              loading={submitting}
              disabled={items.some((i) => !i.ok)}
              onPress={() => void submit()}
            />
          </>
        ) : null}

        <SectionHeader title={t('manage.sections')} />
        <View>
          {SECTIONS.map(({ step, icon }) => (
            <ListRow
              key={step}
              icon={icon}
              label={t(`wizard.step.${step}`)}
              hint={t(`manage.sectionHint.${step}`)}
              onPress={() => edit(step)}
            />
          ))}
          {h.status === 'active' ? (
            <ListRow
              icon={Eye}
              label={t('manage.preview')}
              onPress={() => router.push(`/hall/${h.id}`)}
            />
          ) : null}
        </View>
      </ScrollView>
    </View>
  );
}
