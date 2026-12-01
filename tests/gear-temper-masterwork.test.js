import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';

const source = fs.readFileSync(new URL('../src/gear_temper_masterwork.js', import.meta.url), 'utf8');
function load() { const context = { Math, Number, String, Object, Array, Error, globalThis: null }; context.globalThis = context; vm.runInNewContext(source, context); return context.GBQTemperMasterwork; }
const STATS = ['crit', 'critdmg', 'dodge', 'block', 'leech', 'haste', 'dmg', 'heal', 'resist', 'thorns', 'mf', 'gf', 'xp', 'hp', 'acb', 'hit', 'fire', 'cold', 'lightning', 'necrotic', 'radiant'];
const sword = (extra = {}) => ({ kind: 'weapon', rarity: 3, ilvl: 60, affixes: [['dmg', 20], ['crit', 4]], ...extra });
const ring = (extra = {}) => ({ kind: 'wondrous', slot: 'ring', rarity: 3, ilvl: 60, affixes: [['mf', 10]], ...extra });
const plate = (extra = {}) => ({ kind: 'armor', rarity: 3, ilvl: 60, affixes: [['hp', 40]], ...extra });
const rich = { scrap: 999, shard: 999, ember: 99 };

test('twelve recipes in four families, using known stats and gear kinds', () => {
  const T = load();
  const ids = Object.keys(T.TEMPER_RECIPES);
  assert.equal(ids.length, 12);
  assert.deepEqual([...new Set(ids.map(id => T.TEMPER_RECIPES[id].fam))].sort(), [...T.TEMPER_FAMILIES].sort());
  for (const id of ids) {
    const r = T.TEMPER_RECIPES[id];
    assert.ok(r.name.length <= 16, id + ' name fits the menu');
    for (const [s, lo, hi] of r.stats) { assert.ok(STATS.includes(s), `${id} stat ${s}`); assert.ok(lo > 0 && hi >= lo); }
    for (const k of r.kinds) assert.ok(['weapon', 'armor', 'wondrous'].includes(k));
  }
  for (const it of [sword(), ring(), plate()]) assert.ok(T.tmRecipesFor(it).length >= 3, it.kind + ' has recipes');
  assert.ok(!T.tmRecipesFor(sword()).includes('bulwark'), 'armour recipes do not fit weapons');
  assert.ok(T.tmRecipesFor(sword(), 1).length < T.tmRecipesFor(sword(), 99).length, 'some recipes need a hero level');
});

test('tempering fills two slots with rolled values in range, then only rerolls', () => {
  const T = load();
  const it = sword();
  assert.equal(T.tmFreeSlots(it), 2);
  const low = T.tmRoll(it, 'weapon_mastery', 0, 0), high = T.tmRoll(it, 'weapon_mastery', 0, 1);
  assert.equal(low.s, 'dmg'); assert.ok(high.v > low.v, 'roll quality matters');
  assert.equal(T.tmValue(it, 'weapon_mastery', 'dmg', 0.5), T.tmValue(it, 'weapon_mastery', 'dmg', 0.5));
  assert.equal(T.tmValue(it, 'bulwark', 'acb', 1), 1, 'armour stays a flat +1');
  it.temper = [low, high];
  assert.equal(T.tmFreeSlots(it), 0);
  assert.match(T.tmBlock(it, 'precision', null, 99, rich, 1e9), /Both temper slots/);
  assert.equal(T.tmBlock(it, 'precision', 1, 99, rich, 1e9), null, 'rerolling a used slot is allowed');
  assert.match(T.tmBlock(it, 'precision', 5, 99, rich, 1e9), /no temper/);
});

test('rerolls use temper durability and stop at zero', () => {
  const T = load();
  const it = sword({ temper: [{ r: 'precision', s: 'crit', v: 3 }] });
  assert.equal(T.tmDurability(it), T.TM_DURABILITY);
  it.temperDur = 0;
  assert.match(T.tmBlock(it, 'precision', 0, 99, rich, 1e9), /durability/);
});

test('older Occultist tempers still take up slots', () => {
  const T = load();
  assert.equal(T.tmFreeSlots(sword({ tempers: 1 })), 1);
  assert.equal(T.tmFreeSlots(sword({ tempers: 2 })), 0);
  assert.equal(T.tmFreeSlots(sword({ tempers: 2, temper: [{ r: 'precision', s: 'crit', v: 3 }] })), 0);
  assert.equal(T.tmLegacy(sword({ tempers: 2, temper: [{ r: 'precision', s: 'crit', v: 3 }] })), 1);
});

