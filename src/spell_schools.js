'use strict';
(() => { // own scope: every module loads as a classic script sharing one global scope
// ================================================================ SPELL SCHOOL MASTERY 1-100 (MAIN MENU > SPELL SCHOOLS)
// Every character masters each of the 8 spell schools from level 1 to 100 by casting that school's spells.
//   * RANKS: ten named ranks of ten levels (INITIATE ... ASCENDANT).
//   * SCHOOL STAT & SUB-SCHOOLS: each school has its own stat (EVOCATION, NECROMANCY ...) and three SUB-SCHOOLS
//     (STORM: FIRE / FROST / LIGHTNING ...). Every spell belongs to one sub-school, worked out from its data.
//   * CATEGORIES: every spell has a CATEGORY and SUB-CATEGORY (DAMAGE > AREA, CONTROL > BIND ...), and each category
//     scales with mastery in its own way:
//       DAMAGE   +0.5% spell power per level                 HEALING  +0.6% healing per level
//       CONTROL  +1 save DC per 20 levels, +1 round per 34    WARD     +1 round per 20 levels
//       CONJURE  +0.5% kill / summon threshold per level      UTILITY  +1 save DC per 25 levels
//     Damaging spells that force a save also get the CONTROL save DC bonus.
//   * CLASS AFFINITY: a class's PRIMARY school is where most of its spells are (1.5x mastery XP, +10% potency there),
//     its SECONDARY school the next (1.25x XP). Non-casting classes have no affinity.
//   * SUBCLASS SPECIALISATION: each subclass of a casting class specialises in one sub-school of its primary school,
//     chosen among the sub-schools the class actually has spells in (most spells first; the class's subclasses take
//     different ones when there are two or more): +15% potency and +1 save DC on those spells.
//   * XP per cast: 10 + 5 x spell level, x (1 + hero level / 100), x affinity. Level n needs round(20 x n^1.2) XP.
// Pure rules are exported as GBQSpellSchools for tests; the game wiring runs only inside the game.

const SS_MAX = 100;
const SS_RANKS = ['INITIATE', 'APPRENTICE', 'ADEPT', 'SCHOLAR', 'MAGUS', 'SAVANT', 'MASTER', 'GRANDMASTER', 'ARCHMAGE', 'ASCENDANT'];
// per school: its stat and three sub-schools; a sub-school claims spells by damage type, condition, buff or effect
const SS_SCHOOLS = {
  aegis: { stat: 'WARDING', subs: [
    { id: 'bulwark', name: 'BULWARK', buffs: ['ac', 'barrier', 'mirror'] },
    { id: 'banishment', name: 'BANISHMENT', conds: ['banished', 'silenced'], effs: ['kill'] },
    { id: 'sanctum', name: 'SANCTUM', dts: ['radiant', 'force'], effs: ['cleanse', 'heal'] }] },
  calling: { stat: 'CONJURATION', subs: [
    { id: 'light', name: 'LIGHT', effs: ['heal', 'cleanse'], dts: ['radiant'] },
    { id: 'summoning', name: 'SUMMONING', effs: ['summon', 'revive'], buffs: ['host'] },
    { id: 'tempest', name: 'TEMPEST', dts: ['lightning', 'thunder', 'piercing', 'fire', 'cold'] }] },
  omen: { stat: 'DIVINATION', subs: [
    { id: 'foresight', name: 'FORESIGHT', buffs: ['bless', 'foresight'] },
    { id: 'marking', name: 'MARKING', conds: ['marked', 'outlined'] },
    { id: 'revelation', name: 'REVELATION', dts: ['psychic', 'radiant', 'force'], effs: ['cleanse'] }] },
  thrall: { stat: 'ENCHANTMENT', subs: [
    { id: 'charm', name: 'CHARM', conds: ['charmed', 'dominated', 'beast'] },
    { id: 'slumber', name: 'SLUMBER', effs: ['sleep'], conds: ['asleep', 'paralyzed', 'stunned'] },
    { id: 'mindlash', name: 'MINDLASH', dts: ['psychic', 'thunder'], conds: ['frightened'] }] },
  storm: { stat: 'EVOCATION', subs: [
    { id: 'fire', name: 'FIRE', dts: ['fire', 'radiant'] },
    { id: 'frost', name: 'FROST', dts: ['cold'] },
    { id: 'lightning', name: 'LIGHTNING', dts: ['lightning', 'thunder', 'force', 'psychic'] }] },
  veil: { stat: 'ILLUSION', subs: [
    { id: 'fear', name: 'FEAR', conds: ['frightened'] },
    { id: 'shadow', name: 'SHADOW', conds: ['invisible'], buffs: ['trueveil', 'mirror', 'invisible'] },
    { id: 'phantasm', name: 'PHANTASM', dts: ['psychic', 'necrotic'], conds: ['blinded'] }] },
  grave: { stat: 'NECROMANCY', subs: [
    { id: 'death', name: 'DEATH', dts: ['necrotic'], effs: ['kill'] },
    { id: 'blight', name: 'BLIGHT', conds: ['cursed', 'poisoned', 'blinded'], dts: ['poison', 'acid'] },
    { id: 'renewal', name: 'RENEWAL', effs: ['heal', 'revive'] }] },
  flux: { stat: 'TRANSMUTATION', subs: [
    { id: 'shape', name: 'SHAPE', conds: ['beast'], buffs: ['wildshape'] },
    { id: 'tempo', name: 'TEMPO', buffs: ['haste'], conds: ['restrained', 'paralyzed', 'stunned'] },
    { id: 'earth', name: 'EARTH', dts: ['piercing', 'bludgeoning', 'slashing', 'acid', 'poison', 'fire', 'cold'] }] },
};
const SS_IDS = Object.keys(SS_SCHOOLS);
// effect categories and how each one scales with mastery level L
const SS_CATEGORIES = {
  DAMAGE: { subs: ['BOLT', 'BLAST', 'BARRAGE', 'AREA'], bonus: L => ({ power: L * 0.5 }) },
  HEALING: { subs: ['MEND', 'MASS', 'RENEWAL'], bonus: L => ({ heal: L * 0.6 }) },
  CONTROL: { subs: ['HEX', 'BIND', 'CHARM', 'SLUMBER'], bonus: L => ({ dc: Math.floor(L / 20), dur: Math.floor(L / 34) }) },
  WARD: { subs: ['SHIELD', 'EMPOWER'], bonus: L => ({ dur: Math.floor(L / 20) }) },
  CONJURE: { subs: ['SUMMON', 'RAISE', 'DOOM'], bonus: L => ({ doom: L * 0.5 }) },
  UTILITY: { subs: ['CLEANSE'], bonus: L => ({ dc: Math.floor(L / 25) }) },
};
const SS_HEX = ['frightened', 'cursed', 'marked', 'outlined', 'blinded', 'silenced', 'poisoned'];
const SS_BIND = ['restrained', 'paralyzed', 'stunned', 'banished'];
const SS_SHIELD = ['ac', 'barrier', 'mirror'];

// category and sub-category of a spell, from its data
function spellCategory(sp) {
  const e = sp && sp.eff, many = sp && (sp.t === 'enemies' || sp.t === 'allies');
  if (e === 'dmg') return { cat: 'DAMAGE', sub: sp.beams || sp.rays ? 'BARRAGE' : many ? 'AREA' : sp.atk ? 'BOLT' : 'BLAST' };
  if (e === 'heal') return { cat: 'HEALING', sub: sp.regen || sp.cleanse ? 'RENEWAL' : many ? 'MASS' : 'MEND' };
  if (e === 'sleep') return { cat: 'CONTROL', sub: 'SLUMBER' };
  if (e === 'cond') return { cat: 'CONTROL', sub: SS_BIND.includes(sp.cond) ? 'BIND' : SS_HEX.includes(sp.cond) ? 'HEX' : 'CHARM' };
  if (e === 'buff') return { cat: 'WARD', sub: SS_SHIELD.includes(sp.buff) ? 'SHIELD' : 'EMPOWER' };
  if (e === 'summon') return { cat: 'CONJURE', sub: 'SUMMON' };
  if (e === 'revive') return { cat: 'CONJURE', sub: 'RAISE' };
  if (e === 'kill') return { cat: 'CONJURE', sub: 'DOOM' };
  return { cat: 'UTILITY', sub: 'CLEANSE' };
}
// sub-school of a spell inside its school: the first sub-school whose damage type, condition, buff or effect matches
function spellSubSchool(sp) {
  const S = sp && SS_SCHOOLS[sp.school]; if (!S) return null;
  const hit = sub => (sub.dts || []).includes(sp.dt) || (sub.conds || []).includes(sp.cond) || (sub.buffs || []).includes(sp.buff) || (sub.effs || []).includes(sp.eff);
  const order = sp.eff === 'dmg' ? ['dts', 'conds', 'effs', 'buffs'] : ['conds', 'buffs', 'effs', 'dts'];
  for (const key of order) { const s = S.subs.find(x => (x[key] || []).includes(key === 'dts' ? sp.dt : key === 'conds' ? sp.cond : key === 'buffs' ? sp.buff : sp.eff)); if (s) return s.id; }
  return (S.subs.find(hit) || S.subs[0]).id;
}
const ssNeed = n => Math.round(20 * Math.pow(Math.max(1, n), 1.2)); // XP from level n to n + 1
const ssRank = L => SS_RANKS[Math.max(0, Math.min(9, Math.ceil(Math.max(1, L) / 10) - 1))];
const ssState = (c, school) => { const s = c && c.schools && c.schools[school]; return { lvl: Math.max(1, Math.min(SS_MAX, Math.floor(Number(s && s.lvl) || 1))), xp: Math.max(0, Math.floor(Number(s && s.xp) || 0)) }; };
// class affinity from the class's spell list: primary = school with most spells, secondary = next (ties by name)
function classAffinity(clsId, spells) {
  const n = {};
  for (const sp of spells || []) if ((sp.cls || []).includes(clsId) && SS_SCHOOLS[sp.school]) n[sp.school] = (n[sp.school] || 0) + 1;
  const order = Object.keys(n).sort((a, b) => n[b] - n[a] || a.localeCompare(b));
  return { primary: order[0] || null, secondary: order[1] || null, counts: n };
}
// subclass specialisation: a sub-school of the class's primary school that the class has spells in (most first)
function subclassSpecialty(clsId, subIndex, primary, spells) {
  if (!primary || !SS_SCHOOLS[primary] || subIndex < 0) return null;
  const n = {};
  for (const sp of spells || []) if (sp.school === primary && (sp.cls || []).includes(clsId)) { const id = spellSubSchool(sp); n[id] = (n[id] || 0) + 1; }
  const order = SS_SCHOOLS[primary].subs.map(s => s.id).filter(id => n[id]).sort((a, b) => n[b] - n[a] || a.localeCompare(b));
  const pool = order.length ? order : SS_SCHOOLS[primary].subs.map(s => s.id);
  return pool[subIndex % pool.length];
}
const ssXpMult = (school, aff) => school === aff.primary ? 1.5 : school === aff.secondary ? 1.25 : 1;
const ssCastXp = (sp, heroLvl, mult = 1) => Math.round((10 + 5 * Math.max(0, Number(sp && sp.lvl) || 0)) * (1 + Math.max(1, heroLvl || 1) / 100) * mult);
// add XP to one school state (pure): returns { lvl, xp, gained } with levels gained
function ssAddXp(state, amount) {
  let { lvl, xp } = state, gained = 0;
  xp += Math.max(0, Math.round(amount));
  while (lvl < SS_MAX && xp >= ssNeed(lvl)) { xp -= ssNeed(lvl); lvl++; gained++; }
  if (lvl >= SS_MAX) xp = 0;
  return { lvl, xp, gained };
}
// every bonus a cast gets from mastery, its school affinity and the caster's subclass specialisation
function ssCastBonus(level, sp, opts = {}) {
  const { cat, sub } = spellCategory(sp), b = { power: 0, heal: 0, dc: 0, dur: 0, doom: 0, ...SS_CATEGORIES[cat].bonus(level) };
  if (cat === 'DAMAGE' && sp.save) b.dc += Math.floor(level / 20);
  let potency = 0;
  if (opts.primary) potency += 10;
  if (opts.specialty && opts.specialty === spellSubSchool(sp)) { potency += 15; b.dc += 1; }
  b.power += potency; b.heal += potency;
  return { cat, sub, ...b };
}
// school stat value and substats shown on the school page (all derived from the level)
function ssStats(level, school) {
  const L = Math.max(1, Math.min(SS_MAX, level));
  return {
    stat: SS_SCHOOLS[school] ? SS_SCHOOLS[school].stat : school.toUpperCase(), statValue: L * 10,
    sub: { POWER: L * 0.5, HEALING: L * 0.6, FOCUS: Math.floor(L / 20), PERSISTENCE: Math.floor(L / 20), DOOM: L * 0.5 }
  };
}

if (typeof globalThis !== 'undefined') globalThis.GBQSpellSchools = {
  SS_MAX, SS_RANKS, SS_SCHOOLS, SS_IDS, SS_CATEGORIES, spellCategory, spellSubSchool, ssNeed, ssRank, ssState, classAffinity, subclassSpecialty,
  ssXpMult, ssCastXp, ssAddXp, ssCastBonus, ssStats,
};

// ---------------------------------------------------------------- game wiring
if (typeof window === 'undefined' || typeof SPELLS === 'undefined' || typeof CLASSES === 'undefined') return;

const affinityOf = c => classAffinity(c && c.cls, SPELLS);
function specialtyOf(c) {
  const cls = c && CLASSES[c.cls]; if (!cls || !c.sub) return null;
  return subclassSpecialty(c.cls, (cls.subs || []).findIndex(s => s.id === c.sub), affinityOf(c).primary, SPELLS);
}
const subName = (school, id) => ((SS_SCHOOLS[school] || { subs: [] }).subs.find(s => s.id === id) || { name: '-' }).name;
// battle hook (src/combat.js castSpell): bonuses for this cast
window.schoolCastBonus = (c, sp) => {
  if (!c || !sp || !SS_SCHOOLS[sp.school]) return null;
  const aff = affinityOf(c);
  return ssCastBonus(ssState(c, sp.school).lvl, sp, { primary: aff.primary === sp.school, specialty: specialtyOf(c) });
};
// battle hook: mastery XP for a cast; announces new levels and ranks
window.schoolGainXp = (c, sp) => {
  if (!c || !sp || !SS_SCHOOLS[sp.school] || sp.id && String(sp.id).startsWith('skill_')) return null;
  const school = sp.school, before = ssState(c, school), aff = affinityOf(c);
  const r = ssAddXp(before, ssCastXp(sp, c.lvl, ssXpMult(school, aff)));
  c.schools = c.schools || {}; c.schools[school] = { lvl: r.lvl, xp: r.xp };
  if (r.gained && c === G && typeof toast === 'function') {
    const rankUp = ssRank(r.lvl) !== ssRank(before.lvl);
    toast(`${SCHOOLS[school].name} ${r.lvl}`, rankUp ? `RANK: ${ssRank(r.lvl)}` : `${SS_SCHOOLS[school].stat} MASTERY`, null, 'buff');
  }
  return r;
};
window.spellCategory = spellCategory;
window.spellSubSchool = spellSubSchool;

const statText = (k, v) => `${k} ${k === 'FOCUS' || k === 'PERSISTENCE' ? '+' + v : '+' + (Math.round(v * 10) / 10) + '%'}`;
class SpellSchoolsScene extends ListScene {
  constructor(c) { super(8); this.c = c || G; this.school = null; this.page = 0; }
  items() { return this.school ? SPELLS.filter(sp => sp.school === this.school) : SS_IDS; }
  update() {
    this.navList();
    if (this.school && (P('left') || P('right'))) { // move between schools while inside one
      const k = SS_IDS.indexOf(this.school) + (P('right') ? 1 : SS_IDS.length - 1);
      this.school = SS_IDS[k % SS_IDS.length]; this.i = 0; this.top = 0; SFX.cursor(); return;
    }
    if (P('b')) { SFX.back(); if (this.school) { this.i = SS_IDS.indexOf(this.school); this.top = 0; this.school = null; return; } removeScene(this); return; }
    if (P('select') && this.school) { this.page = (this.page + 1) % 2; SFX.select(); return; }
    if (!P('a')) return;
    if (!this.school) { SFX.select(); this.school = SS_IDS[this.i]; this.i = 0; this.top = 0; this.page = 0; return; }
    const sp = this.items()[this.i]; if (!sp) return;
    const { cat, sub } = spellCategory(sp), b = window.schoolCastBonus(this.c, sp);
    const lines = [`${sp.name}: ${cat} > ${sub}`, `SUB-SCHOOL ${subName(sp.school, spellSubSchool(sp))}${sp.lvl ? `  LEVEL ${sp.lvl}` : '  CANTRIP'}`];
    const bonus = [b.power ? `POWER +${Math.round(b.power)}%` : '', b.heal && cat === 'HEALING' ? `HEAL +${Math.round(b.heal)}%` : '', b.dc ? `DC +${b.dc}` : '', b.dur ? `+${b.dur} ROUNDS` : '', b.doom && cat === 'CONJURE' ? `THRESHOLD +${Math.round(b.doom)}%` : ''].filter(x => x && !(x.startsWith('POWER') && cat !== 'DAMAGE'));
    lines.push(bonus.length ? 'MASTERY: ' + bonus.join(', ') : 'MASTERY: NO BONUS YET');
    say(lines);
  }
  draw() {
    fill(0, 0, W, H, 0); hdr();
    const c = this.c, aff = affinityOf(c), spec = specialtyOf(c);
    if (!this.school) {
      text('SPELL SCHOOLS', 4, 13, 'gold'); textR(c.name || '', 156, 13, 2, 1, 70);
      SS_IDS.forEach((id, k) => {
        const y = 23 + k * 11, st = ssState(c, id), sel = k === this.i;
        if (sel) fill(2, y - 2, 154, 10, 1);
        text(SCHOOLS[id].name, 6, y, id === aff.primary ? 'gold' : 3);
        text(id === aff.primary ? 'P' : id === aff.secondary ? 'S' : '', 58, y, 'gold');
        text(`${st.lvl}`, 70, y, 3); text(ssRank(st.lvl).slice(0, 11), 88, y, 2, 1, 66);
        fill(70, y + 7, 84, 1, 2); fill(70, y + 7, Math.round(84 * st.lvl / SS_MAX), 1, 'gold');
      });
      fill(0, 111, W, 33, 0);
      text(aff.primary ? `PRIMARY ${SCHOOLS[aff.primary].name}  2ND ${aff.secondary ? SCHOOLS[aff.secondary].name : '-'}` : 'NO SPELL AFFINITY', 4, 114, 2, 1, 152);
      text(spec ? `SPECIALTY ${subName(aff.primary, spec)}` : 'NO SUBCLASS SPECIALTY', 4, 123, 2, 1, 152);
      text('A:OPEN', 3, 136, 'gold'); textR('B:BACK', 157, 136, 2);
      return;
    }
    const id = this.school, st = ssState(c, id), S = SS_SCHOOLS[id], stats = ssStats(st.lvl, id);
    text(SCHOOLS[id].name, 4, 13, 'gold'); textR(`${st.lvl}/${SS_MAX} ${ssRank(st.lvl)}`, 156, 13, 3, 1, 96);
    fill(4, 21, 152, 2, 2); fill(4, 21, st.lvl >= SS_MAX ? 152 : Math.round(152 * st.xp / ssNeed(st.lvl)), 2, 'gold');
    if (this.page === 1) {
      text(`${stats.stat} ${stats.statValue}`, 6, 27, 'gold');
      Object.entries(stats.sub).forEach(([k, v], i) => text(statText(k, v), 6, 37 + i * 9, 3));
      text('SUB-SCHOOLS', 6, 85, 'gold');
      S.subs.forEach((s, i) => { const n = SPELLS.filter(sp => sp.school === id && spellSubSchool(sp) === s.id).length; text(`${s.name} ${n}${spec === s.id ? ' *' : ''}`, 6 + (i % 2) * 76, 94 + Math.floor(i / 2) * 9, spec === s.id ? 'gold' : 2); });
      text(id === aff.primary ? 'PRIMARY: 1.5X XP, +10%' : id === aff.secondary ? 'SECONDARY: 1.25X XP' : 'NO CLASS AFFINITY', 6, 116, 2, 1, 150);
    } else {
      const L = this.items();
      if (!L.length) textC('NO SPELLS IN THIS SCHOOL.', 80, 60, 2);
      for (let r = 0; r < this.rows; r++) {
        const k = this.top + r, sp = L[k]; if (!sp) break;
        const y = 27 + r * 11, sel = k === this.i, { cat, sub } = spellCategory(sp);
        if (sel) fill(2, y - 2, 152, 11, 1);
        text(sp.name, 6, y, (sp.cls || []).includes(c.cls) ? 3 : 2, 1, 88);
        text(sub, 96, y, spellSubSchool(sp) === spec ? 'gold' : 2, 1, 58);
      }
      this.scrollbar(155, 27, 86);
    }
    fill(0, 135, W, 9, 0);
    text(this.page === 1 ? 'SEL:SPELLS' : 'A:INFO SEL:STATS', 3, 136, 'gold'); textR('<>:SCHOOL', 157, 136, 2);
  }
}
window.SpellSchoolsScene = SpellSchoolsScene;

if (typeof MainMenu !== 'undefined') {
  const i0 = MainMenu.prototype.items;
  MainMenu.prototype.items = function () {
    const L = i0.apply(this, arguments);
    if (!L.includes('SPELL SCHOOLS')) { const at = ['SPELLBOOK', 'SPELLS', 'SKILLS'].map(n => L.indexOf(n)).find(i => i >= 0); L.splice(at >= 0 ? at + 1 : Math.min(3, L.length), 0, 'SPELL SCHOOLS'); }
    return L;
  };
  const u0 = MainMenu.prototype.update;
  MainMenu.prototype.update = function () { if (P('a') && this.items()[this.i] === 'SPELL SCHOOLS') { SFX.select(); return push(new SpellSchoolsScene()); } return u0.apply(this, arguments); };
}
window.MENU_HELP_EXTRA = Object.assign(window.MENU_HELP_EXTRA || {}, { 'SPELL SCHOOLS': 'Master the 8 schools from 1 to 100: ranks, sub-schools, spell categories and class affinity.' });
})();
