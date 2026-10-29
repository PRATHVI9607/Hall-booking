import { Image } from 'expo-image';
import { useColorScheme } from 'nativewind';
import { View } from 'react-native';

const FULL = require('../../../assets/images/logo-full.webp');
const MARK = require('../../../assets/images/logo-mark.webp');

type Props = {
  variant?: 'full' | 'mark';
  /** Rendered width in dp for `full`, height for `mark`. */
  size?: number;
  label?: string;
};

/**
 * Eventora logo. The artwork has a navy wordmark, so in dark mode it sits on a white rounded card
 * (the navy roof and text are unreadable on the dark background otherwise).
 */
export function Logo({ variant = 'full', size, label = 'Eventora' }: Props) {
  const { colorScheme } = useColorScheme();
  const full = variant === 'full';
  const w = full ? (size ?? 200) : ((size ?? 32) * 181) / 192;
  const h = full ? (w * 510) / 560 : (size ?? 32);
  const image = (
    <Image
      source={full ? FULL : MARK}
      style={{ width: w, height: h }}
      contentFit="contain"
      accessibilityLabel={label}
    />
  );
  if (colorScheme !== 'dark') return image;
  return (
    <View
      className="items-center justify-center self-start rounded-card bg-white"
      style={{ padding: full ? 12 : 4 }}
    >
      {image}
    </View>
  );
}
