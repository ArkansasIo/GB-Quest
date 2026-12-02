import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';

const source = fs.readFileSync(new URL('../src/spell_schools.js', import.meta.url), 'utf8');
const ctx = {}; vm.createContext(ctx);
vm.runInContext(fs.readFileSync(new URL('../src/data_rules.js', import.meta.url), 'utf8') + ';globalThis.__S = { SPELLS, CLASSES, SCHOOLS };', ctx);
const { SPELLS, CLASSES, SCHOOLS } = ctx.__S;
function load() { const c = { Math, Number, String, Object, Array, Error, globalThis: null }; c.globalThis = c; vm.runInNewContext(source, c); return c.GBQSpellSchools; }

test('all 8 game schools have a stat and three named sub-schools', () => {
  const T = load();
  assert.equal(T.SS_IDS.slice().sort().join(','), Object.keys(SCHOOLS).sort().join(','));
  for (const id of T.SS_IDS) {
    const S = T.SS_SCHOOLS[id];
    assert.ok(S.stat && S.stat.length <= 13, id + ' stat');
    assert.equal(S.subs.length, 3, id + ' has three sub-schools');
    assert.equal(new Set(S.subs.map(s => s.id)).size, 3);
  }
});

test('levels 1-100 with ten named ranks and growing XP needs', () => {
  const T = load();
  assert.equal(T.SS_MAX, 100); assert.equal(T.SS_RANKS.length, 10);
  assert.equal(T.ssRank(1), 'INITIATE'); assert.equal(T.ssRank(10), 'INITIATE'); assert.equal(T.ssRank(11), 'APPRENTICE'); assert.equal(T.ssRank(100), 'ASCENDANT');
  for (let n = 2; n < 100; n++) assert.ok(T.ssNeed(n) > T.ssNeed(n - 1));
  assert.deepEqual({ ...T.ssState({}, 'storm') }, { lvl: 1, xp: 0 });
  assert.deepEqual({ ...T.ssState({ schools: { storm: { lvl: 250, xp: 5 } } }, 'storm') }, { lvl: 100, xp: 5 });
});

test('XP levels a school up, carries over, and stops at 100', () => {
  const T = load();
  const r = T.ssAddXp({ lvl: 1, xp: 0 }, T.ssNeed(1) + T.ssNeed(2) + 3);
  assert.deepEqual({ ...r }, { lvl: 3, xp: 3, gained: 2 });
  const top = T.ssAddXp({ lvl: 99, xp: 0 }, 1e9);
  assert.equal(top.lvl, 100); assert.equal(top.xp, 0);
  const sp = { lvl: 3 };
  assert.equal(T.ssCastXp({ lvl: 0 }, 1), Math.round(10 * 1.01));
  assert.ok(T.ssCastXp(sp, 100) > T.ssCastXp(sp, 1), 'higher heroes learn faster');
  assert.equal(T.ssCastXp(sp, 1, 1.5), Math.round(25 * 1.01 * 1.5));
});

test('every game spell gets a category, sub-category and a sub-school of its own school', () => {
  const T = load();
  const seen = new Set();
  for (const sp of SPELLS) {
    const { cat, sub } = T.spellCategory(sp);
    assert.ok(T.SS_CATEGORIES[cat], sp.id + ' category'); assert.ok(T.SS_CATEGORIES[cat].subs.includes(sub), `${sp.id} ${cat}>${sub}`);
    const ss = T.spellSubSchool(sp);
    assert.ok(T.SS_SCHOOLS[sp.school].subs.some(s => s.id === ss), sp.id + ' sub-school belongs to its school');
    seen.add(cat);
  }
  assert.equal([...seen].sort().join(','), Object.keys(T.SS_CATEGORIES).sort().join(','), 'every category is used by a real spell');
  assert.equal(T.spellCategory({ eff: 'dmg', t: 'enemies' }).sub, 'AREA');
  assert.equal(T.spellCategory({ eff: 'dmg', t: 'enemy', atk: true }).sub, 'BOLT');
  assert.equal(T.spellCategory({ eff: 'cond', cond: 'stunned' }).sub, 'BIND');
  assert.equal(T.spellSubSchool({ school: 'storm', eff: 'dmg', dt: 'cold' }), 'frost');
});

