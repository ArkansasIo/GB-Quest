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

test('masterwork 1-100: ten tiers with hero-level gates and rising costs', () => {
  const T = load();
  assert.equal(T.MW_RANKS, 100);
  assert.equal(T.MW_TIERS.length, 10);
  assert.equal(T.MW_TIERS.map(t => t.name).join(','), 'BRONZE,IRON,STEEL,SILVER,GOLD,PLATINUM,MITHRIL,ADAMANT,CELESTIAL,DIVINE');
  assert.equal(T.mwTier(1).name, 'BRONZE'); assert.equal(T.mwTier(10).name, 'BRONZE'); assert.equal(T.mwTier(11).name, 'IRON'); assert.equal(T.mwTier(100).name, 'DIVINE');
  let last = 0;
  for (let k = 1; k <= 100; k++) {
    const c = T.mwCost(sword(), k);
    assert.ok(c.gold > last, 'gold rises at ' + k); last = c.gold;
    assert.equal(c.shard > 0, k > 30, 'shards from rank 31');
    assert.equal(c.ember, k > 60 && k % 5 === 0 ? 1 : 0, 'ember every 5th rank from 61');
    assert.equal(c.star, k > 90 ? 1 : 0, 'star shard from 91');
  }
  const all = { scrap: 9999, shard: 9999, ember: 99, star_shard: 99 };
  assert.match(T.mwBlock(sword({ mw: 10, mwv: 2 }), 9, all, 1e12), /IRON ranks \(11-20\) need hero level 10/);
  assert.equal(T.mwBlock(sword({ mw: 10, mwv: 2 }), 10, all, 1e12), null);
  assert.match(T.mwBlock(sword({ mw: 90, mwv: 2 }), 119, all, 1e12), /hero level 120/);
  assert.match(T.mwBlock(sword({ mw: 90, mwv: 2 }), 720, { ...all, star_shard: 0 }, 1e12), /star shard/);
  assert.match(T.mwBlock(sword({ mw: 100, mwv: 2 }), 720, all, 1e12), /Fully masterworked/);
  assert.match(T.mwBlock(sword({ affixes: [] }), 99, all, 1e12), /no affixes/);
});

test('masterwork ranks add 1% each and every tenth rank is critical (+25% to one affix)', () => {
  const T = load();
  const it = sword();
  for (let k = 1; k <= 9; k++) Object.assign(it, T.mwApply(it, 0.1));
  assert.equal(it.mw, 9); assert.equal(it.mwv, 2); assert.equal(it.mwCrit.length, 0);
  assert.equal(it.mwBase.map(a => a.join(':')).join(','), 'dmg:20,crit:4', 'the original affixes are kept');
  assert.equal(it.affixes[0][1], Math.round(20 * 1.09));
  const crit = T.mwApply(it, 0.9);
  assert.equal(crit.mw, 10); assert.equal(crit.critIndex, 1);
  assert.equal(crit.affixes[1][1], Math.round(4 * (1 + 0.1 + 0.25)));
  const full = sword(); for (let k = 0; k < 100; k++) Object.assign(full, T.mwApply(full, 0));
  assert.equal(full.mw, 100); assert.equal(full.mwCrit.length, 10);
  assert.equal(full.affixes[0][1], Math.round(20 * (1 + 1 + 0.25 * 10)), 'all ten crits on one affix');
  assert.equal(full.affixes[1][1], Math.round(4 * 2));
});

test('items from the old 12-rank masterwork convert at rank x 5 with the same strength', () => {
  const T = load();
  const old = sword({ mw: 12, mwBase: [['dmg', 20], ['crit', 4]], mwCrit: [0], affixes: [['dmg', 40], ['crit', 6]] });
  assert.equal(T.mwLegacy(old), true);
  assert.equal(T.tmRank(old), 60);
  const next = T.mwApply(old, 0.5);
  assert.equal(next.mw, 61); assert.equal(next.mwv, 2);
  assert.equal(next.affixes[1][1], Math.round(4 * 1.61), 'old 12 x 5% = new 60 x 1%');
  assert.equal(T.mwLegacy(sword({ mw: 12, mwv: 2 })), false);
});

test('temper level 1-100 raises temper lines 3% per level and restores durability every 25', () => {
  const T = load();
  const it = sword({ temper: [{ r: 'weapon_mastery', s: 'dmg', v: 10 }] });
  assert.equal(T.tlLevel(sword()), 0, 'untempered items have no temper level');
  assert.equal(T.tlLevel(it), 1);
  assert.equal(T.tmStats(it)[0][1], 10);
  it.tl = 100;
  assert.equal(T.tmStats(it)[0][1], Math.round(10 * (1 + 0.03 * 99)));
  it.mw = 100; it.mwv = 2;
  assert.equal(T.tmStats(it)[0][1], Math.round(10 * 2 * (1 + 0.03 * 99)), 'masterwork boosts tempers too');
  const lv = sword({ temper: [{ r: 'precision', s: 'crit', v: 3 }], tl: 24, temperDur: 2 });
  assert.deepEqual({ ...T.tlApply(lv) }, { tl: 25, temperDur: 3 });
  lv.tl = 25; lv.temperDur = 3;
  assert.deepEqual({ ...T.tlApply(lv) }, { tl: 26, temperDur: 3 });
  assert.equal(T.tlApply(sword({ temper: [{ r: 'precision', s: 'crit', v: 3 }], tl: 49, temperDur: 5 })).temperDur, 5, 'never above max');
});

test('temper level costs climb, use tier gates and need a temper first', () => {
  const T = load();
  const it = sword({ temper: [{ r: 'precision', s: 'crit', v: 3 }] });
  let last = 0;
  for (let n = 2; n <= 100; n++) {
    const c = T.tlCost(it, n);
    assert.ok(c.gold > last); last = c.gold;
    assert.equal(c.shard > 0, n > 50);
    assert.equal(c.ember, n > 80 && n % 10 === 0 ? 1 : 0);
  }
  const all = { scrap: 9999, shard: 9999, ember: 99 };
  assert.match(T.tlBlock(sword(), 720, all, 1e12), /Temper this item first/);
  assert.equal(T.tlBlock(it, 1, all, 1e12), null);
  it.tl = 10;
  assert.match(T.tlBlock(it, 5, all, 1e12), /Temper levels 11-20 need hero level 10/);
  it.tl = 100;
  assert.match(T.tlBlock(it, 720, all, 1e12), /maxed/);
});

test('masterwork reset restores the original affixes', () => {
  const T = load();
  const worked = sword(); for (let k = 0; k < 25; k++) Object.assign(worked, T.mwApply(worked, 0.2));
  const reset = T.mwReset(worked);
  assert.equal(reset.mw, 0); assert.equal(reset.mwBase, null);
  assert.equal(reset.affixes.map(a => a.join(':')).join(','), 'dmg:20,crit:4');
  assert.ok(T.mwResetCost(sword({ mw: 60, mwv: 2 })) > T.mwResetCost(sword({ mw: 5, mwv: 2 })));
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
