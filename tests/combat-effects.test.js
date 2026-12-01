import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';

const source = fs.readFileSync(new URL('../src/combat_effects.js', import.meta.url), 'utf8');
function rules() { const c = { Math, Number, String, Object, Array, Error, globalThis: null }; c.globalThis = c; vm.runInNewContext(source, c); return c.GBQCombatEffects; }

// the real wrapper against a small stand-in battle: applyDamage deals the amount, effects stack like the game's addEffect
function harness(rollValue = 0) {
  const c = {
    Math, Number, String, Object, Array, Error, Set, globalThis: null, window: {}, R: () => rollValue,
    BUFFS: { shocked: { name: 'SHOCKED', mods: { takenPct: 10 } }, vulnerable: { name: 'VULNERABLE' }, bleeding: { stack: 5 }, burning: { stack: 5 }, venom: { stack: 5 }, doomed: {}, weakened: {}, sundered: { stack: 3 } },
    ListScene: class {}, alive: u => (u.hp || 0) > 0,
  };
  c.addEffect = (u, e) => { const def = c.BUFFS[e.id], ex = u.effects.find(x => x.id === e.id); if (ex && def && def.stack) { ex.stacks = Math.min(def.stack, (ex.stacks || 1) + 1); return; } if (ex) { Object.assign(ex, e); return; } u.effects.push({ stacks: 1, ...e }); };
  c.removeEffect = (u, id) => { u.effects = u.effects.filter(e => e.id !== id); };
  c.Battle = class { constructor() { this.dealt = []; this.notes = []; } applyDamage(src, tgt, amt) { this.dealt.push(amt); tgt.hp -= amt; return amt; } spellCond(u, sp, t) { if (sp.cond) t.effects.push({ id: sp.cond }); } note(u, t) { this.notes.push(t); } };
  c.globalThis = c;
  vm.runInNewContext(source, c);
  return c;
}
const unit = (extra = {}) => ({ id: Math.random(), hp: 1e6, effects: [], ...extra });

test('damage types map to nine ailment families', () => {
  const T = rules();
  assert.equal(T.damageFamily('slashing'), 'PHYSICAL'); assert.equal(T.damageFamily('thunder'), 'LIGHTNING'); assert.equal(T.damageFamily('necrotic'), 'SHADOW');
  assert.equal(Object.keys(T.CE_AILMENTS).length, 9);
  assert.equal(T.hitTags('fire', { magic: true }).join(','), 'SPELL,FIRE');
  assert.equal(T.hitTags('slashing', { attack: true, crit: true }).join(','), 'ATTACK,PHYSICAL,CRITICAL');
});

test('ailment chances: spells full, weapon hits 80%, crits bleed more, bosses half', () => {
  const T = rules();
  assert.equal(T.ailmentChance('fire', { magic: true }), 0.25);
  assert.equal(T.ailmentChance('fire', { attack: true }), 0.25 * 0.8);
  assert.ok(T.ailmentChance('slashing', { attack: true, crit: true }) > T.ailmentChance('slashing', { attack: true }));
  assert.equal(T.ailmentChance('fire', { magic: true }, true), 0.125);
  assert.equal(T.ailmentChance('cold', { magic: true }), 1, 'cold always chills');
});

test('resolveHit: ailment on a low roll, freeze on the third chill, overpower every 8th hit', () => {
  const T = rules();
  assert.equal(T.resolveHit('fire', { magic: true }, false, {}, 0.1).ailment, 'burning');
  assert.equal(T.resolveHit('fire', { magic: true }, false, {}, 0.9).ailment, null);
  const freeze = T.resolveHit('cold', { magic: true }, false, { stacks: 2 }, 0.5);
  assert.equal(freeze.freeze, true); assert.equal(freeze.ailment, null);
  const bossFreeze = T.resolveHit('cold', { magic: true }, true, { stacks: 2 }, 0.1);
  assert.equal(bossFreeze.freeze, false); assert.equal(bossFreeze.vulnerable, true);
  assert.equal(T.resolveHit('fire', {}, false, { hits: 7 }, 0.9).overpower, true);
  assert.equal(T.resolveHit('fire', {}, false, { hits: 6 }, 0.9).overpower, false);
  assert.equal(T.resolveHit('fire', {}, true, { hits: 7 }, 0.9).stun, false, 'bosses are not stunned');
  assert.equal(T.overpowerDamage(100), 150);
});

test('the wrapper applies ailments, freezes, overpowers and builds momentum', () => {
  const c = harness(0), b = new c.Battle(), hero = unit(), foe = unit();
  b.applyDamage(hero, foe, 10, 'cold', { magic: true });
  b.applyDamage(hero, foe, 10, 'cold', { magic: true });
  assert.equal(foe.effects.find(e => e.id === 'chilled').stacks, 2);
  b.applyDamage(hero, foe, 10, 'cold', { magic: true });
  assert.ok(foe.effects.some(e => e.id === 'stunned'), 'third chill freezes');
  assert.ok(!foe.effects.some(e => e.id === 'chilled'));
  for (let i = 0; i < 4; i++) b.applyDamage(hero, foe, 10, 'fire', { magic: true });
  b.applyDamage(hero, foe, 10, 'fire', { magic: true, crit: true });
  assert.equal(b.dealt[7], 15, 'the 8th hit is overpowered');
  assert.ok(hero.effects.some(e => e.id === 'momentum'), 'crits build momentum');
  assert.ok(b.notes.includes('OVERPOWER') && b.notes.includes('FROZEN'));
});

test('ticks, reflections and source-less damage never trigger effects', () => {
  const c = harness(0), b = new c.Battle(), hero = unit(), foe = unit();
  b.applyDamage(hero, foe, 10, 'fire', { tick: true });
  b.applyDamage(null, foe, 10, 'fire', {});
  b.applyDamage(hero, foe, 10, 'fire', { reflect: true });
  assert.equal(foe.effects.length, 0);
  assert.equal(hero.ceHits || 0, 0);
});

test('control spells that land make the target vulnerable', () => {
  const c = harness(0.99), b = new c.Battle(), hero = unit(), foe = unit();
  b.spellCond(hero, { cond: 'frightened' }, foe);
  assert.ok(foe.effects.some(e => e.id === 'vulnerable'));
  const again = unit({ effects: [{ id: 'frightened' }] });
  b.spellCond(hero, { cond: 'frightened' }, again);
  assert.ok(!again.effects.some(e => e.id === 'vulnerable'), 'only a newly landed condition counts');
});

test('new effects are defined and the module is bundled and listed in character details', () => {
  const c = harness(0);
  assert.equal(c.BUFFS.chilled.stack, 2); assert.equal(c.BUFFS.momentum.stack, 10); assert.equal(c.BUFFS.shocked.stack, 5);
  const build = fs.readFileSync(new URL('../tools/build.cjs', import.meta.url), 'utf8');
  const details = fs.readFileSync(new URL('../src/detail_pages.js', import.meta.url), 'utf8');
  assert.match(build, /'class_items', 'combat_effects'/);
  assert.match(details, /'COMBAT EFFECTS'/);
});
