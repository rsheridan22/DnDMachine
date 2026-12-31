// "Combat Encounter Difficulty" in the SRD 5.2.1: the table "XP Budget per Character", as [low, moderate, high].
export const XP_BUDGET: [number, number, number][] = [
  [50, 75, 100],
  [100, 150, 200],
  [150, 225, 400],
  [250, 375, 500],
  [500, 750, 1100],
  [600, 1000, 1400],
  [750, 1300, 1700],
  [1000, 1700, 2100],
  [1300, 2000, 2600],
  [1600, 2300, 3100],
  [1900, 2900, 4100],
  [2200, 3700, 4700],
  [2600, 4200, 5400],
  [2900, 4900, 6200],
  [3300, 5400, 7800],
  [3800, 6100, 9800],
  [4500, 7200, 11700],
  [5000, 8700, 14200],
  [5500, 10700, 17200],
  [6400, 13200, 22000],
];

/** The whole party's budget. Characters of different levels each add their own row. */
export function budget(levels: number[]): { low: number; moderate: number; high: number } {
  const sum = (i: 0 | 1 | 2) =>
    levels.reduce((a, l) => a + XP_BUDGET[Math.min(20, Math.max(1, l)) - 1]![i], 0);
  return { low: sum(0), moderate: sum(1), high: sum(2) };
}

/** The budget is a ceiling: an encounter is "moderate" when it costs more than the low budget, up to the moderate one. */
export function difficulty(xp: number, b: ReturnType<typeof budget>): string {
  if (!xp || !b.high) return '';
  if (xp <= b.low) return 'Low';
  if (xp <= b.moderate) return 'Moderate';
  if (xp <= b.high) return 'High';
  return 'Beyond High';
}
