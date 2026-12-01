import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';

const source = fs.readFileSync(new URL('../src/gear_enhance.js', import.meta.url), 'utf8');
function load() { const context = { Math, Number, String, Object, Array, Error, globalThis: null }; context.globalThis = context; vm.runInNewContext(source, context); return context.GBQGearEnhance; }
const STATS = ['crit', 'critdmg', 'dodge', 'block', 'leech', 'haste', 'dmg', 'heal', 'resist', 'thorns', 'hp', 'acb', 'hit'];
const sword = (enh = 0, ilvl = 60, extra = {}) => ({ kind: 'weapon', rarity: 3, ilvl, enh, ...extra });
const plate = (enh = 0, ilvl = 60) => ({ kind: 'armor', rarity: 3, ilvl, enh });
const ring = (enh = 0, ilvl = 60) => ({ kind: 'wondrous', slot: 'ring', rarity: 3, ilvl, enh });
const rich = { enh_stone: 9999, shard: 9999, star_shard: 99 };
const stat = (list, key) => (list.find(([k]) => k === key) || [0, 0])[1];

test('every kind of gear can be enhanced from +0 to +100, nothing else can', () => {
  const E = load();
  assert.equal(E.GE_MAX, 100);
  for (const it of [sword(), plate(), ring(), { kind: 'wondrous', slot: 'relic' }, { kind: 'wondrous', slot: 'artifact' }]) assert.equal(E.geCanEnhance(it), true);
  assert.equal(E.geCanEnhance({ kind: 'potion' }), false);
  assert.equal(E.geCanEnhance(null), false);
  assert.match(E.geBlock({ kind: 'potion' }, 720, rich, 1e12), /Only gear/);
  assert.equal(E.geLevel({ kind: 'weapon', enh: 250 }), 100, 'levels are clamped');
  assert.equal(E.geLevel({ kind: 'weapon', enh: -4 }), 0);
});

test('ten tiers of ten levels, each with a hero level gate and falling success chance', () => {
  const E = load();
  assert.equal(E.GE_TIER_NAME.length, 10); assert.equal(E.GE_TIER_LEVEL.length, 10); assert.equal(E.GE_TIER_CHANCE.length, 10);
  assert.deepEqual([1, 10, 11, 50, 51, 91, 100].map(E.geTier), [1, 1, 2, 5, 6, 10, 10]);
  for (let i = 1; i < 10; i++) {
    assert.ok(E.GE_TIER_LEVEL[i] > E.GE_TIER_LEVEL[i - 1]);
    assert.ok(E.GE_TIER_CHANCE[i] < E.GE_TIER_CHANCE[i - 1]);
  }
  assert.equal(E.geChance(sword(0)), 100);
  assert.equal(E.geChance(sword(99)), 20);
  assert.match(E.geBlock(sword(10), 4, rich, 1e12), /Tier II \(\+11\) needs hero level 5/);
  assert.equal(E.geBlock(sword(10), 5, rich, 1e12), null);
  assert.match(E.geBlock(sword(100), 720, rich, 1e12), /Fully enhanced/);
});

test('costs climb with level and add shards above +50 and a star shard above +90', () => {
  const E = load();
  let last = 0;
  for (let n = 1; n <= 100; n++) {
    const c = E.geCost(sword(n - 1), n);
    assert.ok(c.gold > last, 'gold rises at +' + n); last = c.gold;
    assert.equal(c.stone, Math.ceil(n / 10));
    assert.equal(c.shard > 0, n > 50);
    assert.equal(c.star, n > 90 ? 1 : 0);
  }
  assert.ok(E.geCost(sword(0, 600), 1).gold > E.geCost(sword(0, 10), 1).gold, 'higher item level costs more');
  assert.match(E.geBlock(sword(0), 1, { enh_stone: 0 }, 1e9), /enhancement stone/);
  assert.match(E.geBlock(sword(50), 720, { enh_stone: 99, shard: 0 }, 1e9), /glimmer shard/);
  assert.match(E.geBlock(sword(90), 720, { enh_stone: 99, shard: 99, star_shard: 0 }, 1e9), /star shard/);
  assert.match(E.geBlock(sword(0), 1, rich, 0), /Needs \d+ G/);
});

