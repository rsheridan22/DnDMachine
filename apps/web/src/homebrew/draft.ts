// What the form edits: homebrew with its effects as rows, so that one that isn't finished can stay on the page.
import {
  readHomebrew,
  type Amount,
  type Feature,
  type Homebrew,
  type HomeFeat,
  type HomeSpell,
  type HomeSubclass,
} from '@dnd/core';
import { problem, toEffects, toRows, type Row } from '../items/effect-rows.ts';

export interface FeatureDraft extends Omit<Feature, 'effects' | 'uses' | 'cost'> {
  key: number;
  /** How often: without a limit, its own uses, or something the class already has. */
  limit: '' | 'uses' | 'cost';
  n: Amount;
  back: 'short' | 'long';
  of: string;
  k: number;
  rows: Row[];
}
type Edit<T> = Omit<T, 'features'> & { features: FeatureDraft[] };
export type Draft = Edit<HomeSubclass> | Edit<HomeFeat> | (HomeSpell & { features: FeatureDraft[] });

export const FEATURE = { type: 'Feature' as const, bases: [] };
let next = 1;
export function newFeature(f: Partial<Feature> = {}): FeatureDraft {
  const { effects = [], uses, cost, ...rest } = f;
  return {
    name: '',
    level: 3,
    text: '',
    ...rest,
    key: next++,
    limit: uses ? 'uses' : cost ? 'cost' : '',
    n: uses?.n ?? 1,
    back: uses?.back ?? 'long',
    of: cost?.of ?? '',
    k: cost?.n ?? 1,
    rows: toRows(effects),
  };
}
export const toDraft = (b: Homebrew): Draft =>
  ({ ...structuredClone(b), features: 'features' in b ? b.features.map(newFeature) : [] }) as Draft;

/** The homebrew as it stands. Effects that aren't finished are left out. */
export function fromDraft(d: Draft): Homebrew {
  const { features, ...rest } = d;
  return readHomebrew({
    ...rest,
    features: features.map((f) => ({
      name: f.name,
      level: f.level,
      text: f.text,
      slot: f.slot,
      ...(f.limit === 'uses' ? { uses: { n: f.n, back: f.back } } : {}),
      ...(f.limit === 'cost' ? { cost: { of: f.of, n: f.k } } : {}),
      effects: toEffects(f.rows.filter((r) => !problem(r, FEATURE))),
    })),
  })!;
}

/** What classes have to spend, as the sheet calls it. */
export const POOLS: Record<string, string[]> = {
  barbarian: ['Rages'],
  bard: ['Inspiration'],
  cleric: ['Channel Divinity'],
  druid: ['Wild Shape'],
  fighter: ['Second Wind', 'Action Surge', 'Indomitable'],
  monk: ['Focus points'],
  paladin: ['Channel Divinity'],
  sorcerer: ['Sorcery points', 'Innate Sorcery'],
  artificer: ['Flash of Genius'],
  artificer14: ['Flash of Genius'],
};
