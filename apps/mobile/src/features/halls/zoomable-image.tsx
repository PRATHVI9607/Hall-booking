import { Image } from 'expo-image';
import {
  GestureDetector,
  usePinchGesture,
  useSimultaneousGestures,
  useTapGesture,
} from 'react-native-gesture-handler';
import Animated, { useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';

import { photoUrl } from '@/lib/photos';

const MAX_SCALE = 4;

/** Full-screen photo with pinch and double-tap zoom (centre zoom only, kept light). */
export function ZoomableImage({
  path,
  uri,
  blurhash,
  width,
  height,
  label,
}: {
  /** Public hall photo path, or a ready `uri` (signed URL of a private image). */
  path?: string;
  uri?: string;
  blurhash: string | null;
  width: number;
  height: number;
  label: string;
}) {
  const scale = useSharedValue(1);
  const start = useSharedValue(1);

  const pinch = usePinchGesture({
    onBegin: () => {
      'worklet';
      start.set(scale.get());
    },
    onUpdate: (e) => {
      'worklet';
      scale.set(Math.min(MAX_SCALE, Math.max(0.8, start.get() * e.scale)));
    },
    onDeactivate: () => {
      'worklet';
      if (scale.get() < 1) scale.set(withTiming(1));
    },
  });
  const doubleTap = useTapGesture({
    numberOfTaps: 2,
    onDeactivate: () => {
      'worklet';
      scale.set(withTiming(scale.get() > 1 ? 1 : 2.5));
    },
  });
  const gesture = useSimultaneousGestures(pinch, doubleTap);
  const style = useAnimatedStyle(() => ({ transform: [{ scale: scale.get() }] }));

  return (
    <GestureDetector gesture={gesture}>
      <Animated.View
        style={[{ width, height }, style]}
        accessible
        accessibilityRole="image"
        accessibilityLabel={label}
      >
        <Image
          source={{ uri: uri ?? photoUrl(path ?? '') }}
          // Private images (signed URLs) stay in memory only, never in the disk cache.
          cachePolicy={uri ? 'memory' : undefined}
          placeholder={blurhash ? { blurhash } : undefined}
          contentFit="contain"
          style={{ width, height }}
          accessibilityIgnoresInvertColors
        />
      </Animated.View>
    </GestureDetector>
  );
}
