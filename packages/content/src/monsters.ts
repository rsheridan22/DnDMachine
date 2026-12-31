// Kept apart from index.ts because it is large and only the encounter and map tools need it.
import monsters from './data/monsters.json';
import type { Monster } from '../../core/src/types.ts';
export const srdMonsters = monsters as unknown as Monster[];