test('temper costs and gates: gold, scrap, shards for elemental, recipe fit and hero level', () => {
  const T = load();
  const it = sword();
  assert.ok(T.tmCost(it, true).gold < T.tmCost(it).gold, 'rerolls are cheaper');
  assert.equal(T.tmCost(it, false, 'inferno').shard, 1);
  assert.equal(T.tmCost(it, false, 'precision').shard, 0);
  assert.match(T.tmBlock(it, 'bulwark', null, 99, rich, 1e9), /does not fit/);
  assert.match(T.tmBlock(it, 'umbral', null, 10, rich, 1e9), /hero level 40/);
  assert.match(T.tmBlock(it, 'inferno', null, 99, { scrap: 9, shard: 0 }, 1e9), /glimmer shard/);
  assert.match(T.tmBlock(it, 'precision', null, 99, { scrap: 0 }, 1e9), /scrap/);
  assert.match(T.tmBlock(it, 'precision', null, 99, rich, 0), /Needs \d+ G/);
  assert.match(T.tmBlock({ kind: 'potion' }, 'precision', null, 99, rich, 1e9), /Only gear/);
});

test('masterwork: three tiers, rising costs with tier materials and hero levels', () => {
  const T = load();
  assert.equal(T.MW_TIERS.map(t => t.name).join(','), 'BRONZE,SILVER,GOLD');
  let last = 0;
  for (let k = 1; k <= 12; k++) {
    const c = T.mwCost(sword(), k);
    assert.ok(c.gold > last); last = c.gold;
    assert.equal(c.shard > 0, k >= 5, 'shards from silver');
    assert.equal(c.ember, k >= 9 ? 1 : 0, 'ember soul from gold');
  }
  assert.match(T.mwBlock(sword({ mw: 4 }), 10, rich, 1e9), /SILVER ranks need hero level 20/);
  assert.match(T.mwBlock(sword({ mw: 8 }), 30, rich, 1e9), /GOLD ranks need hero level 40/);
  assert.equal(T.mwBlock(sword({ mw: 8 }), 40, rich, 1e9), null);
  assert.match(T.mwBlock(sword({ mw: 12 }), 720, rich, 1e9), /Fully masterworked/);
  assert.match(T.mwBlock(sword({ affixes: [] }), 99, rich, 1e9), /no affixes/);
  assert.match(T.mwBlock(sword({ mw: 4 }), 99, { scrap: 99, shard: 0 }, 1e9), /glimmer shards/);
});

test('masterwork ranks raise affixes 5% each, critical ranks add 25% to one affix', () => {
  const T = load();
  const it = sword();
  for (let k = 1; k <= 3; k++) Object.assign(it, T.mwApply(it, 0.1));
  assert.equal(it.mw, 3);
  assert.deepEqual(it.mwBase.map(a => [...a]), [['dmg', 20], ['crit', 4]], 'the original affixes are kept');
  assert.equal(it.affixes[0][1], Math.round(20 * 1.15));
  const crit = T.mwApply(it, 0.9);
  assert.equal(crit.mw, 4); assert.equal(crit.critIndex, 1);
  assert.equal(crit.affixes[1][1], Math.round(4 * 1.2 * 1.25));
  assert.equal(T.mwApply(sword({ mw: 4, mwBase: [['dmg', 20]], mwCrit: [0] }), 0.5).critIndex, null, 'rank 5 is not critical');
});

test('masterwork boosts tempers, and reset restores the original affixes', () => {
  const T = load();
  const it = sword({ temper: [{ r: 'weapon_mastery', s: 'dmg', v: 10 }] });
  assert.equal(T.tmStats(it)[0][1], 10);
  it.mw = 12;
  assert.equal(T.tmStats(it)[0][1], 16);
  const worked = sword(); for (let k = 0; k < 6; k++) Object.assign(worked, T.mwApply(worked, 0.2));
  const reset = T.mwReset(worked);
  assert.equal(reset.mw, 0); assert.equal(reset.mwBase, null);
  assert.deepEqual(reset.affixes.map(a => [...a]), [['dmg', 20], ['crit', 4]]);
  assert.ok(T.mwResetCost(sword({ mw: 6 })) > T.mwResetCost(sword({ mw: 1 })));
});

test('new screens are bundled and reachable from the main menu, Occultist and character details', () => {
  const build = fs.readFileSync(new URL('../tools/build.cjs', import.meta.url), 'utf8');
  const d4 = fs.readFileSync(new URL('../src/d4_gear.js', import.meta.url), 'utf8');
  const details = fs.readFileSync(new URL('../src/detail_pages.js', import.meta.url), 'utf8');
  assert.match(build, /'gear_enhance', 'gear_temper_masterwork'/);
  assert.match(d4, /push\(new TemperingScene\(\)\)/);
  assert.match(d4, /push\(new MasterworkScene\(\)\)/);
  assert.match(details, /add\('temper', temperAffixes\(it\)\)/);
  assert.match(details, /'TEMPERING'/); assert.match(details, /'MASTERWORK'/);
  assert.match(source, /'TEMPERING', 'MASTERWORK'/);
});
