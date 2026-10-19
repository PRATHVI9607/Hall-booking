import { Image } from 'expo-image';
import { router } from 'expo-router';
import ImageOff from 'lucide-react-native/icons/image-off';
import { useState } from 'react';
import { FlatList, Pressable, useWindowDimensions, View } from 'react-native';
import { useTranslation } from 'react-i18next';

import { Text } from '@/components/ui/text';
import { photoUrl } from '@/lib/photos';
import { useColors, useReduceMotion } from '@/theme/hooks';

import type { HallDetail } from './types';

/** Swipeable photo strip; tap opens the full-screen viewer. */
export function Gallery({ hallId, photos }: { hallId: string; photos: HallDetail['photos'] }) {
  const { t } = useTranslation();
  const c = useColors();
  const reduceMotion = useReduceMotion();
  const { width } = useWindowDimensions();
  const height = Math.round((width * 2) / 3);
  const [index, setIndex] = useState(0);

  if (photos.length === 0) {
    return (
      <View style={{ height }} className="items-center justify-center bg-surface-2">
        <ImageOff color={c['ink-muted']} size={32} />
      </View>
    );
  }
  return (
    <View style={{ height }}>
      <FlatList
        data={photos}
        horizontal
        pagingEnabled
        showsHorizontalScrollIndicator={false}
        keyExtractor={(p) => p.path}
        initialNumToRender={1}
        windowSize={3}
        getItemLayout={(_, i) => ({ length: width, offset: width * i, index: i })}
        onMomentumScrollEnd={(e) => setIndex(Math.round(e.nativeEvent.contentOffset.x / width))}
        renderItem={({ item, index: i }) => (
          <Pressable
            accessibilityRole="imagebutton"
            accessibilityLabel={t('hall.photoOf', { n: i + 1, total: photos.length })}
            onPress={() =>
              router.push({
                pathname: '/hall/[id]/photos',
                params: { id: hallId, index: String(i) },
              })
            }
            style={{ width, height }}
            className="bg-surface-2"
          >
            <Image
              source={{ uri: photoUrl(item.path) }}
              placeholder={item.blurhash ? { blurhash: item.blurhash } : undefined}
              contentFit="cover"
              transition={reduceMotion ? 0 : 200}
              style={{ width, height }}
              accessibilityIgnoresInvertColors
            />
          </Pressable>
        )}
      />
      {photos.length > 1 ? (
        <View
          className="absolute bottom-3 right-3 rounded-badge bg-ink/70 px-2 py-1"
          pointerEvents="none"
        >
          <Text
            variant="caption"
            tone="inverse"
            className="font-semibold"
            style={{ fontVariant: ['tabular-nums'] }}
          >
            {index + 1} / {photos.length}
          </Text>
        </View>
      ) : null}
    </View>
  );
}
