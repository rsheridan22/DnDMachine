import {
  SRD,
  AB,
  SK,
  GEAR,
  crT,
  mod,
  STD,
  CL,
  SUBX,
  INF,
  MC,
  T,
  SPE,
  BG,
  FT as FEATS,
  INV,
  META,
  LAND,
  ALWAYS,
  CLASSAP,
  ASI,
  pkg,
  opt,
  ABN,
  SKA,
  SPELL as SPELLS,
  BEAST,
  spT,
  sg,
  COST,
} from './tables.js';
import { ActiveEffects, describeEffect } from '../effects.ts';
import { spellLine } from '../homebrew.ts';
// Work out everything about a character, and tidy picks that no longer apply.
// `offered` is homebrew this character could choose. What is chosen should then be kept in c.brew: see r.brewed.
export function derive(c, offered = []) {
  const has = c.brew || [],
    brew = [...has, ...offered.filter((o) => !has.some((h) => h.type == o.type && h.name == o.name))];
  // Which feats are chosen shows only at the end, but they can change the numbers at the start.
  const feats = brew.some((b) => b.type == 'feat')
    ? work(structuredClone(c), brew, []).feats.map((f) => f[0])
    : [];
  return work(c, brew, feats);
}
const words = (f) => [f.text, f.effects.map(describeEffect).join('. ')].filter(Boolean).join('\n');
function work(c, brew, chosen) {
  const pickB = (t, n) => brew.find((b) => b.type == t && b.name == n),
    ownFeats = brew.filter((b) => b.type == 'feat'),
    ownSpells = brew.filter((b) => b.type == 'spell');
  const FT = ownFeats.length
    ? {
        ...FEATS,
        ...Object.fromEntries(
          ownFeats.map((b) => [
            b.name,
            [
              b.category,
              [
                b.text,
                ...b.features.map((f) => (f.name == b.name ? '' : f.name + '. ') + words(f)).filter(Boolean),
              ]
                .filter(Boolean)
                .join('\n'),
              ...(b.abilities.length ? [b.abilities] : []),
            ],
          ]),
        ),
      }
    : FEATS;
  const rows = ownSpells.map((s) => [
      s.name,
      s.level,
      s.school,
      s.classes,
      s.time,
      s.range,
      s.components,
      s.duration,
      s.concentration ? 1 : 0,
      s.ritual ? 1 : 0,
      s.damage,
      s.save,
      s.attack,
      spellLine(s),
    ]),
    SPELL = rows.length ? { ...SPELLS, ...Object.fromEntries(rows.map((s) => [s[0], s])) } : SPELLS;
  if (!CL[c.c2] || c.c2.slice(0, 9) == c.cls.slice(0, 9) || c.lvl > 19) {
    c.c2 = '';
    c.own2 = '';
  } else c.l2 = Math.max(1, Math.min(c.l2, 20 - c.lvl));
  const mk = (k, L, own, x) => {
    const C = CL[k],
      cs = SRD.cs[k] || {};
    if (L < 3) own = '';
    const H = brew.find((b) => b.type == 'subclass' && b.cls == k && b.name == own);
    return {
      k,
      L,
      C,
      own,
      x,
      at: (t, d = 0) => (cs[t] ? cs[t][L - 1] : d),
      sub: L >= 3 && !own && !!C.sub,
      name: L >= 3 ? own || C.sub : '',
      X: (k == 'artificer14' && !H && SUBX[own]) || null,
      ...(H ? { H } : {}),
    };
  };
  const CS = [mk(c.cls, c.lvl, c.own, '')];
  if (c.c2) CS.push(mk(c.c2, c.l2, c.own2, '_2'));
  const k = c.cls,
    C = CL[k],
    TL = CS.reduce((a, z) => a + z.L, 0),
    L = TL,
    lv_ = (n) => CS.find((z) => z.k == n)?.L || 0,
    subOf = (n) => !!CS.find((z) => z.k == n)?.sub,
    groups = [],
    r = { C, L, CS, groups };
  r.sub = CS.map((z) => z.name)
    .filter(Boolean)
    .join(' and ');
  function C_(z) {
    return z.C.cast || z.H.cast;
  }
  const S =
    c.sp == 'Custom'
      ? {
          sp: +c.cs.speed || 30,
          dv: +c.cs.dv || 0,
          tr: [T('Your traits', c.cs.tr || '')],
          sz: ['Medium', 'Small'],
          d: '',
        }
      : SPE[c.sp] || null;
  const B = BG[c.bg] || null,
    lin = (S && S.l && S.l[c.lin]) || null;
  if (S && S.l && c.lin && !lin) c.lin = '';
  const tinker = Math.max(lv_('artificer'), lv_('artificer14')),
    mx = new ActiveEffects(c.carried || [], L, tinker >= 18 ? 6 : tinker >= 14 ? 5 : tinker >= 10 ? 4 : 3);
  for (const z of CS)
    for (const f of z.H?.features || [])
      if (f.level <= z.L)
        mx.features.push({ name: f.name, source: z.own, feature: f, cast: C_(z), lv: f.level, k: z.k });
  for (const n of new Set(chosen)) {
    const H = pickB('feat', n);
    for (const f of H?.features || [])
      if (f.level <= L) mx.features.push({ name: f.name, source: n, feature: f, cast: H.cast });
  }
  if (mx.features.length) r.traits = mx.features;
  // Not part of the saved or compared results.
  Object.defineProperties(r, { FT: { value: FT }, SPELL: { value: SPELL } });
  r.pb = 2 + Math.floor((L - 1) / 4) + mx.sum('pb');
  mx.pb = r.pb;
  r.S = S;
  r.lin = lin;
  const pick = (id, step, label, n, opts, help) => {
    if (n <= 0) {
      delete c.p[id];
      return [];
    }
    const ok = new Set(opts.filter((o) => !o.no).map((o) => o.v));
    const v = (c.p[id] || []).filter((x, i, a) => ok.has(x) && a.indexOf(x) == i).slice(0, n);
    c.p[id] = v;
    groups.push({ id, step, label, n: Math.min(n, ok.size), opts, help, v });
    return v;
  };
  // origin
  let bab = B ? B.ab : [],
    bft = B ? B.ft : '',
    skills = new Map(),
    tools = new Map();
  const add = (x, w) => {
    for (const s of x) if (!skills.has(s)) skills.set(s, w);
  };
  const trained = (kind) =>
    [...mx.all()]
      .filter(({ e }) => e.kind == 'proficiency' && e.in.startsWith(kind + ':'))
      .map(({ e, from }) => ({ n: e.in.slice(kind.length + 1), x: e.expertise, from: from.name }));
  for (const t of trained('skill')) if (SK.includes(t.n)) add([t.n], t.from);
  for (const t of trained('tool')) tools.set(t.n, t.from);
  const skO = (list, why) =>
    list.map((s) => opt(s, ABN[SKA[s]], skills.has(s) ? { no: 'Already proficient' } : {}));
  if (c.bg == 'Custom') {
    bab = pick(
      'cba',
      'origin',
      'Background abilities',
      3,
      AB.map((a) => opt(a, '', { l: ABN[a] })),
    );
    add(pick('cbs', 'origin', 'Background skills', 2, skO(SK)), 'Background');
    bft =
      pick(
        'cbf',
        'origin',
        'Background feat',
        1,
        Object.keys(FT)
          .filter((f) => FT[f][0] == 'o')
          .map((f) => opt(f, FT[f][1])),
      )[0] || '';
  } else if (B) add(B.sk, 'Background');
  if (B && B.tl) tools.set(B.tl, 'Background');
  if (c.bg == 'Custom' && c.cb.tool) tools.set(c.cb.tool, 'Background');
  if (B && B.tk)
    for (const t of pick(
      'bgt',
      'origin',
      'Gaming set',
      1,
      SRD.gear.filter((g) => g.k == B.tk).map((g) => opt(g.n)),
    ))
      tools.set(t, 'Background');
  let hft = '';
  if (c.sp == 'Human') {
    add(pick('hs', 'origin', 'Skillful: extra skill', 1, skO(SK)), 'Human');
    hft =
      pick(
        'hf',
        'origin',
        'Versatile: origin feat',
        1,
        Object.keys(FT)
          .filter((f) => FT[f][0] == 'o')
          .map((f) =>
            opt(
              f,
              FT[f][1],
              f == bft && !/^(Magic Initiate|Skilled)$/.test(f) ? { no: 'Already have it' } : {},
            ),
          ),
      )[0] || '';
  }
  if (c.sp == 'Elf')
    add(pick('es', 'origin', 'Keen Senses', 1, skO(['Insight', 'Perception', 'Survival'])), 'Elf');
  // boosts
  if (!bab.includes(c.b2)) c.b2 = '';
  if (!bab.includes(c.b1) || c.b1 == c.b2) c.b1 = '';
  r.bab = bab;
  const boost = {};
  if (c.bm == '111') for (const a of bab) boost[a] = 1;
  else if (bab.length == 3) {
    {
      if (c.b2) boost[c.b2] = 2;
      if (c.b1) boost[c.b1] = 1;
    }
  }
  const ab = {};
  for (const a of AB) ab[a] = Math.min(20, (+c.base[a] || 0) + (boost[a] || 0));
  r.boost = boost;
  // advancement
  const lv = CS.flatMap((z) => ASI(z.k, z.L).map((l) => (z.x ? 'b' : '') + l));
  r.epic = (x) => /19/.test(x) && CS[x[0] == 'b' ? 1 : 0].k != 'artificer14';
  r.advn = (x) =>
    x[0] == 'b' ? CS[1].C.n + ' level ' + x.slice(1) : (CS[1] ? C.n + ' level ' : 'Level ') + x;
  for (const x in c.adv) if (!lv.includes(x)) delete c.adv[x];
  r.fsOK = CS.some((z) => z.k == 'fighter' || (/paladin|ranger/.test(z.k) && z.L >= 2));
  r.adv = lv;
  const feats = [];
  if (bft) feats.push([bft, 'Background']);
  if (hft) feats.push([hft, 'Human']);
  for (const x of lv) {
    const v = c.adv[x] || (c.adv[x] = { f: '', a: '', b: '' });
    if (!v.f) continue;
    const f = FT[v.f];
    if (
      !f ||
      (f[0] == 'f' && !r.fsOK) ||
      (!/^(Ability Score Improvement|Magic Initiate|Skilled)$/.test(v.f) && feats.some((g) => g[0] == v.f))
    ) {
      v.f = '';
      continue;
    }
    if (f[0] == 'b' && !r.epic(x)) {
      v.f = '';
      continue;
    }
    const cap = r.epic(x) ? 30 : 20,
      up = (a, n) => {
        if (a && ab[a] < cap) ab[a] = Math.min(cap, ab[a] + n);
      };
    if (v.f == 'Ability Score Improvement') {
      up(v.a, 1);
      up(v.b, 1);
    } else if (f[2]) {
      if (!f[2].includes(v.a)) v.a = '';
      up(v.a, 1);
    }
    feats.push([v.f, r.advn(x)]);
  }
  if (lv_('barbarian') == 20)
    for (const a of ['str', 'con']) ab[a] = Math.min(25, Math.max(ab[a], ab[a] + 4));
  if (lv_('monk') == 20) for (const a of ['dex', 'wis']) ab[a] = Math.min(25, Math.max(ab[a], ab[a] + 4));
  const born = { ...ab }; // scores without items: multiclassing looks at these
  for (const a of AB) ab[a] = mx.score(a, ab[a]);
  r.ab = ab;
  const m = (r.m = {});
  for (const a of AB) m[a] = c.base[a] ? mod(ab[a]) : 0;
  mx.mods = m;
  // skills & class choices
  r.exp = new Set(
    trained('skill')
      .filter((t) => t.x && SK.includes(t.n))
      .map((t) => t.n),
  );
  r.mas = [];
  r.opts = [];
  const arm = new Set(),
    wes = new Set(),
    orders = [],
    styles = [];
  for (const t of trained('armor')) arm.add(t.n);
  for (const t of trained('weapon')) wes.add(t.n);
  for (const z of CS) {
    const { k, L, C, at, sub, x: sx } = z;
    const cl = C.sk[1] == '*' ? SK : C.sk[1].split(',');
    add(pick('sk' + sx, 'skills', C.n + ' skills', sx ? MC[k][2] : C.sk[0], skO(cl)), C.n);
    if (k == 'barbarian' && L >= 3) add(pick('pk' + sx, 'skills', 'Primal Knowledge', 1, skO(cl)), C.n);
    if (k == 'bard' && sub) add(pick('lore' + sx, 'skills', 'Lore: bonus proficiencies', 3, skO(SK)), 'Lore');
    const ex =
      k == 'bard'
        ? L >= 9
          ? 4
          : L >= 2
            ? 2
            : 0
        : k == 'rogue'
          ? L >= 6
            ? 4
            : 2
          : k == 'ranger'
            ? L >= 9
              ? 3
              : L >= 2
                ? 1
                : 0
            : 0;
    let exp = pick(
      'ex' + sx,
      'skills',
      'Expertise',
      ex,
      [...skills.keys()].filter((s) => !r.exp.has(s)).map((s) => opt(s, skills.get(s))),
      'Doubles your proficiency bonus.',
    );
    if (k == 'wizard' && L >= 2)
      exp = pick(
        'sch' + sx,
        'skills',
        'Scholar expertise',
        1,
        ['Arcana', 'History', 'Investigation', 'Medicine', 'Nature', 'Religion']
          .filter((s) => skills.has(s) && !r.exp.has(s))
          .map((s) => opt(s)),
      );
    exp.forEach((e) => r.exp.add(e));
    for (const t of sx ? MC[k][3] : C.tools || []) tools.set(t, C.n);
    if (sx ? MC[k][5] : C.tool) {
      const ks = (sx ? MC[k][5] : C.tool[1]).split(',');
      for (const t of pick(
        'tl' + sx,
        'skills',
        'Tools and instruments',
        sx ? 1 : C.tool[0],
        SRD.gear.filter((g) => ks.includes(g.k)).map((g) => opt(g.n)),
      ))
        tools.set(t, C.n);
    }
    const order =
      k == 'cleric'
        ? pick('or' + sx, 'skills', 'Divine Order', 1, [
            opt('Protector', 'Martial weapons and heavy armour'),
            opt('Thaumaturge', 'Extra cantrip; Wisdom boosts Arcana and Religion'),
          ])[0]
        : k == 'druid'
          ? pick('or' + sx, 'skills', 'Primal Order', 1, [
              opt('Magician', 'Extra cantrip; Wisdom boosts Arcana and Nature'),
              opt('Warden', 'Martial weapons and medium armour'),
            ])[0]
          : '';
    for (const t of (sx ? MC[k][0] : C.ar).split(',')) if (t) arm.add(t);
    let w = sx ? (MC[k][1] ? 'all' : '') : C.we;
    if (order == 'Protector') {
      arm.add('heavy');
      w = 'all';
    }
    if (order == 'Warden') {
      arm.add('medium');
      w = 'all';
    }
    if (w) wes.add(w);
    z.order = order;
    if (order) orders.push(order);
    const FS = Object.keys(FT)
      .filter((f) => FT[f][0] == 'f')
      .map((f) => opt(f, FT[f][1]));
    let sty = [];
    if (k == 'fighter' || ((k == 'paladin' || k == 'ranger') && L >= 2))
      sty = pick('fs' + sx, 'skills', 'Fighting Style', k == 'fighter' && sub && L >= 7 ? 2 : 1, [
        ...FS,
        ...(k == 'paladin'
          ? [opt('Blessed Warrior', 'Two Cleric cantrips')]
          : k == 'ranger'
            ? [opt('Druidic Warrior', 'Two Druid cantrips')]
            : []),
      ]);
    for (const s of sty) if (FT[s]) feats.push([s, 'Fighting Style']);
    styles.push(...sty);
    z.sty = sty;
    if (at('weapon_mastery'))
      r.mas.push(
        ...pick(
          'wm' + sx,
          'skills',
          'Weapon mastery',
          at('weapon_mastery'),
          SRD.gear
            .filter(
              (g) =>
                g.c == 'Weapon' &&
                (w == 'all' || !g.m || (w == 'fl' && /Light|Finesse/.test(g.p))) &&
                !(k == 'barbarian' && g.r),
            )
            .map((g) => opt(g.n, g.x + ' · ' + g.d)),
          'Each weapon you pick unlocks its mastery property.',
        ),
      );
    if (order)
      r.opts.push([order, groups.find((g) => g.id == 'or' + sx).opts.find((o) => o.v == order).note]);
    if (k == 'warlock') {
      const had = c.p['inv' + sx] || [];
      for (const v of pick(
        'inv' + sx,
        'skills',
        'Eldritch Invocations',
        at('eldritch_invocations'),
        INV.map((i) =>
          opt(
            i[0],
            i[2],
            L < i[1] ? { no: 'Level ' + i[1] } : i[3] && !had.includes(i[3]) ? { no: 'Needs ' + i[3] } : {},
          ),
        ),
      ))
        r.opts.push([v, INV.find((i) => i[0] == v)[2]]);
    }
    if (k == 'sorcerer' && L >= 2)
      for (const v of pick(
        'mm' + sx,
        'skills',
        'Metamagic',
        L >= 17 ? 6 : L >= 10 ? 4 : 2,
        META.map((x) => opt(...x)),
      ))
        r.opts.push([v, META.find((i) => i[0] == v)[1]]);
    if (k == 'ranger' && sub)
      pick('hp' + sx, 'skills', 'Hunter’s Prey', 1, [
        opt('Colossus Slayer', 'Extra d8 against wounded foes'),
        opt('Horde Breaker', 'Extra attack on a neighbour'),
      ]).forEach((v) => r.opts.push([v, 'Hunter’s Prey']));
    if ((k == 'druid' && L >= 7) || (k == 'cleric' && L >= 7))
      pick(
        'bs' + sx,
        'skills',
        k == 'druid' ? 'Elemental Fury' : 'Blessed Strikes',
        1,
        k == 'druid'
          ? [
              opt('Potent Spellcasting', 'Add Wisdom to cantrip damage'),
              opt('Primal Strike', 'Extra elemental damage on a hit'),
            ]
          : [
              opt('Divine Strike', 'Extra damage on a weapon hit'),
              opt('Potent Spellcasting', 'Add Wisdom to cantrip damage'),
            ],
      ).forEach((v) => r.opts.push([v, k == 'druid' ? 'Elemental Fury' : 'Blessed Strikes']));
    z.land =
      k == 'druid' && sub
        ? pick(
            'land' + sx,
            'skills',
            'Circle land',
            1,
            Object.keys(LAND).map((l) => opt(l, Object.values(LAND[l]).join(', '))),
          )[0]
        : '';
    if (k == 'druid' && L >= 2) {
      const mx = L >= 8 ? 1 : L >= 4 ? 0.5 : 0.25,
        fly = L >= 8;
      r.wsMax = [crT(mx), fly];
      r.ws = pick(
        'ws' + sx,
        'skills',
        'Wild Shape forms',
        L >= 8 ? 8 : L >= 4 ? 6 : 4,
        SRD.beasts
          .filter((b) => b.cr <= mx && (fly || !b.sp.fly))
          .sort((a, b) => b.cr - a.cr || a.n.localeCompare(b.n))
          .map((b) =>
            opt(
              b.n,
              'AC ' +
                b.ac +
                ' · ' +
                spT(b) +
                (b.at[0]
                  ? ' · ' +
                    b.at
                      .map(
                        (a) =>
                          a.n +
                          ' ' +
                          (a.hit == null ? a.dc : sg(a.hit)) +
                          ', ' +
                          (a.d ? a.d + (a.b ? sg(a.b) : '') : a.b) +
                          (a.x2 ? ' + ' + a.x2[0] + ' ' + a.x2[1].toLowerCase() : ''),
                      )
                      .join('; ')
                  : ''),
              { b },
            ),
          ),
        'Beasts up to challenge rating ' +
          crT(mx) +
          (fly ? ', flying ones included.' : ', without a flying speed until Druid level 8.') +
          ' You can swap one form after each long rest.',
      );
    }
    if (k == 'artificer14' && L >= 2)
      for (const v of pick(
        'inf' + sx,
        'skills',
        'Infusions known',
        at('infusions'),
        INF.map((i) => opt(i[0], i[2], L < i[1] ? { no: 'Level ' + i[1] } : {})),
        'You can have ' +
          at('infused') +
          ' items infused at once. This list is from memory and leaves out some replicated items, so check it against your book.',
      ))
        r.opts.push([v, INF.find((i) => i[0] == v)[2]]);
    if (z.X) {
      const X = z.X;
      if (X.ar) arm.add(X.ar);
      if (X.we) wes.add(X.we);
      if (tools.has(X.tl)) {
        for (const t of pick(
          'st' + sx,
          'skills',
          z.own + ' tools',
          1,
          SRD.gear
            .filter((g) => g.k == 'art')
            .map((g) => opt(g.n, '', tools.has(g.n) ? { no: 'Already have it' } : {})),
          'You already have ' + X.tl + ', so choose another.',
        ))
          tools.set(t, z.own);
      } else tools.set(X.tl, z.own);
      if (z.own == 'Armorer')
        z.model = pick('am' + sx, 'skills', 'Armor model', 1, [
          opt('Guardian', 'Thunder gauntlets and temporary HP'),
          opt('Infiltrator', 'Lightning launcher, faster and quieter'),
        ])[0];
    }
    if (k == 'artificer' && L >= 2)
      for (const v of pick(
        'plan' + sx,
        'skills',
        'Magic item plans',
        at('plans'),
        SRD.magic
          .filter((m) => /^(Common|Uncommon)/.test(m[2]) || (L >= 14 && m[2] == 'Rare'))
          .map((m) => opt(m[0], m[1] + ' · ' + m[2])),
        'Pick the plans your book allows at your level; this list is every low-rarity item in the free rules.',
      ))
        r.opts.push(['Plan: ' + v, 'You can make this item.']);
  }
  const nsk = feats.filter((f) => f[0] == 'Skilled').length * 3;
  add(pick('skl', 'skills', 'Skilled feat', nsk, skO(SK)), 'Skilled');
  r.skills = skills;
  r.tools = tools;
  r.arm = arm;
  r.feats = feats;
  const prof = (g) =>
    [...wes].some(
      (we) =>
        we == 'all' ||
        !g.m ||
        (we == 'light' && g.p.includes('Light') && !g.r) ||
        (we == 'fl' && (g.p.includes('Light') || g.p.includes('Finesse'))),
    );
  r.prof = prof;
  r.weText = {
    all: 'Simple and martial weapons',
    simple: 'Simple weapons',
    light: 'Simple weapons, light martial melee weapons',
    fl: 'Simple weapons, martial weapons with Finesse or Light',
  }[['all', 'fl', 'light', 'simple'].find((w) => wes.has(w))];
  const nl = 2 + (lv_('rogue') ? 1 : 0) + (lv_('ranger') >= 2 ? 2 : 0);
  r.langs = [
    'Common',
    ...pick(
      'lg',
      'skills',
      'Languages',
      nl,
      SRD.langs
        .filter((l) => l[0] != 'Common' && !/Druidic|Cant/.test(l[0]))
        .map((l) => opt(l[0], l[1] ? 'Rare: ask your DM' : '')),
    ),
    ...(lv_('druid') ? ['Druidic'] : []),
    ...(lv_('rogue') ? ['Thieves’ Cant'] : []),
  ];
  for (const t of trained('lang')) if (!r.langs.includes(t.n)) r.langs.push(t.n);
  // spells
  const known = (r.known = new Map()),
    ks = (n, src, x) => {
      if (SPELL[n] && !known.has(n)) known.set(n, { src, ...x });
    };
  const sO = (f) =>
    (rows.length ? [...SRD.spells, ...rows] : SRD.spells).filter(f).map((s) => opt(s[0], s[13], { s }));
  const kind = (z) => (z.C.pact ? 'pact' : z.C.half ? 'half' : 'full'),
    cast = CS.filter((z) => z.C.cast),
    nc = cast.filter((z) => !z.C.pact);
  for (const z of cast) {
    z.tab = SRD.slots[kind(z)][z.L - 1];
    z.mx = z.tab.reduce((a, n, i) => (n ? i + 1 : a), 0);
  }
  const cl_ = nc.reduce((a, z) => a + (z.C.half ? Math.ceil(z.L / 2) : z.L), 0); // shared caster level
  r.slots = nc.length > 1 ? SRD.slots.full[cl_ - 1] : nc[0]?.tab || null;
  r.cl = nc.length > 1 ? cl_ : 0;
  r.pact = cast.find((z) => z.C.pact)?.tab || null;
  const sa = mx.sum('spellAttack'),
    sd = mx.sum('spellDc');
  r.casts = cast.map((z) => ({
    n: z.C.n,
    a: z.C.cast,
    mx: z.mx,
    dc: 8 + r.pb + m[z.C.cast] + sd,
    atk: r.pb + m[z.C.cast] + sa,
  }));
  for (const z of CS)
    if (z.H && !z.C.cast && z.H.cast)
      r.casts.push({
        n: z.own,
        a: z.H.cast,
        mx: 0,
        dc: 8 + r.pb + m[z.H.cast] + sd,
        atk: r.pb + m[z.H.cast] + sa,
      });
  const tbl = (t, src, L, ca) => {
    for (const l in t || {}) if (L >= l) for (const s of t[l].split(',')) ks(s, src, { al: 1, ca });
  };
  for (const z of CS) {
    tbl(CLASSAP[z.k], z.C.n, z.L, z.C.cast);
    if (z.X) tbl(z.X.sp, z.own, z.L, 'int');
    for (const s of z.H?.spells || [])
      if (z.L >= s.level) {
        if (SPELL[s.spell]) ks(s.spell, z.own, { al: 1, ca: C_(z) });
        else r.opts.push(['Also prepared: ' + s.spell, 'Not in the free rules; look it up in your book.']);
      }
    if (z.sub) tbl(ALWAYS[z.k], z.C.sub, z.L, z.C.cast);
    if (z.land) tbl(LAND[z.land], z.land + ' land', z.L, z.C.cast);
  }
  for (const f of mx.features)
    for (const e of f.feature.effects) if (e.kind == 'spell') ks(e.spell, f.name, { al: 1, ca: f.cast });
  if (S && S.c0) S.c0.forEach((s) => ks(s, c.sp, { al: 1 }));
  const la =
    lin && lin.s
      ? pick(
          'la',
          'origin',
          c.lin + ' spellcasting ability',
          1,
          ['int', 'wis', 'cha'].map((a) => opt(a, sg(m[a]), { l: ABN[a] })),
          'Used for the spells your ' + S.ln.toLowerCase() + ' gives you.',
        )[0]
      : '';
  r.lc = la ? { n: c.lin, a: la, dc: 8 + r.pb + m[la] + sd, atk: r.pb + m[la] + sa } : null;
  if (lin) {
    (lin.s || []).forEach((s, i) => {
      if (lin.c0 || L >= [1, 3, 5][i]) ks(s, c.lin, { al: 1, ca: la });
    });
    (lin.ap || []).forEach((s) => ks(s, c.lin, { al: 1 }));
  }
  const sp = (id, label, n, f, src, help, ca) =>
    pick(
      id,
      'spells',
      label,
      n,
      sO((s) => f(s)).map((o) => (known.has(o.v) ? { ...o, no: 'Already have it' } : o)),
      help,
    ).forEach((s) => ks(s, src, { ca }));
  for (const z of CS) {
    const { k, L, C, at, sub, mx, x: sx } = z,
      two = C.n + ' ',
      sp_ = (id, l, n, f, src, help) => sp(id + sx, l, n, f, src, help, C.cast);
    if (C.cast) {
      const inl = (l) => (s) => s[3].includes(l),
        base = inl(k);
      sp_(
        'ct',
        two + 'cantrips',
        at('cantrips_known') + (/Thaum|Magician/.test(z.order) ? 1 : 0),
        (s) => !s[1] && base(s),
        C.n,
      );
      if (k == 'wizard') {
        const n = 4 + 2 * L,
          book = pick(
            'sb' + sx,
            'spells',
            'Spellbook',
            n,
            sO((s) => s[1] && s[1] <= mx && base(s)),
            'You start with six spells and add two per level.',
          );
        sp_(
          'pr',
          two + 'spells prepared today',
          at('prepared_spells'),
          (s) => book.includes(s[0]),
          C.n,
          'Chosen from your spellbook. You can change these after a long rest.',
        );
      } else
        sp_(
          'pr',
          two + 'prepared spells',
          k == 'artificer14' ? Math.max(1, m.int + Math.floor(L / 2)) : at('prepared_spells'),
          (s) =>
            s[1] &&
            s[1] <= mx &&
            (base(s) ||
              (k == 'bard' && L >= 10 && ['cleric', 'druid', 'wizard'].some((l) => s[3].includes(l)))),
          C.n,
        );
      if (k == 'bard' && sub && L >= 6)
        sp_(
          'md',
          'Magical Discoveries',
          2,
          (s) => s[1] <= mx && ['cleric', 'druid', 'wizard'].some((l) => s[3].includes(l)),
          'Lore',
        );
      if (k == 'warlock')
        for (const [l, x] of [
          [11, 6],
          [13, 7],
          [15, 8],
          [17, 9],
        ])
          if (L >= l) sp_('ar' + x, 'Mystic Arcanum, level ' + x, 1, (s) => s[1] == x && base(s), 'Arcanum');
    }
    if (z.sty.includes('Blessed Warrior'))
      sp_('fc', 'Blessed Warrior cantrips', 2, (s) => !s[1] && s[3].includes('cleric'), 'Fighting Style');
    if (z.sty.includes('Druidic Warrior'))
      sp_('fc', 'Druidic Warrior cantrips', 2, (s) => !s[1] && s[3].includes('druid'), 'Fighting Style');
  }
  for (const [f, w] of [
    [bft, 'b'],
    [hft, 'h'],
  ])
    if (f == 'Magic Initiate') {
      let l = w == 'b' && B.ml;
      if (!l)
        l = pick(
          'ml' + w,
          'spells',
          'Magic Initiate list',
          1,
          ['cleric', 'druid', 'wizard'].map((x) => opt(x, '', { l: CL[x].n })),
        )[0];
      if (l) {
        sp(
          'm0' + w,
          'Magic Initiate cantrips (' + CL[l].n + ')',
          2,
          (s) => !s[1] && s[3].includes(l),
          'Magic Initiate',
        );
        sp(
          'm1' + w,
          'Magic Initiate spell (' + CL[l].n + ')',
          1,
          (s) => s[1] == 1 && s[3].includes(l),
          'Magic Initiate',
          'One free casting per long rest.',
        );
      }
    }
  const live = new Set(groups.map((g) => g.id));
  for (const id in c.p) if (!live.has(id)) delete c.p[id];
  const top = r.casts.slice().sort((a, b) => b.dc - a.dc)[0];
  if (top || r.lc) {
    r.dc = (top || r.lc).dc;
    r.atk = (top || r.lc).atk;
  }
  // gear
  const inv = (r.inv = []);
  const put = (n, q, x) => {
    const e = inv.find((i) => i.n == n && !i.own && !x);
    e ? (e.q += q) : inv.push({ n, q, ...x });
  };
  if (c.pk >= C.pk.length) c.pk = 0;
  const P = C.pk[c.pk];
  for (const [n, q] of pkg(P)) put(n, q);
  let gold = P[1];
  if (B) {
    if (c.bg == 'Custom') c.bpk = 1;
    const bp = c.bpk ? ['', 50] : B.pk;
    for (const [n, q] of pkg(bp)) put(n, q);
    gold += bp[1];
  }
  c.items.forEach((i, ix) => {
    put(i.n, i.q, { own: 1, ix, b: i.b || 0, free: i.free });
    if (!i.free) gold -= (GEAR[i.n]?.gp || 0) * i.q;
  });
  // Magic weapons and armour sit in the pack as the ordinary item they are.
  for (const a of mx.items) if (a.base) inv.push({ n: a.base, q: 1, mg: a });
  r.gold = Math.round((gold + (+c.gp || 0)) * 100) / 100;
  r.wt = Math.round(inv.reduce((a, i) => a + (GEAR[i.n]?.w || 0) * i.q, 0) * 10) / 10;
  r.cap = ab.str * 15;
  const has = (n) => inv.find((i) => i.n == n && !i.mg),
    best = (n) => Math.max(0, ...inv.filter((i) => i.n == n && !i.mg).map((i) => i.b || 0));
  r.armors = [
    ...new Set(
      inv
        .filter((i) => !i.mg)
        .map((i) => i.n)
        .filter((n) => GEAR[n]?.a && GEAR[n].a != 'shield'),
    ),
  ];
  r.hasShield = !!has('Shield');
  if (c.armor != 'none' && !r.armors.includes(c.armor)) c.armor = '';
  const auto = r.armors.filter((n) => arm.has(GEAR[n].a)).sort((x, y) => acOf(y) - acOf(x))[0] || '';
  function acOf(n) {
    const g = GEAR[n];
    return g.ac + best(n) + (g.a == 'heavy' ? 0 : g.a == 'medium' ? Math.min(2, m.dex) : m.dex);
  }
  // Magic armour in use goes before ordinary armour, best first.
  const own = (e) =>
      e.live
        ? e.item.effects.reduce((a, x) => a + (x.kind == 'bonus' && x.to == 'ac' ? mx.worth(x.value) : 0), 0)
        : 0,
    plainAC = (n) => acOf(n) - best(n),
    worn = inv.filter((i) => i.mg?.entry.worn && GEAR[i.n].a).map((i) => i.mg),
    ma_ = worn
      .filter((e) => e.item.type != 'Shield')
      .sort((a, b) => plainAC(b.base) + own(b) - plainAC(a.base) - own(a)),
    ms_ = worn.filter((e) => e.item.type == 'Shield').sort((a, b) => own(b) - own(a)),
    suit = ma_[0],
    guard = ms_[0];
  // Only one suit and one shield count, so the others stop working.
  for (const e of [...ma_.slice(1), ...ms_.slice(1)]) {
    if (e.live) mx.idle.push({ name: e.name, why: 'You can use only one at a time', at: e.at });
    e.live = false;
  }
  const wear = suit ? suit.base : c.armor == 'none' ? '' : c.armor || auto,
    A = GEAR[wear],
    sh = !!guard || (r.hasShield && c.shield != 2);
  mx.now = { armor: !!A, shield: sh };
  r.wear = wear;
  r.sh = sh;
  r.warn = [];
  let ac = 10 + m.dex,
    how = '10 + Dex';
  if (A) {
    ac = suit ? plainAC(wear) : acOf(wear);
    how = suit ? suit.name : wear;
    if (feats.some((f) => f[0] == 'Defense')) {
      ac++;
      how += ' + Defense';
    }
    if (!arm.has(A.a))
      r.warn.push(
        'Not trained in ' +
          A.a +
          ' armour: disadvantage on Strength and Dexterity rolls, and no spellcasting.',
      );
  } else {
    const t = (v, h) => {
      if (v > ac) {
        ac = v;
        how = h;
      }
    };
    if ((lv_('barbarian') && c.c2 != 'barbarian') || (c.c2 == 'barbarian' && k != 'monk'))
      t(10 + m.dex + m.con, '10 + Dex + Con');
    if (lv_('monk') && !sh && !(c.c2 == 'monk' && k == 'barbarian')) t(10 + m.dex + m.wis, '10 + Dex + Wis');
    if (subOf('sorcerer')) t(10 + m.dex + m.cha, '10 + Dex + Cha');
    for (const { e, from } of mx.all())
      if (e.kind == 'acBase')
        t(e.value + m.dex, e.value + ' + Dex (' + (from.item ? 'magic item' : from.name) + ')');
  }
  if (sh) {
    if (arm.has('shield')) {
      ac += 2 + (guard ? 0 : best('Shield'));
      how += guard ? ' + ' + guard.name : ' + shield';
    } else r.warn.push('Not trained with shields: no AC bonus.');
  }
  const mac = mx.sum('ac');
  if (mac) {
    ac += mac;
    how += ' ' + sg(mac) + ' from ' + mx.source('ac');
  }
  if (+c.acx) {
    ac += +c.acx;
    how += ' ' + sg(+c.acx);
  }
  r.ac = ac;
  r.how = how;
  let spd = (lin && lin.sp) || (S ? S.sp : 30);
  const hv = A && A.a == 'heavy';
  if (lv_('barbarian') >= 5 && !hv) spd += 10;
  if (lv_('ranger') >= 6 && !hv) spd += 10;
  const mz = CS.find((z) => z.k == 'monk');
  if (mz && !A && !sh) spd += mz.at('unarmored_movement_bonus');
  if (CS.some((z) => z.model == 'Infiltrator') && A) spd += 5;
  if (hv && ab.str < A.st && !CS.some((z) => z.X && z.own == 'Armorer')) {
    spd -= 10;
    r.warn.push(wear + ' needs Strength ' + A.st + ': speed reduced by 10 ft.');
  }
  for (const e of mx.of('speedAtLeast')) spd = Math.max(spd, e.feet);
  r.spd = spd += mx.sum('speed');
  if (r.gold < 0) r.warn.push('You have spent more gold than you have.');
  if (r.wt > r.cap && c.base.str) r.warn.push('You are carrying more than ' + r.cap + ' lb.');
  r.dv = (lin && lin.dv) || (S && S.dv) || 0;
  for (const e of mx.of('darkvision')) r.dv = r.dv && e.extend ? r.dv + e.extend : Math.max(r.dv, e.feet);
  r.rs = [S && S.rs, lin && lin.rs].filter(Boolean);
  for (const e of mx.of('resist')) if (!r.rs.includes(e.damage)) r.rs.push(e.damage);
  // numbers
  r.hp = Math.max(
    L,
    C.hd +
      m.con +
      CS.reduce((a, z, i) => a + (z.L - (i ? 0 : 1)) * Math.max(1, z.C.hd / 2 + 1 + m.con), 0) +
      (c.sp == 'Dwarf' ? L : 0) +
      (subOf('sorcerer') ? lv_('sorcerer') : 0),
  );
  r.hp += mx.sum('hp');
  r.hdt = CS.map((z) => z.L + 'd' + z.C.hd).join(' + ');
  const jack = lv_('bard') >= 2 ? Math.floor(r.pb / 2) : 0,
    alert = feats.some((f) => f[0] == 'Alert');
  const chk = mx.sum('checks');
  r.init = m.dex + (alert ? r.pb : 0) + mx.sum('initiative') + chk;
  r.sk = {};
  for (const s of SK) r.sk[s] = m[SKA[s]] + (r.exp.has(s) ? 2 * r.pb : skills.has(s) ? r.pb : jack);
  if (orders.includes('Thaumaturge')) for (const s of ['Arcana', 'Religion']) r.sk[s] += Math.max(1, m.wis);
  if (orders.includes('Magician')) for (const s of ['Arcana', 'Nature']) r.sk[s] += Math.max(1, m.wis);
  for (const s of SK) r.sk[s] += chk + mx.sum('skill:' + s);
  const aura = lv_('paladin') >= 6 ? Math.max(1, m.cha) : 0,
    ps = new Set(C.sv);
  if (lv_('monk') >= 14) AB.forEach((a) => ps.add(a));
  if (lv_('rogue') >= 15) {
    ps.add('wis');
    ps.add('cha');
  }
  for (const t of trained('save')) ps.add(t.n);
  r.ps = ps;
  r.sv = {};
  for (const a of AB) r.sv[a] = m[a] + (ps.has(a) ? r.pb : 0) + aura + mx.sum('saves') + mx.sum('save:' + a);
  r.pp = 10 + r.sk.Perception;
  // attacks
  const md = mz ? mz.at('martial_arts_die') : 0,
    ma = md && !A && !sh;
  r.at = [];
  // Extra damage from a feature goes with every weapon and unarmed strike.
  const plus = (t) =>
    mx.features.flatMap((f) =>
      f.feature.effects
        .filter((e) => e.kind == 'extraDamage')
        .map((e) => ({ dice: e.dice, type: e.damage == 'weapon' ? t : e.damage, when: e.when })),
    );
  const seen = new Set();
  for (const i of inv) {
    const g = GEAR[i.n];
    if (!g || g.c != 'Weapon' || (i.mg ? !i.mg.entry.worn : seen.has(i.n + i.b))) continue;
    if (!i.mg) seen.add(i.n + i.b);
    const fx = i.mg?.live ? i.mg.item.effects : [],
      as = fx.find((e) => e.kind == 'weapon');
    const mk = ma && !g.r && (!g.m || g.p.includes('Light')),
      fin = g.p.includes('Finesse') || mk || as?.finesse,
      b = i.b || 0,
      a0 = g.r ? m.dex : fin ? Math.max(m.str, m.dex) : m.str,
      ha = mx.weapon('attack', i.n, i.mg),
      da = mx.weapon('damage', i.n, i.mg),
      a = (b || i.mg?.live) && CS.some((z) => z.X && z.own == 'Battle Smith') ? Math.max(a0, m.int) : a0;
    let d = g.d;
    if (mk && md > +(d.split('d')[1] || 0)) d = '1d' + md;
    const more = fx
      .filter((e) => e.kind == 'extraDamage')
      .map((e) => ({
        dice: e.dice,
        type: e.damage == 'weapon' ? as?.damage || g.t : e.damage,
        when: e.when,
      }))
      .concat(plus(as?.damage || g.t));
    r.at.push({
      n: i.mg ? i.mg.name : i.n + (b ? ' +' + b : ''),
      hit: a + (prof(g) ? r.pb : 0) + b + (g.r && feats.some((f) => f[0] == 'Archery') ? 2 : 0) + ha,
      d,
      b: a + b + da,
      v: g.v && !sh ? g.v : '',
      t: as?.damage || g.t,
      rg: g.rg || (g.p.includes('Reach') ? 'reach 10' : 'melee'),
      p: g.p.filter((x) => x != 'Range' && x != 'Ammunition').join(', '),
      x: r.mas.includes(i.n) ? g.x : '',
      ...(i.mg ? { base: i.n } : {}),
      ...(more.length ? { more } : {}),
    });
  }
  const ua = ma ? Math.max(m.dex, m.str) : m.str;
  r.at.push({
    n: 'Unarmed strike',
    hit: ua + r.pb + mx.weapon('attack', 'Unarmed strike'),
    d: ma ? '1d' + md : '',
    b: (ma ? ua : 1 + ua) + mx.weapon('damage', 'Unarmed strike'),
    t: 'Bludgeoning',
    rg: 'melee',
    p: '',
    v: '',
    x: '',
    ...(plus('').length ? { more: plus('Bludgeoning') } : {}),
  });
  for (const [s, kx] of known) {
    const q = SPELL[s],
      ka = kx.ca ? r.pb + m[kx.ca] + sa : r.atk;
    if (q[1] == 0 && (top || kx.ca) && (q[12] || q[11]) && q[10]) {
      const x = q[10].match(/^(\d*)d(\d+)(.*)/);
      if (!x) continue;
      const n = s == 'Eldritch Blast' ? 1 : L >= 17 ? 4 : L >= 11 ? 3 : L >= 5 ? 2 : 1;
      r.at.push({
        n: s,
        hit: q[12] ? ka : null,
        dc: q[12] ? '' : q[11] + ' ' + (8 + ka - sa + sd),
        d: (+x[1] || 1) * n + 'd' + x[2],
        b: s == 'Eldritch Blast' && r.opts.some((o) => o[0] == 'Agonizing Blast') ? m.cha : 0,
        t: x[3].trim(),
        rg: q[5],
        p: s == 'Eldritch Blast' ? (L >= 17 ? 4 : L >= 11 ? 3 : L >= 5 ? 2 : 1) + ' beam(s)' : 'Cantrip',
        v: '',
        x: '',
      });
    }
  }
  // Tasha's subclass gear and companions
  r.comp = [];
  for (const z of CS)
    if (z.X) {
      const hit = r.pb + m.int,
        dc = 8 + hit,
        n = z.L >= 9 ? 3 : 2,
        A = (n, o) => r.at.push({ n, hit: null, b: 0, p: '', v: '', x: '', rg: 'melee', ...o });
      if (z.model == 'Guardian')
        A('Thunder Gauntlets', {
          hit,
          d: '1d8',
          b: m.int,
          t: 'Thunder',
          p: 'Target is worse at hitting others',
        });
      if (z.model == 'Infiltrator')
        A('Lightning Launcher', {
          hit,
          d: '1d6',
          b: m.int,
          t: 'Lightning',
          rg: '90/300',
          p: 'Extra 1d6 once per turn',
        });
      if (z.own == 'Artillerist') {
        A('Cannon: Force Ballista', { hit, d: n + 'd8', t: 'Force', rg: '120 feet', p: 'Pushes 5 ft.' });
        A('Cannon: Flamethrower', {
          dc: 'DEX ' + dc,
          d: n + 'd8',
          t: 'Fire',
          rg: '15-foot cone',
          p: 'Half on a save',
        });
        r.comp.push([
          'Eldritch Cannon',
          [
            ['Armour class', '18'],
            ['Hit points', 5 * z.L],
            ['Moves', '15 ft., if it has legs'],
            ['Lasts', '1 hour'],
            ['Immune', 'Poison, psychic'],
            ['Protector', 'Allies within 10 ft. gain 1d8' + sg(Math.max(1, m.int)) + ' temporary HP'],
            ...(z.L >= 9 ? [['Detonate', 'DEX ' + dc + ', 3d8 force within 20 ft., half on a save']] : []),
          ],
        ]);
      }
      if (z.own == 'Battle Smith') {
        A('Defender: Rend', { hit, d: '1d8', b: r.pb, t: 'Force', p: 'Needs your bonus action' });
        r.comp.push([
          'Steel Defender',
          [
            ['Armour class', z.L >= 15 ? 17 : 15],
            ['Hit points', 2 + m.int + 5 * z.L],
            ['Saves', 'Dex ' + sg(1 + r.pb) + ', Con ' + sg(2 + r.pb)],
            ['Skills', 'Athletics ' + sg(2 + r.pb) + ', Perception ' + sg(2 * r.pb)],
            ['Passive Perception', 10 + 2 * r.pb],
            ['Darkvision', '60 ft.'],
            ['Immune', 'Poison; charmed, exhaustion, poisoned'],
            ['Repair, 3 a day', '2d8+' + r.pb + ' to itself or a device within 5 ft.'],
            [
              'Reaction',
              'Hamper an attack on someone else within 5 ft.' +
                (z.L >= 15 ? ' and deal 1d4' + sg(m.int) + ' force' : ''),
            ],
          ],
        ]);
      }
      for (const l in z.X.xs || {})
        if (z.L >= l)
          r.opts.push(['Also prepared: ' + z.X.xs[l], 'Not in the free rules; look these up in your book.']);
    }
  // class resources
  const R = (r.res = []),
    res = (n, v) => {
      const e = R.find((x) => x[0] == n);
      if (v) e ? (e[1] = Math.max(e[1], v)) : R.push([n, v]);
    };
  for (const { k, L, at } of CS) {
    if (k == 'barbarian') {
      res('Rages', at('rage_count'));
      R.push(['Rage damage', '+' + at('rage_damage_bonus')]);
    }
    if (k == 'bard') {
      res('Inspiration', Math.max(1, m.cha));
      R.push(['Inspiration die', 'd' + at('bardic_inspiration_die')]);
    }
    res('Channel Divinity', at('channel_divinity_charges'));
    res('Wild Shape', at('wild_shape_uses'));
    res('Second Wind', at('second_wind_uses'));
    if (k == 'fighter') {
      res('Action Surge', L >= 17 ? 2 : L >= 2 ? 1 : 0);
      res('Indomitable', L >= 17 ? 3 : L >= 13 ? 2 : L >= 9 ? 1 : 0);
    }
    res('Focus points', at('focus_points'));
    if (k == 'monk') R.push(['Martial arts die', 'd' + at('martial_arts_die')]);
    if (k == 'paladin') R.push(['Lay On Hands pool', String(5 * L)]);
    res('Free Hunter’s Mark', at('favored_enemies'));
    if (k == 'rogue') R.push(['Sneak Attack', at('sneak_attack') + 'd6']);
    res('Sorcery points', at('sorcery_points'));
    if (k == 'sorcerer') res('Innate Sorcery', 2);
    if (k == 'artificer14') {
      const im = Math.max(1, m.int),
        z = CS.find((z) => z.k == k);
      R.push(['Tinkered objects at once', String(im)]);
      if (L >= 2)
        R.push([
          'Infused items at once',
          at('infused') + (z.own == 'Armorer' && L >= 9 ? ' + 2 on your armour' : ''),
        ]);
      if (L >= 7) res('Flash of Genius', im);
      if (z.X) {
        if (z.own == 'Alchemist') {
          res('Free elixirs', L >= 15 ? 3 : L >= 6 ? 2 : 1);
          if (L >= 9) res('Free Lesser Restoration', im);
        }
        if (z.own == 'Artillerist') res('Free cannon', 1);
        if (z.own == 'Battle Smith') {
          res('Defender repairs', 3);
          if (L >= 9) res('Arcane Jolt', im);
        }
        if (z.model == 'Guardian') res('Defensive Field', r.pb);
      }
    }
    if (k == 'artificer') {
      res('Items you can have made', at('made') && String(at('made')));
      res('Flash of Genius', L >= 7 ? Math.max(1, m.int) : 0);
    }
  }
  for (const f of mx.features)
    if (f.feature.uses) {
      let n = f.name;
      if (/^[sp]\d$/.test(n) || R.some((x) => x[0] == n)) n += ' (' + f.source + ')';
      for (let i = 2; R.some((x) => x[0] == n); i++) n = f.name + ' (' + f.source + ' ' + i + ')';
      R.push([(f.uses = n), Math.max(1, mx.worth(f.feature.uses.n))]);
    }
  for (const a of mx.items)
    if (a.live)
      for (const e of a.item.effects) {
        // Two items of one kind have separate charges.
        let n = a.name + ' charges';
        for (let i = 2; e.kind == 'charges' && R.some((x) => x[0] == n); i++)
          n = a.name + ' (' + i + ') charges';
        if (e.kind == 'charges') R.push([(a.charges = n), e.max]);
      }
  r.magic = mx.summary(r.spd);
  r.mx = mx.items;
  // features
  r.fe = CS.flatMap(({ k, L, C, sub, own, X, H }) => {
    const cn = CS[1] ? C.n : '',
      f = [
        ...SRD.feat[k].map((f) => [f[0], f[1], f[2], '', cn]),
        ...(sub ? SRD.subfeat[k].map((f) => [...f, C.sub, cn]) : []),
      ].filter((f) => f[0] <= L);
    if (H) f.push(...H.features.filter((x) => x.level <= L).map((x) => [x.level, x.name, words(x), own, cn]));
    else if (X) f.push(...X.fe.filter((x) => x[0] <= L).map((x) => [...x, own, cn]));
    else if (own) f.push([3, own, 'Add this subclass’s features from your book under Story.', own, cn]);
    return f.sort((a, b) => a[0] - b[0]);
  });
  // Wild Shape: the beast's block, with your mind, hit points and proficiencies kept
  r.forms = (r.ws || []).map((n) => {
    const b = BEAST[n],
      F = { n, b, ab: {}, m: {}, sv: {}, sk: {}, ps: new Set(ps), pk: new Set(skills.keys()) };
    AB.forEach((a, i) => {
      F.ab[a] = i < 3 ? b.ab[i] : ab[a];
      F.m[a] = i < 3 ? mod(b.ab[i]) : m[a];
    });
    for (const a of AB) {
      const has = a in b.sv;
      if (has) F.ps.add(a);
      F.sv[a] = Math.max(F.m[a] + (F.ps.has(a) ? r.pb : 0) + aura, has ? b.sv[a] : -99);
    }
    for (const s of SK) {
      const a = SKA[s],
        has = s in b.sk;
      let x = r.sk[s] - m[a];
      if (has && !skills.has(s)) {
        x += r.pb - jack;
        F.pk.add(s);
      }
      F.sk[s] = Math.max(F.m[a] + x, has ? b.sk[s] : -99);
    }
    F.ac = Math.max(
      b.ac,
      lv_('barbarian') ? 10 + F.m.dex + F.m.con : 0,
      lv_('monk') ? 10 + F.m.dex + F.m.wis : 0,
    );
    F.spd = b.sp.walk;
    F.init = F.m.dex + (alert ? r.pb : 0);
    F.pp = 10 + F.sk.Perception;
    F.at = b.at.map((a) => ({ p: '', v: '', ...a }));
    return F;
  });
  // A form is worked out without magic items: whether they still work in it is up to the DM.
  if (mx.any && r.forms.length) r.forms = derive({ ...structuredClone(c), carried: [], brew }).forms;
  r.form = r.forms.find((f) => f.n == c.form) || null;
  if (!r.form) c.form = '';
  r.wsTmp = lv_('druid');
  r.wsHrs = Math.floor(lv_('druid') / 2);
  // The homebrew this character uses, which should travel with it.
  if (brew.length) {
    const picked = new Set([...known.keys(), ...Object.values(c.p).flat()]);
    const mine = brew.filter(
      (b) =>
        (b.type == 'subclass' &&
          ((b.cls == c.cls && b.name == c.own) || (b.cls == c.c2 && b.name == c.own2))) ||
        (b.type == 'feat' && feats.some((f) => f[0] == b.name)),
    );
    for (const b of mine) {
      for (const s of b.spells || []) picked.add(s.spell);
      for (const e of b.features.flatMap((f) => f.effects)) if (e.kind == 'spell') picked.add(e.spell);
    }
    r.brewed = brew.filter((b) => mine.includes(b) || (b.type == 'spell' && picked.has(b.name)));
  }
  // multiclass requirements
  if (CS[1] && AB.every((a) => c.base[a]))
    for (const z of CS)
      for (const q of MC[z.k][4])
        if (!q.split('|').some((a) => born[a] >= 13))
          r.warn.push(
            'Multiclassing with ' +
              z.C.n +
              ' needs ' +
              q
                .split('|')
                .map((a) => ABN[a])
                .join(' or ') +
              ' 13.',
          );
  // what is left to do
  const td = (r.todo = { class: [], origin: [], abilities: [], skills: [], spells: [], gear: [], story: [] });
  for (const z of CS) if (z.L >= 3 && !z.name) td.class.push('Choose a ' + z.C.n + ' subclass');
  if (!c.bg) td.origin.push('Choose a background');
  if (!c.sp) td.origin.push('Choose a species');
  if (S && S.l && !c.lin) td.origin.push('Choose a ' + S.ln.toLowerCase());
  if (AB.some((a) => !c.base[a])) td.abilities.push('Assign all six scores');
  else if (c.met == 'buy' && spent(c) > 27) td.abilities.push('Point buy is over 27');
  if (bab.length == 3 && c.bm != '111' && !(c.b2 && c.b1)) td.abilities.push('Place your background bonuses');
  for (const x of lv) {
    const v = c.adv[x];
    if (!v.f || (v.f == 'Ability Score Improvement' && !(v.a && v.b)) || (FT[v.f][2] && !v.a))
      td.abilities.push('Finish ' + r.advn(x).replace(/^L/, 'l') + ' improvement');
  }
  for (const g of groups)
    if (g.v.length < g.n) td[g.step].push(g.label + ': ' + (g.n - g.v.length) + ' left');
  if (!c.name) td.story.push('Name your character');
  r.left = Object.values(td).reduce((a, x) => a + x.length, 0);
  return r;
}
export const spent = (c) => AB.reduce((a, x) => a + (COST[c.base[x]] ?? 0), 0);
export const rnd = (a) => a[Math.floor(Math.random() * a.length)];
export const NA = [
    'Bram',
    'Cael',
    'Dessa',
    'Eira',
    'Fenn',
    'Gorra',
    'Hale',
    'Isolde',
    'Jorun',
    'Kesh',
    'Liora',
    'Mave',
    'Nerys',
    'Orin',
    'Perrin',
    'Quill',
    'Rook',
    'Sable',
    'Tamsin',
    'Ulric',
    'Vesper',
    'Wren',
    'Yara',
    'Zeph',
  ],
  NB = [
    'Ashdown',
    'Briarwick',
    'Coldwater',
    'Dunmarrow',
    'Emberly',
    'Fallowmere',
    'Greywether',
    'Hollin',
    'Ironbark',
    'Kestrelle',
    'Larkspur',
    'Mossgate',
    'Nightingale',
    'Oakhurst',
    'Pellam',
    'Ravenscar',
    'Stormcrow',
    'Thornfield',
    'Underhill',
    'Wyndham',
  ];
