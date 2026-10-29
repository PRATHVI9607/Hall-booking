import { zodResolver } from '@hookform/resolvers/zod';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { View } from 'react-native';
import { useTranslation } from 'react-i18next';

import { Button } from '@/components/ui/button';
import { EmptyState } from '@/components/ui/empty-state';
import { FormInput } from '@/components/ui/form-input';
import { Screen } from '@/components/ui/screen';
import { Skeleton } from '@/components/ui/skeleton';
import { Text } from '@/components/ui/text';
import { toast } from '@/components/ui/toast';
import { TopBar } from '@/components/ui/top-bar';
import { adminKeys, readConfig, upsertConfig } from '@/features/admin/api';
import {
  changedConfig,
  configSchema,
  configValues,
  type ConfigValues,
} from '@/features/admin/config';
import { CheckboxField } from '@/features/manage/fields';
import { errorMessage } from '@/lib/errors';

function ConfigForm({ initial }: { initial: ConfigValues }) {
  const { t } = useTranslation();
  const qc = useQueryClient();
  const [saved, setSaved] = useState(initial);
  const [busy, setBusy] = useState(false);
  const { control, handleSubmit } = useForm<ConfigValues>({
    resolver: zodResolver(configSchema),
    defaultValues: initial,
  });

  const save = handleSubmit(
    async (values) => {
      const changes = changedConfig(saved, values);
      if (!changes.length) return void toast(t('admin.config.noChanges'));
      setBusy(true);
      try {
        // One RPC per key: each is validated and audited on its own.
        for (const [key, value] of changes) await upsertConfig(key, value);
        setSaved(values);
        toast(t('admin.config.saved'));
      } catch (err) {
        toast.error(errorMessage(err));
      } finally {
        setBusy(false);
        void qc.invalidateQueries({ queryKey: adminKeys.config });
        void qc.invalidateQueries({ queryKey: ['app_config'] });
      }
    },
    () => toast.error(t('wizard.fixErrors')),
  );

  return (
    <View className="gap-4">
      <FormInput
        control={control}
        name="min_supported_version"
        label={t('admin.config.minVersion')}
        placeholder="0.1.0"
        autoCapitalize="none"
        keyboardType="numbers-and-punctuation"
      />
      <Text variant="caption" tone="muted">
        {t('admin.config.minVersionHint')}
      </Text>
      <FormInput
        control={control}
        name="latest_version"
        label={t('admin.config.latestVersion')}
        placeholder="0.2.0"
        autoCapitalize="none"
        keyboardType="numbers-and-punctuation"
      />
      <FormInput
        control={control}
        name="latest_apk_url"
        label={t('admin.config.apkUrl')}
        placeholder="https://github.com/…/event-ease.apk"
        autoCapitalize="none"
        autoCorrect={false}
        keyboardType="url"
      />
      <FormInput
        control={control}
        name="maintenance_banner"
        label={t('admin.config.banner')}
        placeholder={t('admin.config.bannerPlaceholder')}
        multiline
        maxLength={300}
      />
      <CheckboxField control={control} name="show_all_reviews" label={t('admin.config.showAll')} />
      <Text variant="caption" tone="muted">
        {t('admin.config.showAllHint')}
      </Text>
      <Button label={t('wizard.saveChanges')} loading={busy} onPress={() => void save()} />
    </View>
  );
}

/** App config keys (PRD §4.4, §10.2), each written through admin_upsert_config. */
export default function ConfigScreen() {
  const { t } = useTranslation();
  const config = useQuery({ queryKey: adminKeys.config, queryFn: readConfig, staleTime: 0 });

  return (
    <Screen scroll className="gap-4 pb-section">
      <TopBar title={t('admin.config.title')} />
      {config.data ? (
        // The form reads its defaults once; a background refetch never overwrites typing.
        <ConfigForm initial={configValues(config.data)} />
      ) : config.isError ? (
        <EmptyState
          title={t('manage.loadFailed')}
          body={errorMessage(config.error)}
          actionLabel={t('common.retry')}
          onAction={() => void config.refetch()}
        />
      ) : (
        <View className="gap-3">
          <Skeleton className="h-12 w-full" />
          <Skeleton className="h-12 w-full" />
          <Skeleton className="h-12 w-full" />
        </View>
      )}
    </Screen>
  );
}
