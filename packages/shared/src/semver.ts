/** Parses "1.2.3" (optional leading "v", ignores "-pre"/"+build" suffixes). Null if malformed. */
function parse(version: string): [number, number, number] | null {
  const m = /^v?(\d+)\.(\d+)\.(\d+)(?:[-+].*)?$/.exec(version.trim());
  return m ? [Number(m[1]), Number(m[2]), Number(m[3])] : null;
}

/** -1 if a < b, 0 if equal, 1 if a > b. Throws on malformed input. */
export function compareSemver(a: string, b: string): -1 | 0 | 1 {
  const pa = parse(a);
  const pb = parse(b);
  if (!pa || !pb) throw new RangeError(`Invalid version: ${pa ? b : a}`);
  for (let i = 0; i < 3; i++) {
    if (pa[i]! !== pb[i]!) return pa[i]! < pb[i]! ? -1 : 1;
  }
  return 0;
}

export type VersionGate = 'blocked' | 'update_available' | 'ok';

/**
 * App version gate (PRD §12.3): below `minSupported` blocks the app; below `latest` offers
 * an update. Missing or malformed config never blocks (fail open: the server still enforces
 * every rule).
 */
export function versionGate(
  current: string,
  config: { minSupported?: string | null; latest?: string | null },
): VersionGate {
  const below = (target?: string | null) =>
    !!target && !!parse(target) && !!parse(current) && compareSemver(current, target) < 0;
  if (below(config.minSupported)) return 'blocked';
  if (below(config.latest)) return 'update_available';
  return 'ok';
}
