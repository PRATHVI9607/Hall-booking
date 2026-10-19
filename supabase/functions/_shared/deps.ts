// Everything a handler needs from the outside world, injectable for tests:
// configuration, the service-role DB client and the fetch used for Expo push.
import { createClient, type SupabaseClient } from '@supabase/supabase-js';

import { dbError, HttpError } from './http.ts';

export interface Env {
  supabaseUrl: string;
  serviceRoleKey: string;
  expoAccessToken?: string;
  dbWebhookSecret?: string;
}

export interface Deps {
  env: Env;
  /** Service-role client: bypasses RLS. Only ever pass verified user ids to RPCs. */
  db: SupabaseClient;
  /** Outbound HTTP (Expo push). Tests inject a mock. */
  fetch: typeof fetch;
}

export function envFromDeno(): Env {
  const get = (k: string) => Deno.env.get(k) || undefined;
  return {
    supabaseUrl: get('SUPABASE_URL') ?? '',
    serviceRoleKey: get('SUPABASE_SERVICE_ROLE_KEY') ?? '',
    expoAccessToken: get('EXPO_ACCESS_TOKEN'),
    dbWebhookSecret: get('DB_WEBHOOK_SECRET'),
  };
}

export function adminClient(env: Env): SupabaseClient {
  return createClient(env.supabaseUrl, env.serviceRoleKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}

export function depsFromEnv(): Deps {
  const env = envFromDeno();
  return { env, db: adminClient(env), fetch: globalThis.fetch.bind(globalThis) };
}

/** A required secret; missing configuration fails closed. */
export function need(value: string | undefined, name: string): string {
  if (!value) throw new HttpError('UNKNOWN', { cause: new Error(`missing secret ${name}`) });
  return value;
}

/** Calls a SQL function; SQL error codes become HttpErrors. */
export async function rpc<T>(deps: Deps, fn: string, args: Record<string, unknown>): Promise<T> {
  const { data, error } = await deps.db.rpc(fn, args);
  if (error) throw dbError(error);
  return data as T;
}
