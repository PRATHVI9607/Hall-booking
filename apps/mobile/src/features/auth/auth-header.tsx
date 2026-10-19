import { View } from 'react-native';

import { Text } from '@/components/ui/text';

export function AuthHeader({ title, body }: { title: string; body?: string }) {
  return (
    <View className="gap-2 pb-6 pt-2">
      <Text variant="display" accessibilityRole="header">
        {title}
      </Text>
      {body ? <Text tone="muted">{body}</Text> : null}
    </View>
  );
}

/** Inline form error, announced by TalkBack. */
export function FormError({ message }: { message: string | null }) {
  if (!message) return null;
  return (
    <View
      accessibilityRole="alert"
      accessibilityLiveRegion="assertive"
      className="rounded-input bg-danger/10 px-3 py-2"
    >
      <Text variant="secondary" tone="danger">
        {message}
      </Text>
    </View>
  );
}
