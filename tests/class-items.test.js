import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';

const source = fs.readFileSync(new URL('../src/class_items.js', import.meta.url), 'utf8');
const ctx = { window: {} }; vm.createContext(ctx);
vm.runInContext(fs.readFileSync(new URL('../src/data_rules.js', import.meta.url), 'utf8') + '\n' + fs.readFileSync(new URL('../src/jobs_data.js', import.meta.url), 'utf8') + ';globalThis.__S = { CLASSES, WEAPONS, ARMORS, WONDROUS };', ctx);
const { CLASSES, WEAPONS, ARMORS, WONDROUS } = ctx.__S;
const nounOf = (k, b) => { const s = k === 'weapon' ? WEAPONS[b] : k === 'armor' ? ARMORS[b] : WONDROUS.find(w => w.id === b); return s ? String(s.name).split(' ').slice(-1)[0] : null; };
function load() { const c = { Math, Number, String, Object, Array, Set, Error, globalThis: null }; c.globalThis = c; vm.runInNewContext(source, c); return c.GBQClassItems; }
const T = load(), CAT = T.buildCatalogue(CLASSES, nounOf);
const KNOWN = ['hp', 'acb', 'block', 'resist', 'thorns', 'heal', 'leech', 'haste', 'dmg', 'crit', 'critdmg', 'hit', 'fire', 'cold', 'lightning', 'necrotic', 'radiant'];

test('every one of the 27 classes gets 23 items with a theme', () => {
  const ids = Object.keys(CLASSES);
  assert.equal(ids.length, 27);
  assert.equal(CAT.items.length, 27 * 23);
  for (const id of ids) {
    assert.ok(T.CI_THEMES[id], id + ' has a theme');
    assert.equal(CAT.items.filter(it => it.forCls === id).length, 23, id);
  }
});

test('each class spans all 9 rarities: 1/2/3/3/3/4/3/3/1', () => {
  for (const id of Object.keys(CLASSES)) {
    const n = Array(9).fill(0);
    for (const it of CAT.items.filter(i => i.forCls === id)) n[it.rarity]++;
    assert.equal(n.join(','), '1,2,3,3,3,4,3,3,1', id);
  }
});

test('items use real bases: the class weapon, its armour, and wondrous slots', () => {
  for (const it of CAT.items) {
    assert.ok(nounOf(it.kind, it.base), `${it.id} base ${it.kind}:${it.base} exists`);
    if (it.kind === 'weapon') assert.equal(it.base, CLASSES[it.forCls].gear[0], it.id + ' uses the class weapon');
  }
  assert.ok(CAT.items.some(it => it.forCls === 'warden' && it.base === 'gauntlets'), 'heavy classes get gauntlets');
  assert.ok(CAT.items.some(it => it.forCls === 'arcanist' && it.base === 'gloves'), 'cloth classes get gloves');
});

test('names and ids are unique, affixes are known stats that grow with rarity', () => {
  assert.equal(new Set(CAT.items.map(i => i.id)).size, CAT.items.length);
  assert.equal(new Set(CAT.items.map(i => i.name)).size, CAT.items.length);
  for (const it of CAT.items) {
    assert.ok(it.name.length <= 26, it.name);
    for (const [k, v] of [...it.affixes, ...it.clsBonus, ...(it.subBonus || [])]) { assert.ok(KNOWN.includes(k), `${it.id} stat ${k}`); assert.ok(v >= 1); }
    assert.ok(it.affixes.length >= 1 && it.affixes.length <= 5);
  }
  assert.ok(T.statValue('hp', 8) > T.statValue('hp', 4) && T.statValue('hp', 4) > T.statValue('hp', 0));
  assert.ok(T.statValue('acb', 8) <= 3, 'armour stays small');
});

test('two subclass items per subclass and a six-piece class set', () => {
  for (const [id, cls] of Object.entries(CLASSES)) {
    for (const sub of (cls.subs || []).slice(0, 2)) {
      const mine = CAT.items.filter(it => it.forCls === id && it.forSub === sub.id);
      assert.equal(mine.length, 2, `${id}/${sub.id}`);
      assert.equal(mine.map(it => it.rarity).sort().join(','), '4,5');
      for (const it of mine) assert.ok(it.subBonus.length);
    }
    const set = CAT.sets['cls_' + id];
    assert.equal(set.pieces.length, 6, id + ' set has 6 pieces');
    for (const p of set.pieces) assert.ok([6, 7].includes(CAT.items.find(it => it.id === p).rarity));
    for (const k of ['two', 'three', 'six']) assert.ok(set[k].length, `${id} ${k}-piece bonus`);
  }
});

test('class and subclass bonuses apply only to the right wearer', () => {
  const it = CAT.items.find(i => i.forCls === 'warden' && i.forSub === 'champion');
  assert.equal(T.classItemBonus({ cls: 'arcanist' }, it).length, 0);
  assert.equal(T.classItemBonus({ cls: 'warden', sub: 'tactician' }, it).length, 1);
  assert.equal(T.classItemBonus({ cls: 'warden', sub: 'champion' }, it).length, 2);
});

test('drops: bosses most, elites some, normal foes rarely; picks the nearest rarity at or below', () => {
  assert.ok(T.classDropChance({}, true) > T.classDropChance({ elite: true }, false));
  assert.ok(T.classDropChance({ elite: true }, false) > T.classDropChance({}, false));
  const divine = T.pickClassItem(CAT.items, 'warden', 8, 0.5);
  assert.equal(divine.rarity, 8);
  assert.equal(T.pickClassItem(CAT.items, 'warden', 0, 0.9).rarity, 0);
  assert.equal(T.pickClassItem(CAT.items, 'nobody', 5, 0.5), null);
});

test('class gear is wired into the build, named items, sets, drops and the main menu', () => {
  const build = fs.readFileSync(new URL('../tools/build.cjs', import.meta.url), 'utf8');
  assert.match(build, /'spell_schools', 'class_items'/);
  for (const hook of ['NAMED_ITEMS.push(it)', 'Object.assign(LEGENDARY_SET_DEFS, CAT.sets)', 'rollDrops = function', 'makeNamed = function', 'gearAffixes = function', "'CLASS GEAR'"]) assert.ok(source.includes(hook), hook);
});
