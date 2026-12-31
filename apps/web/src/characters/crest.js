import { CL } from '@dnd/core/engine';
// ---- crest: original heraldic drawings, shield division by species, charge by class
const CH = {
  artificer:
    '<path d="M45 12h10l2 10 7 3 8-6 8 8-6 8 3 7 10 2v10l-10 2-3 7 6 8-8 8-8-6-7 3-2 10H45l-2-10-7-3-8 6-8-8 6-8-3-7-10-2V46l10-2 3-7-6-8 8-8 8 6 7-3z"/><circle cx="50" cy="51" r="15" fill="var(--f)"/><path d="M53 38 41 53h8l-2 12 12-15h-8z"/>',
  barbarian:
    '<path d="M47 20h6v62h-6z"/><path d="M53 24c14-6 24 0 27 10-3 12-13 17-27 11zM47 24c-14-6-24 0-27 10 3 12 13 17 27 11z"/>',
  bard: '<path d="M28 22c-6 26 2 42 18 48v12h8V70c16-6 24-22 18-48l-8 3c4 20-2 33-14 37-12-4-18-17-14-37z"/><path d="M34 30h32v5H34zM42 35h3v24h-3zM49 35h3v26h-3zM56 35h3v24h-3z"/>',
  cleric:
    '<circle cx="50" cy="50" r="13"/>' +
    [0, 45, 90, 135, 180, 225, 270, 315]
      .map((a) => `<path transform="rotate(${a} 50 50)" d="M45 33 50 14l5 19z"/>`)
      .join(''),
  druid:
    '<path d="M50 14c28 20 28 46 3 58v13h-6V72C22 60 22 34 50 14z"/><path d="M49 34h2v38h-2zM50 50l12-10 1 2-13 12zM50 60 38 50l-1 2 13 12z" fill="var(--f)"/>',
  fighter: '<path d="M50 10l6 9v41H44V19zM32 60h36v7H32zM46 67h8v14h-8z"/><circle cx="50" cy="85" r="5"/>',
  monk: '<path d="M50 18a32 32 0 1 0 31 24l-8 3a24 24 0 1 1-23-18z"/><circle cx="50" cy="50" r="9"/>',
  paladin: '<path d="M28 20h44v24H28zM46 44h8v40h-8z"/><path d="M34 26h32v4H34z" fill="var(--f)"/>',
  ranger:
    '<path d="M34 14c34 14 34 58 0 72l-2-5c24-14 24-48 0-62z"/><path d="M34 16h2v68h-2zM20 48h50v4H20zM68 42l16 8-16 8z"/>',
  rogue:
    '<path d="M50 14a16 16 0 0 0-5 31v39h10v-6h12v-7H55v-6h9v-7h-9V45a16 16 0 0 0-5-31zm0 9a7 7 0 1 1 0 14 7 7 0 0 1 0-14z" fill-rule="evenodd"/>',
  sorcerer:
    '<path d="M52 12c4 16 24 24 22 48-2 18-14 26-24 26S27 78 26 61c0-12 8-16 10-28 6 4 8 8 8 14 8-8 12-20 8-35z"/><path d="M51 48c2 9 11 12 10 22-1 7-6 10-11 10s-11-4-11-11c0-6 5-8 6-13 4 3 5 1 6-8z" fill="var(--f)"/>',
  warlock:
    '<path d="M12 50c18-28 58-28 76 0-18 28-58 28-76 0z"/><circle cx="50" cy="50" r="16" fill="var(--f)"/><path d="M50 36c6 8 6 20 0 28-6-8-6-20 0-28z"/>',
  wizard:
    '<path d="M50 10l8 26 26-8-18 22 18 22-26-8-8 26-8-26-26 8 18-22-18-22 26 8z"/><circle cx="50" cy="50" r="7" fill="var(--f)"/>',
};
const DV = {
  Dragonborn: '<path d="M0 0h100L0 118z"/>',
  Dwarf: '<path d="M0 78h20V66h20v12h20V66h20v12h20v42H0z"/>',
  Elf: '<path d="M50 0h50v120H50z"/>',
  Gnome: '<path d="M0 0h50v52H0zM50 52h50v68H50z"/>',
  Goliath: '<path d="M0 120 50 46l50 74z"/>',
  Halfling: '<path d="M0 74c16-12 34-12 50 0s34 12 50 0v46H0z"/>',
  Human: '<path d="M0 38h100v36H0z"/>',
  Orc: '<path d="M0 0h100L50 74z"/>',
  Tiefling: '<path d="M0 0l50 40L100 0v24L64 56l36 44v20L50 72 0 120v-20l36-44L0 24z"/>',
  Custom: '<path d="M0 0h33v120H0zM67 0h33v120H67z"/>',
};
CH.artificer14 = CH.artificer;
let cid = 0;
export const crest = (k, sp, big) => {
  const f = big ? 'color-mix(in oklab,' + CL[k].col + ' 62%,#000)' : CL[k].col,
    i = 'c' + cid++,
    S = 'M8 6h84v50c0 28-18 46-42 58C26 102 8 84 8 56z';
  return `<svg viewBox="0 0 100 120" aria-hidden="true" style="--f:${f}"><defs><clipPath id="${i}"><path d="${S}"/></clipPath></defs>${big ? '<path d="' + S + '" fill="#0005" transform="translate(3 4)"/>' : ''}<g clip-path="url(#${i})"><path fill="${f}" d="M0 0h100v120H0z"/><g fill="#fff" opacity=".2">${DV[sp] || ''}</g><path d="M50 0h50v120H50z" fill="#000" opacity=".13"/></g><g transform="translate(10 11) scale(.8)" fill="#f2c230">${CH[k]}</g><path d="${S}" fill="none" stroke="#f2c230" stroke-width="${big ? 3 : 4}"/></svg>`;
};