test('bonuses grow every level with milestones every ten levels for each piece type', () => {
  const E = load();
  assert.equal(E.geStats(sword(0)).length, 0);
  assert.equal(stat(E.geStats(sword(37)), 'dmg'), 37, 'weapons +1% damage per level');
  assert.equal(stat(E.geStats(sword(37)), 'crit'), 3, 'weapon milestone: crit every 10 levels');
  assert.equal(stat(E.geStats(plate(100)), 'acb'), 4, 'armour +1 armour at 25/50/75/100');
  assert.ok(stat(E.geStats(plate(10, 600)), 'hp') > stat(E.geStats(plate(10, 6)), 'hp'), 'HP scales with item level');
  assert.equal(stat(E.geStats(ring(100)), 'crit'), 10);
  assert.equal(stat(E.geStats({ kind: 'wondrous', slot: 'trinket', enh: 20, ilvl: 1 }), 'critdmg'), 6);
  assert.equal(E.gePieceType({ kind: 'armor', base: 'shield' }, () => 'offhand'), 'shield');
  assert.equal(stat(E.geStats({ kind: 'armor', enh: 30, ilvl: 1 }, null, () => 'offhand'), 'block'), 3);
  assert.equal(E.gePieceType({ kind: 'wondrous', slot: 'ring1' }), 'ring', 'numbered slots map to their base slot');
  for (const [type] of Object.entries(E.GE_MILESTONE)) {
    const it = type === 'weapon' ? sword(100) : type === 'armor' || type === 'shield' ? plate(100) : { kind: 'wondrous', slot: type, enh: 100, ilvl: 60 };
    for (const [k, v] of E.geStats(it, null, () => type === 'shield' ? 'offhand' : null)) { assert.ok(STATS.includes(k), type + ' uses known stat ' + k); assert.ok(v > 0); }
  }
  // stats never shrink as the level rises
  for (const it of [sword(), plate(), ring()]) {
    let prev = {};
    for (let n = 1; n <= 100; n++) {
      const now = Object.fromEntries(E.geStats(it, n));
      for (const k in prev) assert.ok((now[k] || 0) >= prev[k], `${it.kind} ${k} at +${n}`);
      prev = now;
    }
  }
});

test('attempts: success raises a level, failures are safe to +50 then drop a level unless warded', () => {
  const E = load();
  assert.deepEqual({ ...E.geAttempt(sword(0), 0.99) }, { success: true, level: 1, fail: 0, wardUsed: false, dropped: false, chance: 100 });
  const safe = E.geAttempt(sword(30), 0.99);
  assert.equal(safe.success, false); assert.equal(safe.level, 30); assert.equal(safe.dropped, false);
  const risky = E.geAttempt(sword(60), 0.99);
  assert.equal(risky.level, 59); assert.equal(risky.dropped, true);
  const warded = E.geAttempt(sword(60), 0.99, true);
  assert.equal(warded.level, 60); assert.equal(warded.wardUsed, true);
  assert.equal(E.geAttempt(sword(60), 0.01, true).wardUsed, false, 'a ward is only used when it saves the item');
  assert.equal(E.geAttempt(sword(50), 0.99).level, 49, '+50 -> +51 is the first risky attempt');
  assert.throws(() => E.geAttempt(sword(100), 0));
});

test('each failure adds pity to the next attempt, capped, and success resets it', () => {
  const E = load();
  const it = sword(95);
  assert.equal(E.geChance(it), 20);
  const first = E.geAttempt(it, 0.99); it.enhFail = first.fail; it.enh = first.level;
  assert.equal(first.fail, 1); assert.equal(E.geChance(it), 25);
  it.enhFail = 99; assert.equal(E.geChance(it), 45, 'pity caps at +25%');
  assert.equal(E.geAttempt(it, 0.30).success, true);
  assert.equal(E.geAttempt(it, 0.30).fail, 0);
  assert.equal(E.geChance({ kind: 'weapon', enh: 0, enhFail: 5 }), 100, 'chance never exceeds 100%');
});

test('stones spent are tracked for salvage and the tag shows the level', () => {
  const E = load();
  assert.equal(E.geSpentStones(sword(0)), 0);
  assert.equal(E.geSpentStones(sword(10)), 10);
  assert.equal(E.geSpentStones(sword(20)), 30);
  assert.equal(E.geTag(sword(0)), '');
  assert.equal(E.geTag(sword(42)), '+42');
});

test('enhancement is bundled after awakening and shown in stats, item details and menus', () => {
  const build = fs.readFileSync(new URL('../tools/build.cjs', import.meta.url), 'utf8');
  const details = fs.readFileSync(new URL('../src/detail_pages.js', import.meta.url), 'utf8');
  assert.match(build, /'gear_awaken', 'gear_enhance'/);
  assert.match(details, /add\('enhance', enhanceAffixes\(it\)\)/);
  assert.match(details, /enhance: 'ENHANCEMENT'/);
  assert.match(details, /'GEAR ENHANCE'/);
  assert.match(source, /gearAffixes = function/);
  assert.match(source, /SALVAGE_EXTRAS/);
  assert.match(source, /'GEAR ENHANCE'/);
});
