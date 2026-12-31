# The original builder

This describes `character-forge/`. The new app has replaced its magic items and monsters; see CLAUDE.md.

Carried over from the "Character forge" artifact.

## character-forge/ (working app: plain HTML and JavaScript, no build step, open index.html)
- `data.js` generated game data (spells, gear, magic item names, beasts, class tables). `build/build.py` makes it from a 5e-bits/5e-database checkout.
- `spelltext.js` generated full spell rules. `build/spelltext.py` makes it from 5e-bits plus open5e srd-2024 `Spell.json`; `build/spell-rules.txt` and `build/spell-statblocks.txt` are hand-written inputs.
- `rules.js` rules engine with no page code: `derive(character)` returns every number; `fillRest` completes a character.
- `turn.js` turn guide `turns(r,c)` and rest rules `rests(r,c)`, also free of page code.
- `app.js`, `style.css`, `index.html` the interface. Saving and downloads use the claude.ai artifact runtime (`window.claude`), with browser storage as fallback.
- `*.json` saved characters; import them on the page. They double as test data.
- Tests: `node build/test.js [class ...]`, `node build/turns.js [dir]`, `node build/spells.js [dir]`, `node build/print.js` (all but the first need Playwright).

## Content rules
- Rules text from SRD 5.2.1 is CC-BY-4.0: keep the attribution line in the page footer and printouts.
- About 40 spells and the Tasha's artificer are not in the SRD. They are described in our own words, from memory, and need checking against the books.

## Known gaps
- Magic items are names only: no effects are applied.
- Only beasts have stat blocks (for Wild Shape); no other monsters.
- Subclasses outside the SRD, apart from the Tasha's artificer ones, are typed in by hand.
