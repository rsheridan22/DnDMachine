// Made-up names for places. The same random numbers give the same names. No page code.
import type { Random } from './random.ts';

const list = (s: string) => s.split(' ');
const FRONT = list(
  'Ash Oak Thorn Bram Mill Stone Hazel Raven Otter Wren Elder Fen Marl Copper Amber Hollow Wick Bar Hart Lin Moss Grey Salt Briar Cold Dun Fair Gold Heron Kettle Lark Moor North Pell Quill Red Sedge Tarn Under Vale West Yew Dray Corm',
);
const BACK = list(
  'ford bridge wick haven holm ton mere stead gate well field brook cross den hollow hurst ley march moor port reach ridge rest worth fell combe',
);
const A = list(
  'Vel Tar Or Kae Mir Ashe Dru Sel Bre Tho Ny Gal Ira Cor Zan Eld Har Lo Mar Ost Pel Quor Rhu Syl Ul',
);
const B = list('da ra mi the lo ne va ri sha du go li ma re ta ve');
const C = list('ros mar dell neth wyn goth ria lune tar dor vane mere sk thas lia rim gard');
const pick = <T>(rnd: Random, from: T[]): T => from[Math.floor(rnd() * from.length)]!;

/** Gives names that were not given before. */
export class Names {
  private used = new Set<string>();
  constructor(private rnd: Random) {}
  private fresh(make: () => string): string {
    let name = make();
    for (let i = 0; i < 40 && this.used.has(name); i++) name = make();
    this.used.add(name);
    return name;
  }
  town = (): string =>
    this.fresh(() => {
      const [a, b] = [pick(this.rnd, FRONT), pick(this.rnd, BACK)];
      return a.toLowerCase().endsWith(b[0]!) ? a + b.slice(1) : a + b;
    });
  private land = (): string =>
    this.fresh(() => pick(this.rnd, A) + (this.rnd() < 0.5 ? pick(this.rnd, B) : '') + pick(this.rnd, C));
  region(ground: string): string {
    const n = this.land();
    const by: Record<string, string[]> = {
      sea: [`The ${n} Sea`, `${n} Ocean`, `Sea of ${n}`],
      forest: [`${n} Forest`, `The ${n}wood`, `${n} Woods`],
      mountains: [`${n} Mountains`, `The ${n} Peaks`, `${n} Range`],
      desert: [`${n} Desert`, `The ${n} Sands`],
      swamp: [`${n} Marsh`, `The ${n} Fens`],
      tundra: [`The ${n} Wastes`, `${n} Tundra`],
      plains: [`${n}`, `Plains of ${n}`, `The ${n} Downs`],
      hills: [`${n} Hills`],
    };
    return pick(this.rnd, by[ground] ?? [n]);
  }
  continent = (): string => this.land();
  inn = (): string =>
    this.fresh(
      () =>
        `The ${pick(this.rnd, list('Copper Crooked Sleeping Laughing Silver Merry Lucky Blue Dancing Old Golden Wandering Tipsy Rusty'))} ${pick(this.rnd, list('Kettle Badger Lantern Griffin Anchor Barrel Fox Goose Crown Owl Wheel Pike Stag Boot'))}`,
    );
}
