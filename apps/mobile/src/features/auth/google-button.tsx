import { useState } from 'react';
import { useTranslation } from 'react-i18next';

import { Button } from '@/components/ui/button';
import { toast } from '@/components/ui/toast';

import { authErrorMessage, googleEnabled, signInWithGoogle } from './api';
import { finishAuth } from './gate';

/** "Continue with Google". Hidden until EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID is set. */
export function GoogleButton({ next }: { next?: string }) {
  const { t } = useTranslation();
  const [busy, setBusy] = useState(false);
  if (!googleEnabled) return null;
  return (
    <Button
      variant="secondary"
      label={t('auth.google')}
      loading={busy}
      onPress={async () => {
        setBusy(true);
        try {
          if (await signInWithGoogle()) finishAuth(next);
        } catch (err) {
          toast.error(authErrorMessage(err));
        } finally {
          setBusy(false);
        }
      }}
    />
  );
}
