'use strict';
(() => { // own scope: every module loads as a classic script sharing one global scope
// ================================================================ COMBAT EFFECTS: ACTION-RPG AILMENTS AND STATES (both combat modes)
// One effect layer for every hit in battle: weapon attacks, skills, abilities and spells, by heroes, companions
// and monsters alike, in turn-based and real-time combat. In the spirit of modern action RPGs:
//   * TAGS: every hit is tagged by delivery (ATTACK, SPELL), damage family (PHYSICAL, FIRE, COLD, LIGHTNING,
//     POISON, SHADOW, HOLY, PSYCHIC, FORCE) and CRITICAL; tags decide which ailment it can apply and how likely.
//   * AILMENTS by damage family, stacking up to their cap and lasting 3 rounds:
//       PHYSICAL  BLEEDING   (15%, 50% on crits)   damage over time, 5 stacks
//       FIRE      BURNING    (25%)                  damage over time, 5 stacks
//       POISON    ENVENOMED  (30%)                  damage over time, 5 stacks
//       COLD      CHILLED    (always)               slower and easier to hit; 3 stacks FREEZE the foe for a round
//       LIGHTNING SHOCKED    (25%)                  takes 10% more damage per stack, 5 stacks
//       SHADOW    DOOMED     (20%)                  worse attacks and saves
//       HOLY      VULNERABLE (12%)                  takes 25% more damage
//       PSYCHIC   WEAKENED   (20%)                  deals 25% less damage
//       FORCE     SUNDERED   (20%)                  lower armour, 3 stacks
//     Spells apply ailments at full chance, weapon attacks at 80%. Bosses take half the chance and cannot be frozen
//     or stunned (a freeze makes them VULNERABLE instead).
//   * OVERPOWER: every 8th direct hit a unit lands is OVERPOWERED: +50% damage, and it stuns a non-boss for a round.
//   * MOMENTUM: critical hits give the attacker a MOMENTUM stack (+2% crit chance and +2% damage, up to 10, 3 rounds).
//   * CONTROL spells that land a condition also make the target VULNERABLE for 2 rounds.
// Damage over time, reflected damage and aura ticks never trigger these effects. Pure rules are exported as
// GBQCombatEffects for tests; the game wiring wraps Battle.applyDamage and Battle.spellCond.

const CE_ROUNDS = 3, CE_OVERPOWER_EVERY = 8, CE_OVERPOWER_MULT = 1.5, CE_FREEZE_AT = 3, CE_ATTACK_FACTOR = 0.8;
const CE_FAMILY = {
  slashing: 'PHYSICAL', piercing: 'PHYSICAL', bludgeoning: 'PHYSICAL', fire: 'FIRE', cold: 'COLD', lightning: 'LIGHTNING', thunder: 'LIGHTNING',
  poison: 'POISON', acid: 'POISON', necrotic: 'SHADOW', radiant: 'HOLY', psychic: 'PSYCHIC', force: 'FORCE',
};
// family -> [effect id, base chance, crit chance]
const CE_AILMENTS = {
  PHYSICAL: ['bleeding', 0.15, 0.5], FIRE: ['burning', 0.25, 0.25], POISON: ['venom', 0.3, 0.3], COLD: ['chilled', 1, 1],
  LIGHTNING: ['shocked', 0.25, 0.25], SHADOW: ['doomed', 0.2, 0.2], HOLY: ['vulnerable', 0.12, 0.12], PSYCHIC: ['weakened', 0.2, 0.2], FORCE: ['sundered', 0.2, 0.2],
};
const CE_NAMES = { bleeding: 'BLEED', burning: 'BURN', venom: 'POISON', chilled: 'CHILL', shocked: 'SHOCK', doomed: 'DOOM', vulnerable: 'VULNERABLE', weakened: 'WEAKEN', sundered: 'SUNDER' };

const damageFamily = type => CE_FAMILY[type] || 'PHYSICAL';
// tags of one hit, from its damage type and options ({ magic, crit, attack })
function hitTags(type, opt = {}) {
  const tags = [opt.magic && !opt.attack ? 'SPELL' : 'ATTACK', damageFamily(type)];
  if (opt.crit) tags.push('CRITICAL');
  return tags;
}
// chance (0-1) that a hit applies its family's ailment
function ailmentChance(type, opt = {}, boss = false) {
  const [, base, crit] = CE_AILMENTS[damageFamily(type)];
  let p = opt.crit ? crit : base;
  if (!(opt.magic && !opt.attack)) p *= CE_ATTACK_FACTOR;
  if (boss) p *= 0.5;
  return Math.min(1, p);
}
// what a hit does (pure): roll in [0, 1) decides the ailment; returns the effects to apply
// state: { stacks: current stacks of that ailment on the target, hits: the attacker's direct-hit count so far }
function resolveHit(type, opt, boss, state, roll) {
  const out = { tags: hitTags(type, opt), ailment: null, freeze: false, vulnerable: false, overpower: false, stun: false, momentum: !!opt.crit };
  const hits = (state.hits || 0) + 1;
  out.overpower = hits % CE_OVERPOWER_EVERY === 0;
  if (out.overpower && !boss) out.stun = true;
  if (roll < ailmentChance(type, opt, boss)) {
    const [id] = CE_AILMENTS[damageFamily(type)];
    out.ailment = id;
    if (id === 'chilled' && (state.stacks || 0) + 1 >= CE_FREEZE_AT) { out.ailment = null; if (boss) out.vulnerable = true; else out.freeze = true; }
  }
  return out;
}
const overpowerDamage = amt => Math.round(amt * CE_OVERPOWER_MULT);

if (typeof globalThis !== 'undefined') globalThis.GBQCombatEffects = {
  CE_ROUNDS, CE_OVERPOWER_EVERY, CE_OVERPOWER_MULT, CE_FREEZE_AT, CE_ATTACK_FACTOR, CE_FAMILY, CE_AILMENTS,
  damageFamily, hitTags, ailmentChance, resolveHit, overpowerDamage,
};

// ---------------------------------------------------------------- game wiring
if (typeof window === 'undefined' || typeof BUFFS === 'undefined' || typeof Battle === 'undefined') return;

// new and stacking effects
Object.assign(BUFFS, {
  chilled: { name: 'CHILLED', mods: { haste: -10, dodge: -5 }, stack: CE_FREEZE_AT - 1, desc: 'Slowed by cold: -10% haste, -5% dodge per stack. A third stack freezes.' },
  momentum: { name: 'MOMENTUM', good: true, mods: { crit: 2, dmg: 2 }, stack: 10, desc: 'Each critical hit: +2% crit chance and +2% damage, up to 10 stacks.' },
});
if (BUFFS.shocked && !BUFFS.shocked.stack) BUFFS.shocked.stack = 5;

const isBoss = u => !!(u && (u.boss || u.bossId));
const unitAlive = u => (typeof alive === 'function' ? alive(u) : true);
const P0 = Battle.prototype;
const apply0 = P0.applyDamage;
P0.applyDamage = function (src, tgt, amt, type, opt = {}) {
  if (!src || !tgt || amt <= 0 || opt.tick || opt.reflect || opt.aura || opt.ceSkip) return apply0.call(this, src, tgt, amt, type, opt);
  const boss = isBoss(tgt), current = (tgt.effects || []).find(e => e.id === 'chilled');
  const r = resolveHit(type, opt, boss, { stacks: current ? current.stacks || 1 : 0, hits: src.ceHits || 0 }, R());
  src.ceHits = (src.ceHits || 0) + 1;
  const dealt = apply0.call(this, src, tgt, r.overpower ? overpowerDamage(amt) : amt, type, opt);
  const notes = [];
  if (r.overpower && dealt > 0) notes.push('OVERPOWER');
  if (dealt > 0 && unitAlive(tgt)) {
    if (r.ailment) { addEffect(tgt, { id: r.ailment, rounds: CE_ROUNDS, src: src.id, lvl: (src.ch ? src.ch.lvl : src.lvl) || 1 }); notes.push(CE_NAMES[r.ailment] || r.ailment.toUpperCase()); }
    if (r.freeze) { removeEffect(tgt, 'chilled'); addEffect(tgt, { id: 'stunned', rounds: 1, src: src.id }); notes.push('FROZEN'); }
    if (r.vulnerable) { removeEffect(tgt, 'chilled'); addEffect(tgt, { id: 'vulnerable', rounds: 2, src: src.id }); notes.push('VULNERABLE'); }
    if (r.stun && !r.freeze) addEffect(tgt, { id: 'stunned', rounds: 1, src: src.id });
  }
  if (r.momentum && dealt > 0 && unitAlive(src)) addEffect(src, { id: 'momentum', rounds: CE_ROUNDS });
  // one floating word per hit, the biggest event first
  const shown = ['FROZEN', 'OVERPOWER', 'VULNERABLE'].find(n => notes.includes(n)) || notes[notes.length - 1];
  if (shown && typeof this.note === 'function') { try { this.note(tgt, shown); } catch (_) {} }
  return dealt;
};
const cond0 = P0.spellCond;
if (cond0) P0.spellCond = function (u, sp, t, dc, fromDmg) {
  const before = (t.effects || []).some(e => sp && e.id === sp.cond);
  const out = cond0.apply(this, arguments);
  if (sp && sp.cond && !before && (t.effects || []).some(e => e.id === sp.cond) && unitAlive(t)) addEffect(t, { id: 'vulnerable', rounds: 2, src: u && u.id });
  return out;
};

// battle panel pip: the unit's most-stacked ailment or momentum, as a colour and a stack count
const CE_COLOURS = { bleeding: '#b02020', burning: '#e06010', venom: '#40a030', chilled: '#60b0f0', shocked: '#e0d040', doomed: '#7a4a9a', vulnerable: '#d070a0', weakened: '#909090', sundered: '#a08060', momentum: '#f0c040' };
window.ailmentPip = u => {
  const list = ((u && u.effects) || []).filter(e => CE_COLOURS[e.id]);
  if (!list.length) return null;
  const e = list.slice().sort((a, b) => (b.stacks || 1) - (a.stacks || 1))[0];
  return { id: e.id, colour: CE_COLOURS[e.id], n: Math.min(9, e.stacks || 1) };
};

// codex page (Character Details > COMBAT EFFECTS)
const CODEX = [
  ['TAGS', 'Every hit is an ATTACK or a SPELL, has a damage family (PHYSICAL, FIRE, COLD, LIGHTNING, POISON, SHADOW, HOLY, PSYCHIC, FORCE) and may be CRITICAL.'],
  ...Object.entries(CE_AILMENTS).map(([fam, [id, base, crit]]) => [`${fam}: ${(BUFFS[id] || { name: id }).name}`,
    `${Math.round(base * 100)}% chance per spell hit${crit !== base ? ` (${Math.round(crit * 100)}% on crits)` : ''}, 80% of that for weapon hits, half on bosses. ${(BUFFS[id] && BUFFS[id].desc) || ''}`.trim()]),
  ['FREEZE', `${CE_FREEZE_AT} cold hits freeze a foe for a round. Bosses become VULNERABLE instead.`],
  ['OVERPOWER', `Every ${CE_OVERPOWER_EVERY}th direct hit deals +${Math.round((CE_OVERPOWER_MULT - 1) * 100)}% damage and stuns non-bosses for a round.`],
  ['MOMENTUM', 'Critical hits stack +2% crit and +2% damage, up to 10, for 3 rounds.'],
  ['VULNERABLE', 'Takes 25% more damage. Control spells that land make their target vulnerable for 2 rounds.'],
];
class CombatEffectsScene extends ListScene {
  constructor() { super(9); }
  items() { return CODEX; }
  update() {
    this.navList();
    if (P('b')) { SFX.back(); removeScene(this); return; }
    if (P('a')) { const e = CODEX[this.i]; SFX.select(); say([e[0], e[1]]); }
  }
  draw() {
    fill(0, 0, W, H, 0); hdr();
    text('COMBAT EFFECTS', 4, 13, 'gold'); textR(`${CODEX.length}`, 156, 13, 2);
    for (let r = 0; r < this.rows; r++) {
      const k = this.top + r, e = CODEX[k]; if (!e) break;
      const y = 23 + r * 11; if (k === this.i) fill(2, y - 2, 152, 10, 1);
      text(e[0], 6, y, k === this.i ? 'gold' : 3, 1, 146);
    }
    this.scrollbar(155, 23, 98);
    text('A:READ', 3, 136, 'gold'); textR('B:BACK', 157, 136, 2);
  }
}
window.CombatEffectsScene = CombatEffectsScene;
window.MENU_HELP_EXTRA = Object.assign(window.MENU_HELP_EXTRA || {}, { 'COMBAT EFFECTS': 'Ailments, freeze, overpower, momentum and vulnerable: how hits work in battle.' });
})();
