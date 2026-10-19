import * as Location from 'expo-location';
import Crosshair from 'lucide-react-native/icons/crosshair';
import MapPin from 'lucide-react-native/icons/map-pin';
import { useState } from 'react';
import { useWatch } from 'react-hook-form';
import { Linking, View } from 'react-native';
import { useTranslation } from 'react-i18next';

import { Button } from '@/components/ui/button';
import { FormInput } from '@/components/ui/form-input';
import { Text } from '@/components/ui/text';
import { toast } from '@/components/ui/toast';
import { useColors } from '@/theme/hooks';

import { updateHall } from '../api';
import { NumberField } from '../fields';
import { isShortMapsLink, parseMapsLink, resolveShortLink } from '../maps-link';
import { locationPatch, locationSchema, locationValues, type LocationValues } from '../schemas';
import { StepShell, useStepForm } from '../step-form';
import { autosaves, type StepProps, useHallSaved } from './shared';

const round6 = (n: number) => Math.round(n * 1e6) / 1e6;

/** Step 2. No map SDK: paste a Maps link or use the current location (PRD §4.3, §12.1). */
export function LocationStep({ hall, mode, onDone }: StepProps) {
  const { t } = useTranslation();
  const c = useColors();
  const saved = useHallSaved();
  const [locating, setLocating] = useState(false);
  const [reading, setReading] = useState(false);
  const { form, status, commit, flush, isDirty } = useStepForm({
    schema: locationSchema,
    values: locationValues(hall),
    save: async (v: LocationValues) => {
      await updateHall(hall.id, locationPatch(v));
      await saved(hall.id);
    },
    autosave: autosaves(hall),
  });
  const { control, setValue, getValues } = form;
  const [lat, lng] = useWatch({ control, name: ['lat', 'lng'] });

  const setPin = (p: { lat: number; lng: number } | null) => {
    setValue('lat', p ? round6(p.lat) : null, { shouldDirty: true });
    setValue('lng', p ? round6(p.lng) : null, { shouldDirty: true });
  };

  const readLink = async () => {
    const link = getValues('maps_url').trim();
    if (!link) return;
    setReading(true);
    try {
      let pin = parseMapsLink(link);
      if (!pin && isShortMapsLink(link)) pin = parseMapsLink(await resolveShortLink(link));
      if (pin) {
        setPin(pin);
        toast(t('wizard.location.pinFound'));
      } else {
        toast.error(t('wizard.location.pinMissing'));
      }
    } catch {
      toast.error(t('wizard.location.pinMissing'));
    } finally {
      setReading(false);
    }
  };

  // Permission is asked only on this tap; the position is saved only as the hall's location.
  const locateHere = async () => {
    setLocating(true);
    try {
      const perm = await Location.requestForegroundPermissionsAsync();
      if (!perm.granted) {
        toast.error(t('wizard.location.denied'), {
          action: perm.canAskAgain
            ? undefined
            : { label: t('wizard.location.settings'), onClick: () => void Linking.openSettings() },
        });
        return;
      }
      const pos = await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.High });
      setPin({ lat: pos.coords.latitude, lng: pos.coords.longitude });
      toast(t('wizard.location.pinFound'));
    } catch {
      toast.error(t('wizard.location.failed'));
    } finally {
      setLocating(false);
    }
  };

  return (
    <StepShell
      step="location"
      mode={mode}
      form={form}
      status={status}
      isDirty={isDirty}
      flush={flush}
      onSubmit={async (v) => {
        await commit(v);
        toast(t(mode === 'wizard' ? 'wizard.draftSaved' : 'wizard.saved'));
        onDone(hall.id);
      }}
    >
      <FormInput
        control={control}
        name="address"
        label={t('wizard.location.address')}
        placeholder={t('wizard.location.addressPlaceholder')}
        maxLength={300}
        autoComplete="street-address"
      />
      <FormInput
        control={control}
        name="locality"
        label={t('wizard.location.locality')}
        placeholder={t('wizard.location.localityPlaceholder')}
        maxLength={120}
      />
      <View className="flex-row gap-3">
        <View className="flex-1">
          <FormInput
            control={control}
            name="city"
            label={t('wizard.location.city')}
            maxLength={120}
          />
        </View>
        <View className="w-32">
          <NumberField
            control={control}
            name="pincode"
            label={t('wizard.location.pincode')}
            maxLength={6}
            autoComplete="postal-code"
          />
        </View>
      </View>

      <View className="gap-3 rounded-card border border-line bg-surface p-4">
        <Text variant="heading" accessibilityRole="header">
          {t('wizard.location.pinTitle')}
        </Text>
        <Text variant="secondary" tone="muted">
          {t('wizard.location.pinBody')}
        </Text>
        <FormInput
          control={control}
          name="maps_url"
          label={t('wizard.location.mapsLink')}
          placeholder="https://maps.app.goo.gl/…"
          autoCapitalize="none"
          autoCorrect={false}
          keyboardType="url"
          onSubmitEditing={() => void readLink()}
        />
        <Button
          variant="secondary"
          label={t('wizard.location.readLink')}
          loading={reading}
          onPress={() => void readLink()}
          icon={<MapPin color={c.ink} size={18} />}
        />
        <Button
          variant="secondary"
          label={t('wizard.location.useCurrent')}
          loading={locating}
          onPress={() => void locateHere()}
          icon={<Crosshair color={c.ink} size={18} />}
        />
        {lat !== null && lng !== null ? (
          <View className="flex-row items-center gap-2 rounded-input bg-accent/10 p-3" accessible>
            <MapPin color={c.accent} size={18} />
            <Text variant="secondary" className="flex-1" style={{ fontVariant: ['tabular-nums'] }}>
              {t('wizard.location.pinned', { lat: lat.toFixed(5), lng: lng.toFixed(5) })}
            </Text>
            <Button
              variant="ghost"
              label={t('wizard.location.clearPin')}
              onPress={() => setPin(null)}
            />
          </View>
        ) : (
          <Text variant="caption" tone="muted">
            {t('wizard.location.noPin')}
          </Text>
        )}
      </View>
    </StepShell>
  );
}
