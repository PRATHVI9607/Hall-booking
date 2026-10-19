import { useQuery } from '@tanstack/react-query';

import { supabase } from '@/lib/supabase';

const KEYS = ['min_supported_version', 'latest_version', 'latest_apk_url'] as const;
type AppConfig = Partial<Record<(typeof KEYS)[number], string>>;

/** Public app config (PRD §10.2). Persisted, so the version gate works offline too. */
export function useAppConfig() {
  return useQuery({
    queryKey: ['app_config'],
    staleTime: 60 * 60_000,
    queryFn: async (): Promise<AppConfig> => {
      const { data, error } = await supabase
        .from('app_config')
        .select('key, value')
        .in('key', KEYS);
      if (error) throw error;
      return Object.fromEntries(
        (data as { key: string; value: unknown }[])
          .filter((row) => typeof row.value === 'string')
          .map((row) => [row.key, row.value]),
      );
    },
  });
}
