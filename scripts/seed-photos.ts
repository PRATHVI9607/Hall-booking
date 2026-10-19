/**
 * Local seed photos: generates 12 calm abstract "hall" placeholders (no people, no brands) with
 * ImageMagick, uploads full + thumb WebP to the local `hall-photos` bucket for every seeded hall,
 * and fills blurhash/width/height on the hall_photos rows that supabase/seed.sql inserts.
 *
 *   supabase start && supabase db reset
 *   deno run -A scripts/seed-photos.ts
 *
 * Needs `magick` (ImageMagick 7 with WebP). Images are written to scripts/.seed-photos/ (gitignored)
 * and regenerated when missing. Safe to re-run (uploads upsert). Local stack only.
 */
// deno-lint-ignore no-import-prefix -- standalone script, intentionally no import map
import { encode } from 'npm:blurhash@2.0.5';

const OUT = new URL('./.seed-photos/', import.meta.url).pathname;
const W = 1600,
  H = 1067,
  TW = 480,
  TH = 320,
  COUNT = 12,
  PER_HALL = 3;

// [wall top, wall bottom, floor, arch glow]; muted, warm and green-leaning like the app theme.
const PALETTES = [
  ['#F4E9D8', '#D9C3A0', '#8A6B4A', '#FFF4DC'],
  ['#DCE8E0', '#9CBFAF', '#4F7A66', '#F3FAF5'],
  ['#F3DFD3', '#D8A58C', '#7A4F3C', '#FFEDE0'],
  ['#E4E2F0', '#A9A6CC', '#555082', '#F6F5FF'],
  ['#F6EBC8', '#D8BE70', '#7C6420', '#FFF8DC'],
  ['#D9E6EE', '#8FB3C9', '#3F6580', '#EEF7FC'],
  ['#EFDCE0', '#CC9AA6', '#74404E', '#FFEDF1'],
  ['#E0EBD3', '#A8C48A', '#587A3C', '#F4FBEA'],
  ['#F2E2CF', '#DDB68B', '#8B5A2B', '#FFF1DE'],
  ['#DDE5EA', '#9FB1BD', '#4A5C68', '#F1F6F9'],
  ['#F0E6D2', '#C9B58F', '#6E5C3A', '#FFF6E0'],
  ['#E2ECE8', '#94BDB0', '#3E7061', '#EFFAF5'],
];

async function run(cmd: string, args: string[], stdin?: Uint8Array) {
  const p = new Deno.Command(cmd, {
    args,
    stdin: stdin ? 'piped' : 'null',
    stdout: 'piped',
    stderr: 'piped',
  }).spawn();
  if (stdin) {
    const w = p.stdin.getWriter();
    await w.write(stdin);
    await w.close();
  }
  const { code, stdout, stderr } = await p.output();
  if (code !== 0) throw new Error(`${cmd} failed: ${new TextDecoder().decode(stderr)}`);
  return stdout;
}

/** Wall gradient, floor, a row of arched windows with soft glow, light grain. Deterministic per index. */
async function generate(i: number) {
  const [top, bottom, floor, glow] = PALETTES[i]!;
  const arches = 3 + (i % 3);
  const gap = W / (arches + 1);
  const aw = 150 + (i % 4) * 20,
    ah = 380;
  const draw: string[] = [];
  for (let k = 1; k <= arches; k++) {
    const x = Math.round(k * gap - aw / 2),
      y = 200;
    draw.push(
      '-fill',
      glow,
      '-draw',
      `roundrectangle ${x},${y} ${x + aw},${y + ah} ${aw / 2},${aw / 2}`,
    );
  }
  const file = `${OUT}${i + 1}.webp`;
  await run('magick', [
    '-size',
    `${W}x${H}`,
    `gradient:${top}-${bottom}`,
    '-fill',
    floor,
    '-draw',
    `polygon 0,${H * 0.72} ${W},${H * 0.72} ${W},${H} 0,${H}`,
    '-fill',
    `${floor}55`,
    '-draw',
    `rectangle 0,${H * 0.7} ${W},${H * 0.72}`,
    ...draw,
    '-blur',
    '0x3',
    '-attenuate',
    '0.035',
    '+noise',
    'Gaussian',
    '-quality',
    '60',
    file,
  ]);
  return file;
}

