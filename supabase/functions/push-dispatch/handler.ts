// notifications INSERT (pg_net trigger / Database Webhook payload) -> Expo Push (PRD §8).
// No JWT: `x-mantapa-secret` must equal DB_WEBHOOK_SECRET. The payload is only a pointer: the
// notification is re-read from the database, so even a leaked secret cannot push arbitrary text
// to anyone. Respects profiles.notification_prefs, sends in batches of 100 and prunes
// DeviceNotRegistered tokens.
import { pushAllowed } from '@mantapa/shared/notifications.ts';
import { z } from 'zod';

import { requireSecret } from '../_shared/auth.ts';
import { type Deps } from '../_shared/deps.ts';
import { dbError, HttpError, json, parseBody, serveJson } from '../_shared/http.ts';

export const EXPO_PUSH_URL = 'https://exp.host/--/api/v2/push/send';
const BATCH = 100;

const Body = z.object({
  type: z.literal('INSERT'),
  table: z.literal('notifications'),
  record: z.object({ id: z.uuid() }),
});

interface Notification {
  id: string;
  user_id: string;
  type: string;
  title: string;
  body: string;
  data: Record<string, unknown> | null;
}

interface Ticket {
  status: 'ok' | 'error';
  message?: string;
  details?: { error?: string };
}

export function handler(deps: Deps) {
  return serveJson('POST', async (req) => {
    await requireSecret(req, deps.env.dbWebhookSecret);
    const { record } = await parseBody(req, Body);
    const { data: n, error: nErr } = await deps.db
      .from('notifications').select('id, user_id, type, title, body, data').eq('id', record.id)
      .maybeSingle<Notification>();
    if (nErr) throw dbError(nErr);
    if (!n) return json({ sent: 0, skipped: 'missing' });

    const { data: profile, error: pErr } = await deps.db
      .from('profiles').select('notification_prefs, disabled_at, deleted_at').eq('id', n.user_id)
      .maybeSingle();
    if (pErr) throw dbError(pErr);
    if (!profile || profile.deleted_at || profile.disabled_at) {
      return json({ sent: 0, skipped: 'user' });
    }
    if (!pushAllowed(profile.notification_prefs, n.type)) {
      return json({ sent: 0, skipped: 'prefs' });
    }

    const { data: tokens, error: tErr } = await deps.db.from('push_tokens').select('token').eq(
      'user_id',
      n.user_id,
    );
    if (tErr) throw dbError(tErr);
    if (!tokens?.length) return json({ sent: 0, skipped: 'no_tokens' });

    const messages = tokens.map(({ token }) => ({
      to: token,
      title: n.title,
      body: n.body,
      data: { ...(n.data ?? {}), notification_id: n.id, type: n.type },
      sound: 'default',
      priority: 'high',
      channelId: 'default',
    }));

    const headers: Record<string, string> = {
      'Content-Type': 'application/json',
      Accept: 'application/json',
    };
    if (deps.env.expoAccessToken) headers.Authorization = `Bearer ${deps.env.expoAccessToken}`;

    let sent = 0;
    const dead: string[] = [];
    for (let i = 0; i < messages.length; i += BATCH) {
      const batch = messages.slice(i, i + BATCH);
      const res = await deps.fetch(EXPO_PUSH_URL, {
        method: 'POST',
        headers,
        body: JSON.stringify(batch),
        signal: AbortSignal.timeout(15_000),
      });
      if (!res.ok) {
        throw new HttpError('UNKNOWN', {
          status: 502,
          cause: new Error(`Expo ${res.status}: ${await res.text()}`),
        });
      }
      const tickets = ((await res.json()) as { data?: Ticket[] }).data ?? [];
      tickets.forEach((t, j) => {
        if (t.status === 'ok') sent++;
        else if (t.details?.error === 'DeviceNotRegistered') dead.push(batch[j]!.to);
      });
    }

    if (dead.length) {
      const { error } = await deps.db.from('push_tokens').delete().in('token', dead);
      if (error) console.error('push: could not prune tokens', error);
    }
    return json({ sent, pruned: dead.length });
  });
}
