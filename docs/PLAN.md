# Plan: shared foundation first, then one agent per tool

Status: phase 1 is built. Phase 2 is in progress.

## Goal

One toolset where everything connects: a magic item you design changes a character's numbers, that character joins an encounter, the encounter is balanced by simulation and played out on a map.

## Proposed choices

| Choice        | Proposal                                                               | Why                                                                                      |
| ------------- | ---------------------------------------------------------------------- | ---------------------------------------------------------------------------------------- |
| Kind of app   | Web app that runs in the browser                                       | Same tool on desktop, tablet and phone; the current builder already works this way       |
| Language      | TypeScript, built with Vite                                            | Several agents will share code; types catch mismatches between their work                |
| Saving        | In the browser, with file export and import, behind one storage module | Works with no server; accounts and sharing can be added later without touching the tools |
| Rules content | SRD 5.2.1 plus the user's own homebrew                                 | Text from paid books can't be redistributed                                              |

## Layout

```
packages/core/        shared: data types, rules engine, storage, dice. No page code.
packages/content/     SRD data and the scripts that generate it
apps/web/             one site; each tool is a folder
  src/characters/  src/items/  src/encounters/  src/maps/  src/shared/
```

## Phase 1: foundation (one agent)

1. Types for Character, Monster, Item, Effect, Spell, Encounter and Map, each with an id, a version number and a source (SRD or homebrew).
2. Move `rules.js` and `turn.js` into `core`. Existing tests must give the same results before and after.
3. **Effects**: one format for "this changes a number" (bonus to AC, extra damage dice, resistance, charges, a granted spell). Items, feats and homebrew all use it. This is what makes custom magic items work.
4. SRD monsters with full stat blocks, and SRD magic items with real effects where the rules allow it.
5. Import for existing Character forge files, plus automatic tests on every push.

Done when: every current builder feature works in the new app, and a +1 sword and a Ring of Protection change the sheet by themselves.

### Known limits after phase 1

- Effects cover magic items and homebrew. The feats and class features of the free rules still have their numbers inside the engine.
- Class or species requirements for attunement ("by a Wizard") are not checked.
- Effects that depend on the moment are shown as text, not calculated.
- `packages/core/src/engine` and `apps/web/src/characters/builder.js` are carried over without types.
- Three monster saves and one initiative differ between the two data sources or look unusual: Young White Dragon (Int), Mastiff (Wis), Swarm of Rats (Dex), Archmage (initiative). Check them against the SRD.

## Phase 2: tools in parallel (one agent each, on its own branch and folder)

| Agent                | Builds                                                                                                                                                                                  | Done when                                                                     |
| -------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------- |
| Encounters           | Pick a party and monsters, get the rules' XP budget, then simulate the fight many times and report win rate, rounds, and who goes down. "Aim for 65%" suggests changes to HP or numbers | A saved party can be tested against any SRD monsters, with stated assumptions |
| Characters and items | Builder in the new app, item designer, homebrew subclasses, feats and spells                                                                                                            | A custom item can be made, equipped and seen in the printout                  |
| Maps                 | Grid maps with walls, doors, terrain, rooms, labels and tokens; export to image and print                                                                                               | A map can be drawn, saved, printed to scale and linked to an encounter        |

Order if they can't all run at once: encounters, items, maps.

### Known limits after phase 2

- Simulated win rates are estimates. There are no positions, and most control and support spells are left out. Spellcasting monsters are too weak, because the data has no spell lists for them. Legendary actions are assumed to be 3 each round.
- The encounter description is read with a fixed word list, not by an AI.
- Spell areas ignore height.

## Phase 3: joining up

Done: one menu on every page, encounters placed on a map with later arrivals labelled by round, and a build that runs as a single claude.ai artifact.

Done: running a fight on the map. It is a record of its own (`Fight` in core, rules in `apps/web/src/maps/fight.ts`), so the map's Undo never changes hit points.

