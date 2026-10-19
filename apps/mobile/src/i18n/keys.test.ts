import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';

import en from './en.json';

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