async function thumb(file: string) {
  const t = file.replace('.webp', '_thumb.webp');
  await run('magick', [
    file,
    '-resize',
    `${TW}x${TH}!`,
    '-attenuate',
    '0.05',
    '+noise',
    'Gaussian',
    '-quality',
    '75',
    t,
  ]);
  return t;
}

async function blurhashOf(file: string) {
  const px = await run('magick', [file, '-resize', '32x32!', '-depth', '8', 'rgba:-']);
  return encode(new Uint8ClampedArray(px), 32, 32, 4, 3);
}

async function statusEnv(): Promise<Record<string, string>> {
  const out = new TextDecoder().decode(await run('supabase', ['status', '-o', 'env']));
  return Object.fromEntries(
    [...out.matchAll(/^(\w+)="?([^"\n]*)"?$/gm)].map((m) => [m[1]!, m[2]!]),
  );
}

const env = await statusEnv();
const api = env.API_URL,
  key = env.SERVICE_ROLE_KEY;
if (!api || !key)
  throw new Error('supabase status gave no API_URL/SERVICE_ROLE_KEY; run supabase start');
if (!/^http:\/\/(127\.0\.0\.1|localhost)/.test(api)) throw new Error('local stack only');
const auth = { apikey: key, Authorization: `Bearer ${key}` };

await Deno.mkdir(OUT, { recursive: true });
const files: { full: string; thumb: string; hash: string; bytes: number; tbytes: number }[] = [];
for (let i = 0; i < COUNT; i++) {
  const full = await generate(i);
  const t = await thumb(full);
  files.push({
    full,
    thumb: t,
    hash: await blurhashOf(full),
    bytes: (await Deno.stat(full)).size,
    tbytes: (await Deno.stat(t)).size,
  });
}
const kb = (n: number) => `${Math.round(n / 1024)} KB`;
console.log(
  `generated ${COUNT} images: full ${kb(Math.min(...files.map((f) => f.bytes)))}-${kb(Math.max(...files.map((f) => f.bytes)))}, thumb ${kb(Math.min(...files.map((f) => f.tbytes)))}-${kb(Math.max(...files.map((f) => f.tbytes)))}`,
);

async function upload(path: string, file: string) {
  const res = await fetch(`${api}/storage/v1/object/hall-photos/${path}`, {
    method: 'POST',
    headers: { ...auth, 'content-type': 'image/webp', 'x-upsert': 'true' },
    body: await Deno.readFile(file),
  });
  if (!res.ok) throw new Error(`upload ${path}: ${res.status} ${await res.text()}`);
}

const halls: { id: string }[] = await (
  await fetch(`${api}/rest/v1/halls?select=id&order=id`, { headers: auth })
).json();
if (halls.length === 0) throw new Error('no halls; run supabase db reset first');
let n = 0;
for (const [h, hall] of halls.entries()) {
  for (let p = 1; p <= PER_HALL; p++) {
    const f = files[(h * PER_HALL + p - 1) % COUNT]!;
    await upload(`halls/${hall.id}/${p}.webp`, f.full);
    await upload(`halls/${hall.id}/${p}_thumb.webp`, f.thumb);
    const res = await fetch(
      `${api}/rest/v1/hall_photos?hall_id=eq.${hall.id}&path=eq.halls/${hall.id}/${p}.webp`,
      {
        method: 'PATCH',
        headers: { ...auth, 'content-type': 'application/json', Prefer: 'return=representation' },
        body: JSON.stringify({ blurhash: f.hash, width: W, height: H }),
      },
    );
    const rows = await res.json();
    if (!res.ok || rows.length !== 1)
      throw new Error(`hall_photos row halls/${hall.id}/${p}: ${JSON.stringify(rows)}`);
    n++;
  }
}
console.log(`uploaded and linked ${n} photos for ${halls.length} halls`);
