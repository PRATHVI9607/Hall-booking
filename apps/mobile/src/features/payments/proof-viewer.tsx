import X from 'lucide-react-native/icons/x';
import { ActivityIndicator, Modal, Pressable, useWindowDimensions, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { useTranslation } from 'react-i18next';

import { Text } from '@/components/ui/text';
import { ZoomableImage } from '@/features/halls/zoomable-image';
import { colors } from '@/theme/tokens';

import { useSignedUrl } from './hooks';

/** Full-screen payment screenshot with pinch / double-tap zoom (signed URL, 5 min). */
export function ProofViewer({
  path,
  code,
  onClose,
}: {
  path: string | null;
  code: string;
  onClose: () => void;
}) {
  const { t } = useTranslation();
  const dark = colors.dark;
  const insets = useSafeAreaInsets();
  const { width, height } = useWindowDimensions();
  const url = useSignedUrl('payment-proofs', path);
  return (
    <Modal visible={!!path} animationType="fade" onRequestClose={onClose} statusBarTranslucent>
      <GestureHandlerRootView style={{ flex: 1 }}>
        <View className="flex-1 items-center justify-center" style={{ backgroundColor: '#000' }}>
          {url.data ? (
            <ZoomableImage
              uri={url.data}
              blurhash={null}
              width={width}
              height={height - insets.top - insets.bottom - 64}
              label={t('verify.screenshotA11y', { code })}
            />
          ) : url.isError ? (
            <Text className="px-gutter text-center" style={{ color: dark.ink }}>
              {t('verify.screenshotFailed')}
            </Text>
          ) : (
            <ActivityIndicator color={dark.ink} />
          )}
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={t('verify.close')}
            onPress={onClose}
            className="absolute right-3 h-12 w-12 items-center justify-center rounded-full"
            style={{ top: insets.top + 8, backgroundColor: dark.surface }}
          >
            <X color={dark.ink} size={22} />
          </Pressable>
        </View>
      </GestureHandlerRootView>
    </Modal>
  );
}
