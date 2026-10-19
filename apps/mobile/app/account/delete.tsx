import { parseErrorCode } from '@mantapa/shared';
import { router } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';
import { useTranslation } from 'react-i18next';

import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Checkbox } from '@/components/ui/checkbox';
import { Screen } from '@/components/ui/screen';
import { Text } from '@/components/ui/text';
import { toast } from '@/components/ui/toast';
import { TopBar } from '@/components/ui/top-bar';
import { FormError } from '@/features/auth/auth-header';
import { signOut } from '@/features/auth/api';
import { deleteAccount } from '@/features/profile/api';
import { errorMessage } from '@/lib/errors';

/** DPDP account deletion (PRD §4.2, §14.2): explains what's kept and what's erased. */
export default function DeleteAccount() {
  const { t } = useTranslation();
  const [understood, setUnderstood] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [needsReauth, setNeedsReauth] = useState(false);

  const remove = async () => {
    setBusy(true);
    setError(null);
    try {
      await deleteAccount();
      await signOut();
      toast(t('deleteAccount.done'));
      router.dismissAll();
      router.replace('/explore');
    } catch (err) {
      const code = parseErrorCode(err);
      // account-delete needs a sign-in from the last 10 minutes and no live bookings.
      setNeedsReauth(code === 'RECENT_LOGIN_REQUIRED' || code === 'AUTH_REQUIRED');
      setError(
        code === 'RECENT_LOGIN_REQUIRED'
          ? t('deleteAccount.reauth')
          : code === 'ACTIVE_BOOKINGS_EXIST'
            ? t('deleteAccount.liveBookings')
            : errorMessage(err),
      );
    } finally {
      setBusy(false);
    }
  };

  return (
    <Screen scroll className="gap-4 pb-section">
      <TopBar title={t('profile.delete')} />
      <Text tone="muted">{t('deleteAccount.intro')}</Text>
      <Card className="gap-2">
        <Text variant="heading">{t('deleteAccount.erasedTitle')}</Text>
        <Text variant="secondary">{t('deleteAccount.erased')}</Text>
      </Card>
      <Card className="gap-2">
        <Text variant="heading">{t('deleteAccount.keptTitle')}</Text>
        <Text variant="secondary">{t('deleteAccount.kept')}</Text>
      </Card>
      <Text variant="secondary" tone="muted">
        {t('deleteAccount.activeBookings')}
      </Text>
      <Checkbox
        checked={understood}
        onChange={setUnderstood}
        label={t('deleteAccount.confirmCheck')}
      />
      <FormError message={error} />
      <View className="gap-2">
        {needsReauth ? (
          <Button
            label={t('deleteAccount.signInAgain')}
            onPress={async () => {
              await signOut();
              router.replace({ pathname: '/sign-in', params: { next: '/account/delete' } });
            }}
          />
        ) : null}
        <Button
          variant="danger"
          label={t('deleteAccount.button')}
          disabled={!understood}
          loading={busy}
          onPress={() => void remove()}
        />
        <Button variant="secondary" label={t('common.notNow')} onPress={() => router.back()} />
      </View>
    </Screen>
  );
}
