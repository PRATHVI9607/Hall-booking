import { router, useLocalSearchParams } from 'expo-router';
import X from 'lucide-react-native/icons/x';
import { useState } from 'react';
import { FlatList, Pressable, useWindowDimensions, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTranslation } from 'react-i18next';

import { Text } from '@/components/ui/text';
import { useHall } from '@/features/halls/hooks';
import { ZoomableImage } from '@/features/halls/zoomable-image';
import { colors } from '@/theme/tokens';

/** Full-screen gallery: swipe between photos, pinch or double-tap to zoom. Always dark. */
export default function Photos() {
  const { t } = useTranslation();
  const { id, index } = useLocalSearchParams<{ id: string; index?: string }>();
  const { width, height } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const photos = useHall(id).data?.photos ?? [];
  const [current, setCurrent] = useState(Number(index) || 0);
  const dark = colors.dark;

  return (
    <View style={{ flex: 1, backgroundColor: '#000' }}>
      <FlatList
        data={photos}
        horizontal
        pagingEnabled
        initialScrollIndex={Math.min(current, Math.max(0, photos.length - 1))}
        getItemLayout={(_, i) => ({ length: width, offset: width * i, index: i })}
        keyExtractor={(p) => p.path}
        windowSize={3}
        initialNumToRender={1}
        showsHorizontalScrollIndicator={false}
        onMomentumScrollEnd={(e) => setCurrent(Math.round(e.nativeEvent.contentOffset.x / width))}
        renderItem={({ item, index: i }) => (
          <ZoomableImage
            path={item.path}
            blurhash={item.blurhash}
            width={width}
            height={height}
            label={t('hall.photoOf', { n: i + 1, total: photos.length })}
          />
        )}
      />
      <View
        style={{ top: insets.top + 8 }}
        className="absolute inset-x-0 flex-row items-center justify-between px-3"
        pointerEvents="box-none"
      >
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={t('common.close')}
          onPress={() => router.back()}
          style={{ backgroundColor: dark.surface }}
          className="h-11 w-11 items-center justify-center rounded-full"
        >
          <X color={dark.ink} size={22} />
        </Pressable>
        {photos.length > 1 ? (
          <Text variant="secondary" style={{ color: dark.ink, fontVariant: ['tabular-nums'] }}>
            {current + 1} / {photos.length}
          </Text>
        ) : null}
      </View>
    </View>
  );
}