Done: campaigns. A campaign holds ids, never copies, so one map can be in several. A tool opened from a campaign has `?campaign=` in its address, and what is made there is added (`apps/web/src/shared/campaign.ts`).

Done: the story. A scene has `read` (to read aloud), `key` (its number on the map: label 12 or 12A is scene 12), `part` (its chapter), `npcs` and an encounter. An NPC has `facts`, ticked off when the party learns them. `apps/web/src/shared/story.ts` draws both for the campaign page and the Story tab of a map. None of it goes to the party screen.

Done: campaigns from a PDF (`apps/web/src/campaigns/book`). `pdf.ts` opens the file in the browser with pdf.js, `text.ts` puts its text in reading order, `ask.ts` has the questions to Claude and the shape of the answers, `run.ts` asks them two at a time, `draw-map.ts` draws a map from places measured on the page, and `build.ts` checks everything and puts the campaign together. Text to read aloud is never in an answer: Claude names its first and last words, and it is copied from the PDF. Claude can be asked only in the artifact (`claude` in `src/shared/host.ts`), which has to declare `sample` with `images`. The book and its text are never stored, only what the DM keeps.

Done: homebrew subclasses, feats and spells (`apps/web/homebrew`). They use the same effects as items. A character keeps its own copy in `brew`, and the page offers an update when the original changes.

### Known limits of homebrew

- A subclass can't add spell slots to a class that has none.
- Extra attacks and new choices to pick from ("choose one of three") are words only.
- The fight simulation counts what is in the sheet's numbers. Other homebrew features are on its "left out" list.

Done: the party screen (`apps/web/table`). The map page sends it only what players may see (`src/maps/party.ts`, `src/shared/screen.ts`). In the artifact it follows through the account's database, so it works on another device. In a browser on its own it works between windows of that browser.

Done: fog of war (`src/maps/fog.ts`). It is saved with the map. Characters uncover it as they walk and when doors open, and the DM uncovers or covers rooms by hand. On a dark map, each character sees by its own darkvision, by light that tokens carry, and by fires. Places the party left are shaded, and monsters that nobody sees now are taken out. What is covered is taken out of the players' map before it is sent.

Done: towns and continents. `GameMap.kind` says which one a map is, and a battle map has none. What each kind offers is in `src/maps/kinds.ts`, its drawing in `land.ts`, and the random ones in `town.ts` and `continent.ts`. Rivers, roads and borders are `paths`, lines that run freely over the squares. A label's `to` is the id of the map it opens. Players never get it. A continent's scale is saved in feet like every other, and shown in miles.

### Known limits of the fog

- Dim light counts as seen. The disadvantage on Perception checks is left to the table.
- Light spreads the same way in all directions, so a bullseye lantern has no cone. Magical darkness, fog clouds, blindsight and truesight are left out.
- Darkvision comes from the character sheet. A Darkvision spell cast during play is not counted.

### Known limits of the party screen

- Areas and measurements that the DM draws are not shown.
- Another device needs the artifact and the same account. The version that runs from this repository has no server.

### Known limits of a fight

- Attacks, saves and damage are rolled at the table. The app keeps the numbers.
- Cover, opportunity attacks and legendary actions are not tracked.
- The players' view is on the same screen. It does not follow along on another device.

## Rules for the agents

- Only the foundation or review agent changes `packages/core`. A tool agent that needs a change there asks for it.
- Every branch goes through a pull request with passing tests. One review agent checks and combines them.
- No campaign secrets, player names or paid-book text in the repository.

## Risks

- **Simulation accuracy.** A simulator plays by fixed tactics, so win rates are estimates. It must show its assumptions and which abilities it ignores.
- **Homebrew effects.** Some effects can't be expressed as numbers. Those stay as text on the sheet, clearly marked as not calculated.
- **Unchecked spells.** About 40 non-SRD spells were written from memory and need checking against the books.
