# DnDMachine

A Dungeons & Dragons toolset: character builder, custom magic items, encounter builder and balancer, and map maker.

One menu leads to every tool:

- **Characters**: a step-by-step builder and a printable sheet.
- **Maps**: three kinds, each drawn by hand or generated. Battle maps are for fights. Town maps have streets, buildings, walls and gates. Continent maps have coasts, mountains, rivers, roads and cities, with distances in miles and days of travel. A label can open another map, so a continent leads to its towns and a town to its buildings.
- **On a battle map**: place characters and monsters, and show movement, reach, line of sight and spell areas.
- **Encounters**: pick monsters that fit the party and each other, or describe the fight in words, then simulate it.
- **Magic items**: 304 from the free rules, and a designer that compares yours with them.
- **Homebrew**: your own subclasses, feats and spells. They can be chosen in the builder and change the sheet's numbers.
- **Party screen**: a second screen for the players, on a projector, a TV or another device. It shows what you send from the map, follows the turn order live, and never gets secrets. With fog of war, the map uncovers itself as the characters explore, by daylight, darkvision or torchlight.
- **Campaigns**: the party, the adventure scene by scene with text to read aloud, its NPCs and what each of them knows, maps, encounters and treasure, and a session log on one page. Beside a map, the Story tab shows the scene behind each room number, brings in its monsters and takes notes. On claude.ai, an adventure you own as a PDF can be turned into a campaign: Claude reads it and drafts scenes, NPCs, encounters and rough maps for you to check.
- **Fights**: run an encounter on its map, with initiative, turns, movement, hit points, conditions, death saves and reinforcements.

## Run it

You need [Node.js](https://nodejs.org) 22 or newer.

```bash
npm install
```

```bash
npm run dev
```

Then open the address it prints. `CLAUDE.md` explains the layout and commands. `character-forge/` is the original builder, kept to compare against.

This work includes material from the System Reference Document 5.2.1 ("SRD 5.2.1") by Wizards of the Coast LLC, available at https://www.dndbeyond.com/srd. The SRD 5.2.1 is licensed under the Creative Commons Attribution 4.0 International License, available at https://creativecommons.org/licenses/by/4.0/legalcode. Rules summaries, layout and some wording have been changed. Structured data comes from the 5e-bits and Open5e projects. This project is not affiliated with or endorsed by Wizards of the Coast.