test('each category scales differently with mastery', () => {
  const T = load();
  const dmg = T.ssCastBonus(100, { eff: 'dmg', t: 'enemy', atk: true, school: 'storm', dt: 'fire' });
  assert.equal(dmg.power, 50); assert.equal(dmg.dc, 0);
  assert.equal(T.ssCastBonus(100, { eff: 'dmg', t: 'enemies', save: 'DEX', school: 'storm', dt: 'fire' }).dc, 5, 'save damage gets DC');
  const heal = T.ssCastBonus(100, { eff: 'heal', t: 'ally', school: 'calling' });
  assert.equal(heal.heal, 60);
  const ctl = T.ssCastBonus(100, { eff: 'cond', cond: 'stunned', school: 'flux' });
  assert.equal(ctl.dc, 5); assert.equal(ctl.dur, 2);
  assert.equal(T.ssCastBonus(100, { eff: 'buff', buff: 'haste', school: 'flux' }).dur, 5);
  assert.equal(T.ssCastBonus(100, { eff: 'kill', school: 'grave' }).doom, 50);
  const low = T.ssCastBonus(1, { eff: 'cond', cond: 'stunned', school: 'flux' });
  assert.equal(low.dc + low.dur, 0, 'no control bonus at level 1');
});

test('class affinity and subclass specialties come from the real class spell lists', () => {
  const T = load();
  let casters = 0;
  for (const id of Object.keys(CLASSES)) {
    const a = T.classAffinity(id, SPELLS);
    if (!a.primary) { assert.ok(!SPELLS.some(sp => (sp.cls || []).includes(id)), id + ' has no spells'); continue; }
    casters++;
    assert.ok(a.counts[a.primary] >= (a.counts[a.secondary] || 0));
    (CLASSES[id].subs || []).forEach((s, i) => {
      const spec = T.subclassSpecialty(id, i, a.primary, SPELLS);
      assert.ok(SPELLS.some(sp => sp.school === a.primary && (sp.cls || []).includes(id) && T.spellSubSchool(sp) === spec), `${id}/${s.id} specialty ${spec} has spells`);
    });
  }
  assert.ok(casters >= 10, 'most casting classes have an affinity');
  const arc = T.classAffinity('arcanist', SPELLS);
  assert.equal(arc.primary, 'storm');
  assert.equal(T.ssXpMult('storm', arc), 1.5); assert.equal(T.ssXpMult(arc.secondary, arc), 1.25); assert.equal(T.ssXpMult('grave', arc), 1);
  const specs = [0, 1].map(i => T.subclassSpecialty('arcanist', i, 'storm', SPELLS));
  assert.notEqual(specs[0], specs[1], 'the two arcanist subclasses specialise differently');
});

test('primary school and specialty add potency and DC', () => {
  const T = load();
  const sp = { eff: 'dmg', t: 'enemy', save: 'DEX', school: 'storm', dt: 'fire' };
  const plain = T.ssCastBonus(40, sp), primary = T.ssCastBonus(40, sp, { primary: true }), spec = T.ssCastBonus(40, sp, { primary: true, specialty: 'fire' });
  assert.equal(primary.power - plain.power, 10);
  assert.equal(spec.power - primary.power, 15); assert.equal(spec.dc - primary.dc, 1);
  assert.equal(T.ssCastBonus(40, sp, { specialty: 'frost' }).power, plain.power, 'other sub-school: no specialty bonus');
});

test('school page stats grow with level', () => {
  const T = load();
  const a = T.ssStats(10, 'grave'), b = T.ssStats(90, 'grave');
  assert.equal(a.stat, 'NECROMANCY'); assert.ok(b.statValue > a.statValue);
  for (const k of Object.keys(a.sub)) assert.ok(b.sub[k] >= a.sub[k], k);
});

test('battle casting, build order, main menu and details are wired', () => {
  const combat = fs.readFileSync(new URL('../src/combat.js', import.meta.url), 'utf8');
  const build = fs.readFileSync(new URL('../tools/build.cjs', import.meta.url), 'utf8');
  const details = fs.readFileSync(new URL('../src/detail_pages.js', import.meta.url), 'utf8');
  assert.match(combat, /schoolCastBonus\(u\.ch, sp\)/);
  assert.match(combat, /schoolGainXp\(u\.ch, sp\)/);
  assert.match(combat, /this\.spellDC\(u\) \+ \(SM \? SM\.dc : 0\)/);
  assert.match(combat, /SM \? 1 \+ SM\.power \/ 100 : 1/);
  assert.match(combat, /SM \? 1 \+ SM\.heal \/ 100 : 1/);
  assert.match(build, /'gear_temper_masterwork', 'spell_schools'/);
  assert.match(details, /'SPELL SCHOOLS'/);
  assert.match(source, /'SPELL SCHOOLS'/);
});
