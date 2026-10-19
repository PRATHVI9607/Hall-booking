// GET -> {ok:true}. Keep-alive target: touches the database so the project stays awake.
import { type Deps } from '../_shared/deps.ts';
import { json, serveJson } from '../_shared/http.ts';

export function handler(deps: Deps) {
  return serveJson('GET', async () => {
    const { error } = await deps.db.from('app_config').select('key').limit(1);
    if (error) {
      console.error('health: database unreachable', error);
      return json({ ok: false }, 503);
    }
    return json({ ok: true });
  });
}
