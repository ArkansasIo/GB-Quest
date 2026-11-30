# Original fantasy art concepts

This folder holds transparent PNG explorations created for *Lost Kingdom of Shadowbane Chronicles*. They are separate from the runtime asset indexes unless explicitly stated otherwise.

## Adventurer concepts

- `character_lantern_warden.png` — hooded lantern-bearing guardian; 1536 × 2304 RGBA.
- `character_thornweaver.png` — leaf-clad elven spellblade; 1536 × 2304 RGBA.
- `character_tidecaller.png` — coastal robe-wearing mage with shell staff; 1536 × 2304 RGBA.

## Character-creation class explorations

The following 10 full-body transparent class concepts were generated and recovered:

- `character_creation/classes/warden.png`
- `character_creation/classes/berserker.png`
- `character_creation/classes/vanguard.png`
- `character_creation/classes/strider.png`
- `character_creation/classes/shade.png`
- `character_creation/classes/pactbound.png`
- `character_creation/classes/chaplain.png`
- `character_creation/classes/necromancer.png`
- `character_creation/classes/summoner.png`
- `character_creation/classes/sunwarden.png`

These are high-resolution visual concepts, not production-ready animation sheets. The runtime game already contains 27 class portrait files and 29 race portrait files under `assets/`; its character-creation code uses those indexed portraits. No generated race concepts were completed in this batch.

## Monster concepts

- `monster_hollow_stag.png` — antlered forest spirit; 1920 × 1920 RGBA.
- `monster_cinder_maw.png` — ember-seamed volcanic beast; 1920 × 1920 RGBA.
- `monster_mireling.png` — mischievous bog creature; 1920 × 1920 RGBA.

## Outstanding requested art

The newly requested complete 350-boss and 400-creature illustration sets, 17 weapon and 11 armor item images, and 104 biome/zone illustrations were not generated. Image generation stopped with an insufficient-credits response. Existing runtime art remains in the game's established asset libraries and is reused by the current art-selection code.

## Integration note

The native game uses small pixel sprites and 16 × 16 world tiles. Before using these larger concepts at runtime, convert them to correctly sized, palette-limited assets and register them through the existing art/build pipeline. This concept pack does not change gameplay or runtime indexes.
