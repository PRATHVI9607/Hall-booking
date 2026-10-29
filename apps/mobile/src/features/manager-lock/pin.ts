import { uuid } from 'expo';
import * as SecureStore from 'expo-secure-store';

// Device-side privacy lock only (stops someone holding an unlocked phone from opening manager
// tools). Server RLS stays the real security boundary; this PIN never reaches the server.

export const MAX_TRIES = 5;
export const LOCK_MS = 60_000;
export const BACKGROUND_RELOCK_MS = 5 * 60_000;
const ROUNDS = 2000;

const K = Uint32Array.from(
  [
    '428a2f98 71374491 b5c0fbcf e9b5dba5 3956c25b 59f111f1 923f82a4 ab1c5ed5',
    'd807aa98 12835b01 243185be 550c7dc3 72be5d74 80deb1fe 9bdc06a7 c19bf174',
    'e49b69c1 efbe4786 0fc19dc6 240ca1cc 2de92c6f 4a7484aa 5cb0a9dc 76f988da',
    '983e5152 a831c66d b00327c8 bf597fc7 c6e00bf3 d5a79147 06ca6351 14292967',
    '27b70a85 2e1b2138 4d2c6dfc 53380d13 650a7354 766a0abb 81c2c92e 92722c85',
    'a2bfe8a1 a81a664b c24b8b70 c76c51a3 d192e819 d6990624 f40e3585 106aa070',
    '19a4c116 1e376c08 2748774c 34b0bcb5 391c0cb3 4ed8aa4a 5b9cca4f 682e6ff3',
    '748f82ee 78a5636f 84c87814 8cc70208 90befffa a4506ceb bef9a3f7 c67178f2',
  ]
    .join(' ')
    .split(' ')
    .map((h) => parseInt(h, 16)),
);

/** SHA-256 of an ASCII string, hex out. Small pure-JS helper: no crypto dependency needed. */
export function sha256(text: string): string {
  const bytes = Array.from(text, (ch) => ch.charCodeAt(0) & 0xff);
  const bitLen = bytes.length * 8;
  bytes.push(0x80);
  while (bytes.length % 64 !== 56) bytes.push(0);
  for (let i = 7; i >= 0; i--) bytes.push(i > 3 ? 0 : (bitLen >>> (i * 8)) & 0xff);
  const h = Uint32Array.of(
    0x6a09e667,
    0xbb67ae85,
    0x3c6ef372,
    0xa54ff53a,
    0x510e527f,
    0x9b05688c,
    0x1f83d9ab,
    0x5be0cd19,
  );
  const w = new Uint32Array(64);
  const rotr = (x: number, n: number) => (x >>> n) | (x << (32 - n));
  for (let off = 0; off < bytes.length; off += 64) {
    for (let i = 0; i < 16; i++) {
      const j = off + i * 4;
      w[i] = (bytes[j]! << 24) | (bytes[j + 1]! << 16) | (bytes[j + 2]! << 8) | bytes[j + 3]!;
    }
    for (let i = 16; i < 64; i++) {
      const a = w[i - 15]!;
      const b = w[i - 2]!;
      const s0 = rotr(a, 7) ^ rotr(a, 18) ^ (a >>> 3);
      const s1 = rotr(b, 17) ^ rotr(b, 19) ^ (b >>> 10);
      w[i] = (w[i - 16]! + s0 + w[i - 7]! + s1) | 0;
    }
    let [a, b, c, d, e, f, g, hh] = Array.from(h) as [
      number,
      number,
      number,
      number,
      number,
      number,
      number,
      number,
    ];
    for (let i = 0; i < 64; i++) {
      const t1 =
        (hh! +
          (rotr(e, 6) ^ rotr(e, 11) ^ rotr(e, 25)) +
          ((e! & f!) ^ (~e! & g!)) +
          K[i]! +
          w[i]!) |
        0;
      const t2 = ((rotr(a, 2) ^ rotr(a, 13) ^ rotr(a, 22)) + ((a & b) ^ (a & c) ^ (b & c))) | 0;
      hh = g;
      g = f;
      f = e;
      e = (d + t1) | 0;
      d = c;
      c = b;
      b = a;
      a = (t1 + t2) | 0;
    }
    [a, b, c, d, e, f, g, hh].forEach((v, i) => (h[i] = (h[i]! + v) | 0));
  }
  return Array.from(h, (v) => (v >>> 0).toString(16).padStart(8, '0')).join('');
}

/** Salted, stretched hash. shortcut: SHA-256 loop, not a slow KDF; a 4-6 digit PIN is weak offline anyway, the lockout is the real guard. */
export function hashPin(pin: string, salt: string): string {
  let out = sha256(`${salt}:${pin}`);
  for (let i = 1; i < ROUNDS; i++) out = sha256(`${salt}${out}`);
  return out;
}

export const isValidPin = (pin: string) => /^\d{4,6}$/.test(pin);

type Record_ = { salt: string; hash: string; fails: number; lockedUntil: number };
const key = (userId: string) => `mgrpin.${userId.replace(/[^A-Za-z0-9._-]/g, '')}`;

async function load(userId: string): Promise<Record_ | null> {
  const raw = await SecureStore.getItemAsync(key(userId));
  return raw ? (JSON.parse(raw) as Record_) : null;
}
const save = (userId: string, r: Record_) =>
  SecureStore.setItemAsync(key(userId), JSON.stringify(r));

export async function hasPin(userId: string): Promise<boolean> {
  return (await load(userId)) !== null;
}

export async function setPin(userId: string, pin: string): Promise<void> {
  if (!isValidPin(pin)) throw new Error('PIN_INVALID');
  const salt = uuid.v4();
  await save(userId, { salt, hash: hashPin(pin, salt), fails: 0, lockedUntil: 0 });
}

export type VerifyResult = { ok: true } | { ok: false; lockedForMs: number; triesLeft: number };

/** Checks a PIN. Wrong tries and lockout persist, so restarting the app does not reset them. */
export async function verifyPin(
  userId: string,
  pin: string,
  now = Date.now(),
): Promise<VerifyResult> {
  const r = await load(userId);
  if (!r) return { ok: false, lockedForMs: 0, triesLeft: MAX_TRIES };
  if (r.lockedUntil > now) return { ok: false, lockedForMs: r.lockedUntil - now, triesLeft: 0 };
  if (hashPin(pin, r.salt) === r.hash) {
    if (r.fails) await save(userId, { ...r, fails: 0 });
    return { ok: true };
  }
  const fails = r.fails + 1;
  const locked = fails >= MAX_TRIES;
  await save(userId, { ...r, fails: locked ? 0 : fails, lockedUntil: locked ? now + LOCK_MS : 0 });
  return {
    ok: false,
    lockedForMs: locked ? LOCK_MS : 0,
    triesLeft: locked ? 0 : MAX_TRIES - fails,
  };
}

/** Remaining lockout in ms (0 when not locked), for showing the countdown after a restart. */
export async function lockoutLeft(userId: string, now = Date.now()): Promise<number> {
  const r = await load(userId);
  return r && r.lockedUntil > now ? r.lockedUntil - now : 0;
}
