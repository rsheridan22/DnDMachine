import type { ActiveItem } from './effects.ts';

/** Roll something like "1d6 + 1". `random` returns 0 up to 1, so tests can fix it. */
export function roll(dice: string, random: () => number = Math.random): number {
  let total = 0;
  for (const m of dice.replaceAll(' ', '').matchAll(/([+-]?)(\d+)(?:d(\d+))?/g)) {
    let n = Number(m[2]);
    if (m[3]) {
      const sides = Number(m[3]);
      n = Array.from({ length: n }, () => 1 + Math.floor(random() * sides)).reduce((a, b) => a + b, 0);
    }
    total += m[1] === '-' ? -n : n;
  }
  return total;
}

/** What is still spent after a long rest: everything else comes back, but item charges have their own rules. */
export function usedAfterLongRest(
  sheet: { mx?: (ActiveItem & { charges?: string })[] },
  used: Record<string, number>,
  random?: () => number,
): Record<string, number> {
  const left: Record<string, number> = {};
  // Charges of items that aren't in use now are kept too.
  for (const [k, n] of Object.entries(used)) if (/ charges$/.test(k)) left[k] = n;
  for (const a of sheet.mx ?? []) {
    const e = a.item.effects.find((x) => x.kind === 'charges');
    if (!a.charges || !e || !left[a.charges] || e.back === 'never') continue;
    const back = /^all/.test(e.back) ? e.max : roll(e.back.replace(/ at .*/, ''), random);
    left[a.charges] = Math.max(0, left[a.charges]! - back);
  }
  for (const k in left) if (!left[k]) delete left[k];
  return left;
}
