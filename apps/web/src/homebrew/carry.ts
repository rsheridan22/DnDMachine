// Homebrew inside characters: noticing when a copy is older than the one on the Homebrew page, and replacing it.
import type { Character, Homebrew } from '@dnd/core';

/** The newer version of something a character has, when there is one. Readers write fields in one order, so text compares. */
export const newerBrew = (x: Homebrew, own: Homebrew[]): Homebrew | undefined => {
  const latest = own.find((b) => b.id === x.id && b.type === x.type);
  return latest && JSON.stringify(latest) !== JSON.stringify(x) ? latest : undefined;
};

/** Put the newest version in place. Choices are kept by name, so a new name is changed there too. */
export function updateBrew(c: Character, latest: Homebrew): void {
  const at = c.brew?.findIndex((b) => b.id === latest.id && b.type === latest.type) ?? -1;
  if (at < 0) return;
  const old = c.brew![at]!.name;
  c.brew![at] = structuredClone(latest);
  if (old === latest.name) return;
  if (latest.type === 'subclass') {
    for (const [cls, own] of [
      ['cls', 'own'],
      ['c2', 'own2'],
    ] as const)
      if (c[cls] === latest.cls && c[own] === old) c[own] = latest.name;
    return;
  }
  for (const k in c.p) c.p[k] = c.p[k]!.map((n) => (n === old ? latest.name : n));
  if (latest.type === 'feat')
    for (const v of Object.values(c.adv as Record<string, { f: string }>)) if (v.f === old) v.f = latest.name;
}