export const randName = () => rnd(NA) + ' ' + rnd(NB);
export const BEST = {
  artificer14: 'Sage',
  artificer: 'Sage',
  fighter: 'Soldier',
  barbarian: 'Soldier',
  paladin: 'Soldier',
  ranger: 'Criminal',
  rogue: 'Criminal',
  monk: 'Criminal',
  cleric: 'Acolyte',
  druid: 'Sage',
  wizard: 'Sage',
  bard: 'Acolyte',
  sorcerer: 'Acolyte',
  warlock: 'Acolyte',
};
export const FAV = [
  'Wolf',
  'Riding Horse',
  'Spider',
  'Rat',
  'Black Bear',
  'Ape',
  'Panther',
  'Dire Wolf',
  'Brown Bear',
  'Giant Spider',
  'Fire Bolt',
  'Eldritch Blast',
  'Sacred Flame',
  'Vicious Mockery',
  'Guidance',
  'Mage Hand',
  'Light',
  'Minor Illusion',
  'Shield',
  'Mage Armor',
  'Magic Missile',
  'Healing Word',
  'Cure Wounds',
  'Guiding Bolt',
  'Hex',
  'Faerie Fire',
  'Bless',
  'Sleep',
  'Misty Step',
  'Invisibility',
  'Hold Person',
  'Web',
  'Fireball',
  'Counterspell',
  'Haste',
  'Fly',
  'Dispel Magic',
  'Spirit Guardians',
  'Banishment',
  'Polymorph',
  'Greater Invisibility',
  'Wall of Force',
  'Hold Monster',
  'Agonizing Blast',
  'Repelling Blast',
  'Pact of the Tome',
  'Perception',
  'Stealth',
  'Persuasion',
  'Defense',
  'Insight',
  'Athletics',
];
// Fill every unfinished choice with something sensible, keeping what is already picked.
export function fillRest(c) {
  if (!c.bg) c.bg = BEST[c.cls];
  if (!c.sp) c.sp = rnd(Object.keys(SPE));
  if (SPE[c.sp]?.l && !c.lin) c.lin = rnd(Object.keys(SPE[c.sp].l));
  if (!c.name) c.name = randName();
  for (const [k, l, o] of [
    [c.cls, c.lvl, 'own'],
    [c.c2, c.l2, 'own2'],
  ])
    if (k && l >= 3 && CL[k].subs && !c[o]) c[o] = rnd(CL[k].subs);
  const pri = CL[c.cls].pri.split(',');
  if (AB.some((a) => !c.base[a])) {
    if (c.met == 'std' || (c.met == 'roll' && c.pool)) {
      const pool = (c.met == 'std' ? STD : c.pool).slice();
      for (const a of AB)
        if (c.base[a]) {
          const i = pool.indexOf(c.base[a]);
          if (i >= 0) pool.splice(i, 1);
        }
      pool.sort((a, b) => b - a);
      for (const a of pri) if (!c.base[a]) c.base[a] = pool.shift();
    } else if (c.met != 'buy') {
      c.met = 'std';
      pri.forEach((a, i) => (c.base[a] = STD[i]));
    }
  }
  for (let i = 0; i < 30; i++) {
    const r = derive(c);
    if (r.bab.length == 3 && c.bm != '111') {
      const o = pri.filter((a) => r.bab.includes(a));
      if (!c.b2) c.b2 = o.find((a) => a != c.b1);
      if (!c.b1) c.b1 = o.find((a) => a != c.b2);
    }
    for (const x of r.adv) {
      const v = c.adv[x];
      if (!v.f) v.f = r.epic(x) ? 'Boon of Fate' : 'Ability Score Improvement';
      const f = derive(c).FT[v.f],
        s = derive(c).ab,
        cap = r.epic(x) ? 30 : 20,
        o = (f[2] || pri).slice().sort((a, b) => pri.indexOf(a) - pri.indexOf(b)),
        p = o.find((a) => s[a] < cap) || o[0];
      if (!v.a) v.a = p;
      if (v.f == 'Ability Score Improvement' && !v.b) {
        const s2 = derive(c).ab;
        v.b = o.find((a) => s2[a] < cap) || o[1];
      }
    }
    const g = derive(c).groups.find((g) => g.v.length < g.n);
    if (!g) {
      if (!derive(c).left) break;
      continue;
    }
    const free = g.opts.filter((o) => !o.no && !g.v.includes(o.v)),
      sc = (o) =>
        (FAV.includes(o.v) ? 50 : 0) +
        (o.s ? o.s[1] * 4 : 0) +
        (o.b ? o.b.cr * 30 : 0) +
        (g.id == 'la' ? derive(c).m[o.v] * 60 : 0) +
        (/Rare/.test(o.note) && g.id == 'lg' ? -90 : 0) +
        (/^wm/.test(g.id) && derive(c).inv.some((i) => i.n == o.v) ? 80 : 0) +
        Math.random() * 20;
    c.p[g.id] = [
      ...g.v,
      ...free
        .map((o) => [sc(o), o.v])
        .sort((a, b) => b[0] - a[0])
        .slice(0, g.n - g.v.length)
        .map((x) => x[1]),
    ];
  }
  return c;
}
