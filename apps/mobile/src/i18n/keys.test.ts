import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';

import en from './en.json';
import hi from './hi.json';
import kn from './kn.json';

const root = join(__dirname, '../..');

function files(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) return files(path);
    return /\.tsx?$/.test(name) && !/\.test\.tsx?$/.test(name) ? [path] : [];
  });
}

function has(key: string): boolean {
  const parts = key.split('.');
  const leaf = parts.pop()!;
  let node: unknown = en;
  for (const p of parts) node = (node as Record<string, unknown> | undefined)?.[p];
  const obj = node as Record<string, unknown> | undefined;
  return !!obj && (leaf in obj || `${leaf}_one` in obj || `${leaf}_other` in obj);
}

describe('i18n keys', () => {
  // Every quoted 'namespace.key' literal in app code whose namespace exists in en.json.
  const namespaces = new Set(Object.keys(en));
  const used = new Set<string>();
  for (const file of [...files(join(root, 'app')), ...files(join(root, 'src'))]) {
    for (const m of readFileSync(file, 'utf8').matchAll(/'([a-zA-Z]+(?:\.[a-zA-Z0-9_]+)+)'/g)) {
      if (namespaces.has(m[1]!.split('.')[0]!)) used.add(m[1]!);
    }
  }

  it('finds the keys it checks', () => {
    expect(used.size).toBeGreaterThan(200);
  });

  it('has English copy for every key the app uses', () => {
    expect([...used].filter((key) => !has(key)).sort()).toEqual([]);
  });
});

type Tree = { [key: string]: string | Tree };

function leaves(node: Tree, prefix = ''): [string, string][] {
  return Object.entries(node).flatMap(([k, v]) =>
    typeof v === 'string'
      ? [[`${prefix}${k}`, v] as [string, string]]
      : leaves(v, `${prefix}${k}.`),
  );
}

const tokens = (text: string) => (text.match(/\{\{[^}]+\}\}/g) ?? []).sort();

describe.each([
  ['kn', kn],
  ['hi', hi],
])('%s translations', (_name, locale) => {
  const base = new Map(leaves(en as Tree));
  const other = new Map(leaves(locale as Tree));

  it('has exactly the keys of en.json', () => {
    expect([...base.keys()].filter((k) => !other.has(k))).toEqual([]);
    expect([...other.keys()].filter((k) => !base.has(k))).toEqual([]);
  });

  it('keeps every {{placeholder}} and has no empty text', () => {
    const bad = [...base].filter(
      ([k, v]) => !other.get(k)?.trim() || tokens(other.get(k) ?? '').join() !== tokens(v).join(),
    );
    expect(bad.map(([k]) => k)).toEqual([]);
  });
});
