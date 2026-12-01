'use strict';
(() => { // own scope: every module loads as a classic script sharing one global scope
// ================================================================ TEMPERING & MASTERWORK (MAIN MENU > TEMPERING / MASTERWORK)
// Full screens for the two action-RPG crafting systems the OCCULTIST introduced (src/d4_gear.js).
// TEMPERING
//   * 12 RECIPES in four families (OFFENSIVE, DEFENSIVE, UTILITY, ELEMENTAL). Each recipe lists the stats it can
//     roll and the gear it fits (weapons, armour, jewellery); some need a hero level.
//   * Every item has 2 TEMPER SLOTS. Tempering an empty slot rolls one of the recipe's stats, with a value from
//     60% to 100% of its range (scaled by item level).
//   * REROLL a slot to roll its recipe again. Each item has 5 TEMPER DURABILITY; every reroll uses one, and at 0
//     the tempers are locked in. Older tempers (from the Occultist) still count towards the 2 slots.
//   * TEMPER LEVEL 1-100: a tempered item starts at level 1; each level adds 3% to its temper lines (x3.97 at 100),
//     and every 25 levels restores one point of temper durability. Ten tiers of ten levels share the masterwork
//     tier names and hero-level gates; levels cost gold and scrap, plus shards above 50 and an ember soul every
//     tenth level above 80.
//   * COST of a temper: gold 100 + 5 x ilvl (rerolls 60%) and 4 scrap; ELEMENTAL recipes also take 1 glimmer shard.
// MASTERWORK 1-100
//   * 100 RANKS in ten tiers of ten (BRONZE, IRON, STEEL, SILVER, GOLD, PLATINUM, MITHRIL, ADAMANT, CELESTIAL,
//     DIVINE), each tier gated by hero level (1 / 10 / 20 / 30 / 40 / 55 / 70 / 85 / 100 / 120). Each rank adds 1% to
//     the item's affixes and tempers; every tenth rank is CRITICAL and adds a further 25% to one affix.
//   * COST: gold, scrap, glimmer shards from rank 31, an ember soul every fifth rank from 61, a star shard from 91.
//   * RESET returns an item to rank 0 (its original affixes) for gold, to chase better critical rolls.
//   * Items masterworked under the old 12-rank rule convert on sight: rank x 5 (old 5%/rank = new 1%/rank).
// Saves keep working: masterwork still rewrites affixes from it.mwBase like the Occultist did, and new tempers
// live in it.temper (counted in it.tempers too). Pure rules are exported as GBQTemperMasterwork for tests.

const TM_SLOTS = 2, TM_DURABILITY = 5, MW_RANKS = 100, MW_STEP = 0.01, MW_CRIT = 0.25, TL_MAX = 100, TL_STEP = 0.03;
const TM_GEAR = ['weapon', 'armor', 'wondrous'];
// recipe: family, display name, [stat, low, high] (values before item-level scaling), gear kinds, hero level
const TEMPER_RECIPES = {
  weapon_mastery: { fam: 'OFFENSIVE', name: 'WEAPON MASTERY', stats: [['dmg', 3, 7], ['critdmg', 6, 14], ['hit', 1, 2]], kinds: ['weapon'], lvl: 1 },
  precision: { fam: 'OFFENSIVE', name: 'PRECISION', stats: [['crit', 1, 4], ['critdmg', 5, 12]], kinds: ['weapon', 'wondrous'], lvl: 1 },
  tempo: { fam: 'OFFENSIVE', name: 'TEMPO', stats: [['haste', 2, 5], ['dmg', 2, 5]], kinds: ['weapon', 'wondrous'], lvl: 15 },
  bulwark: { fam: 'DEFENSIVE', name: 'BULWARK', stats: [['hp', 10, 24], ['acb', 1, 1], ['block', 1, 4]], kinds: ['armor'], lvl: 1 },
  evasion: { fam: 'DEFENSIVE', name: 'EVASION', stats: [['dodge', 1, 4], ['resist', 2, 5]], kinds: ['armor', 'wondrous'], lvl: 1 },
  fortitude: { fam: 'DEFENSIVE', name: 'FORTITUDE', stats: [['hp', 14, 30], ['resist', 3, 6]], kinds: ['armor', 'wondrous'], lvl: 20 },
  fortune: { fam: 'UTILITY', name: 'FORTUNE', stats: [['mf', 4, 10], ['gf', 4, 10]], kinds: ['wondrous', 'armor'], lvl: 1 },
  vitality: { fam: 'UTILITY', name: 'VITALITY', stats: [['leech', 1, 2], ['heal', 3, 7]], kinds: TM_GEAR, lvl: 10 },
  scholar: { fam: 'UTILITY', name: 'SCHOLAR', stats: [['xp', 3, 6], ['heal', 2, 5]], kinds: ['wondrous'], lvl: 1 },
  inferno: { fam: 'ELEMENTAL', name: 'INFERNO', stats: [['fire', 5, 11]], kinds: ['weapon', 'wondrous'], lvl: 10 },
  tempest: { fam: 'ELEMENTAL', name: 'TEMPEST', stats: [['lightning', 5, 11], ['cold', 5, 11]], kinds: ['weapon', 'wondrous'], lvl: 25 },
  umbral: { fam: 'ELEMENTAL', name: 'UMBRAL', stats: [['necrotic', 5, 11], ['radiant', 5, 11]], kinds: ['weapon', 'wondrous'], lvl: 40 },
};
const TEMPER_FAMILIES = ['OFFENSIVE', 'DEFENSIVE', 'UTILITY', 'ELEMENTAL'];
const MW_TIER_NAMES = ['BRONZE', 'IRON', 'STEEL', 'SILVER', 'GOLD', 'PLATINUM', 'MITHRIL', 'ADAMANT', 'CELESTIAL', 'DIVINE'];
const MW_TIER_LEVEL = [1, 10, 20, 30, 40, 55, 70, 85, 100, 120];
const MW_TIERS = MW_TIER_NAMES.map((name, i) => ({ name, from: i * 10 + 1, to: i * 10 + 10, lvl: MW_TIER_LEVEL[i] }));

const tmIsGear = it => !!it && TM_GEAR.includes(it.kind);
const tmScale = it => 1 + Math.max(1, Number(it && it.ilvl) || 1) / 60;
const tmTempers = it => Array.isArray(it && it.temper) ? it.temper.filter(t => t && TEMPER_RECIPES[t.r]) : [];
// tempers made by the old Occultist menu were merged into affixes; they still use up slots
const tmLegacy = it => Math.max(0, Math.min(TM_SLOTS, Math.floor(Number(it && it.tempers) || 0) - tmTempers(it).length));
const tmFreeSlots = it => Math.max(0, TM_SLOTS - tmLegacy(it) - tmTempers(it).length);
const tmDurability = it => it && it.temperDur != null ? Math.max(0, Math.min(TM_DURABILITY, Math.floor(Number(it.temperDur) || 0))) : TM_DURABILITY;
const tmRecipesFor = (it, heroLvl = 9999) => Object.entries(TEMPER_RECIPES).filter(([, r]) => tmIsGear(it) && r.kinds.includes(it.kind) && heroLvl >= r.lvl).map(([id]) => id);
// value of one recipe stat at roll quality q in [0, 1] (60%..100% of the range, scaled by item level)
function tmValue(it, recipeId, stat, q) {
  const line = (TEMPER_RECIPES[recipeId] || { stats: [] }).stats.find(s => s[0] === stat);
  if (!line) return 0;
  const [, lo, hi] = line, quality = 0.6 + 0.4 * Math.max(0, Math.min(1, q));
  const raw = (lo + (hi - lo) * quality) * (stat === 'acb' ? 1 : tmScale(it));
  return Math.max(1, Math.round(raw));
}
// roll a temper line: r1 picks the stat, r2 the quality
function tmRoll(it, recipeId, r1, r2) {
  const rec = TEMPER_RECIPES[recipeId]; if (!rec) throw new Error('unknown recipe');
  const [stat] = rec.stats[Math.min(rec.stats.length - 1, Math.floor(r1 * rec.stats.length))];
  return { r: recipeId, s: stat, v: tmValue(it, recipeId, stat, r2) };
}
const tmCost = (it, reroll = false, recipeId = null) => {
  const lv = Math.max(1, Number(it && it.ilvl) || 1), elemental = recipeId && TEMPER_RECIPES[recipeId] && TEMPER_RECIPES[recipeId].fam === 'ELEMENTAL';
  return { gold: Math.round((100 + lv * 5) * (reroll ? 0.6 : 1)), scrap: 4, shard: elemental ? 1 : 0 };
};
// why a temper (slot === null) or a reroll of slot n can't happen; null when it can
function tmBlock(it, recipeId, slot, heroLvl, inv, gold) {
  if (!tmIsGear(it)) return 'Only gear can be tempered.';
  const rec = TEMPER_RECIPES[recipeId]; if (!rec) return 'Unknown recipe.';
  if (!rec.kinds.includes(it.kind)) return `${rec.name} does not fit this item.`;
  if ((heroLvl || 0) < rec.lvl) return `${rec.name} needs hero level ${rec.lvl}.`;
  if (slot == null && !tmFreeSlots(it)) return 'Both temper slots are used. Reroll one instead.';
  if (slot != null) { if (!tmTempers(it)[slot]) return 'That slot has no temper to reroll.'; if (!tmDurability(it)) return 'No temper durability left: these tempers are final.'; }
  const c = tmCost(it, slot != null, recipeId), have = inv || {};
  if ((have.scrap || 0) < c.scrap) return `Needs ${c.scrap} scrap.`;
  if ((have.shard || 0) < c.shard) return `Needs ${c.shard} glimmer shard.`;
  if ((gold || 0) < c.gold) return `Needs ${c.gold} G.`;
  return null;
}
// temper stats as [[stat, value]], boosted by the item's masterwork rank
// masterwork rank 0-100; items from the old 12-rank rule (no mwv marker) read as rank x 5
const mwLegacy = it => !!it && Number(it.mw) > 0 && it.mwv !== 2;
const tmRank = it => { const r = Math.floor(Number(it && it.mw) || 0); return Math.max(0, Math.min(MW_RANKS, mwLegacy(it) ? r * 5 : r)); };
const tlLevel = it => tmTempers(it).length ? Math.max(1, Math.min(TL_MAX, Math.floor(Number(it && it.tl) || 1))) : 0;
const tlFactor = it => 1 + TL_STEP * Math.max(0, tlLevel(it) - 1);
function tmStats(it) {
  const m = (1 + MW_STEP * tmRank(it)) * tlFactor(it), out = {};
  for (const t of tmTempers(it)) out[t.s] = (out[t.s] || 0) + Math.max(1, Math.round(t.v * m));
  return Object.entries(out);
}

// ---------------- masterwork
const mwTier = rank => MW_TIERS[Math.max(0, Math.min(9, Math.ceil(Math.max(1, rank) / 10) - 1))];
function mwCost(it, rank) { // cost of reaching `rank` (defaults to the next one)
  const k = rank == null ? tmRank(it) + 1 : rank, lv = Math.max(1, Number(it && it.ilvl) || 1);
  return {
    gold: Math.round((60 + lv * 3) * Math.pow(1.055, k - 1)),
    scrap: 2 + Math.ceil(k / 4),
    shard: k > 30 ? Math.ceil((k - 30) / 10) : 0,
    ember: k > 60 && k % 5 === 0 ? 1 : 0,
    star: k > 90 ? 1 : 0
  };
}
function mwBlock(it, heroLvl, inv, gold) {
  if (!tmIsGear(it)) return 'Only gear can be masterworked.';
  const base = it.mwBase || it.affixes || [];
  if (!base.length && !tmTempers(it).length) return 'This item has no affixes to improve.';
  const k = tmRank(it) + 1;
  if (k > MW_RANKS) return 'Fully masterworked (100).';
  const t = mwTier(k);
  if ((heroLvl || 0) < t.lvl) return `${t.name} ranks (${t.from}-${t.to}) need hero level ${t.lvl}.`;
  const c = mwCost(it, k), have = inv || {};
  if ((have.scrap || 0) < c.scrap) return `Needs ${c.scrap} scrap.`;
  if ((have.shard || 0) < c.shard) return `Needs ${c.shard} glimmer shards.`;
  if ((have.ember || 0) < c.ember) return 'Needs 1 ember soul.';
  if ((have.star_shard || 0) < c.star) return 'Needs 1 star shard.';
  if ((gold || 0) < c.gold) return `Needs ${c.gold} G.`;
  return null;
}
// affixes at a rank: base * (1 + 1% per rank + 25% per critical roll on that affix)
function mwAffixes(base, rank, crit) {
  return (base || []).map(([k, v], i) => [k, Math.max(1, Math.round(v * (1 + MW_STEP * rank + MW_CRIT * (crit || []).filter(c => c === i).length)))]);
}
// apply one rank (pure): returns { mw, mwv, mwBase, mwCrit, affixes, critIndex }
function mwApply(it, roll) {
  const base = it.mwBase ? it.mwBase.map(a => a.slice()) : (it.affixes || []).map(a => a.slice());
  const rank = tmRank(it) + 1, crit = (it.mwCrit || []).slice();
  let critIndex = null;
  if (rank % 10 === 0 && base.length) { critIndex = Math.min(base.length - 1, Math.floor(roll * base.length)); crit.push(critIndex); }
  return { mw: rank, mwv: 2, mwBase: base, mwCrit: crit, affixes: mwAffixes(base, rank, crit), critIndex };
}
const mwResetCost = it => Math.round(120 * Math.max(1, Math.ceil(tmRank(it) / 5)) * (1 + Math.max(1, Number(it && it.ilvl) || 1) / 20));
function mwReset(it) { const base = it.mwBase ? it.mwBase.map(a => a.slice()) : (it.affixes || []).map(a => a.slice()); return { mw: 0, mwv: 2, mwBase: null, mwCrit: [], affixes: base }; }

// ---------------- temper level
function tlCost(it, level) { // cost of reaching temper level `level` (defaults to the next one)
  const n = level == null ? tlLevel(it) + 1 : level, lv = Math.max(1, Number(it && it.ilvl) || 1);
  return {
    gold: Math.round(40 * Math.pow(n, 1.4) * (1 + lv / 40)),
    scrap: Math.ceil(n / 5),
    shard: n > 50 ? Math.ceil((n - 50) / 10) : 0,
    ember: n > 80 && n % 10 === 0 ? 1 : 0
  };
}
function tlBlock(it, heroLvl, inv, gold) {
  if (!tmTempers(it).length) return 'Temper this item first (TEMPER LEVEL raises its temper lines).';
  const n = tlLevel(it) + 1;
  if (n > TL_MAX) return 'Temper level is maxed (100).';
  const t = mwTier(n);
  if ((heroLvl || 0) < t.lvl) return `Temper levels ${t.from}-${t.to} need hero level ${t.lvl}.`;
  const c = tlCost(it, n), have = inv || {};
  if ((have.scrap || 0) < c.scrap) return `Needs ${c.scrap} scrap.`;
  if ((have.shard || 0) < c.shard) return `Needs ${c.shard} glimmer shards.`;
  if ((have.ember || 0) < c.ember) return 'Needs 1 ember soul.';
  if ((gold || 0) < c.gold) return `Needs ${c.gold} G.`;
  return null;
}
// raise one temper level (pure): new level and durability (every 25 levels restores one point)
function tlApply(it) {
  const n = tlLevel(it) + 1, dur = tmDurability(it);
  return { tl: n, temperDur: n % 25 === 0 ? Math.min(TM_DURABILITY, dur + 1) : dur };
}

if (typeof globalThis !== 'undefined') globalThis.GBQTemperMasterwork = {
  TM_SLOTS, TM_DURABILITY, MW_RANKS, MW_STEP, MW_CRIT, TL_MAX, TL_STEP, TEMPER_RECIPES, TEMPER_FAMILIES, MW_TIERS,
  tmIsGear, tmTempers, tmLegacy, tmFreeSlots, tmDurability, tmRecipesFor, tmValue, tmRoll, tmCost, tmBlock, tmStats,
  tmRank, mwLegacy, mwTier, mwCost, mwBlock, mwAffixes, mwApply, mwResetCost, mwReset,
  tlLevel, tlFactor, tlCost, tlBlock, tlApply,
};

// ---------------------------------------------------------------- game wiring
if (typeof window === 'undefined' || typeof ITEMS === 'undefined' || typeof SUBSTATS === 'undefined') return;

window.temperAffixes = it => tmStats(it);
if (typeof gearAffixes === 'function') {
  const g0 = gearAffixes;
  gearAffixes = function (c) {
    const s = g0.apply(this, arguments);
    for (const slot of SLOTS) { const it = c && c.eq && c.eq[slot]; if (!it || !tmTempers(it).length) continue; for (const [k, v] of tmStats(it)) s[k] = (s[k] || 0) + v; }
    return s;
  };
}
if (typeof itemScore === 'function') { const s0 = itemScore; itemScore = function (c, it) { return s0.apply(this, arguments) + tmTempers(it).length * 6 + tlLevel(it) * 0.5 + tmRank(it) * 0.5; }; }

const statName = k => (SUBSTATS[k] ? SUBSTATS[k].name : k.toUpperCase());
const statLine = ([k, v]) => `${statName(k)} +${v}${SUBSTATS[k] && SUBSTATS[k].unit === '%' ? '%' : ''}`;
const recipeLine = id => { const r = TEMPER_RECIPES[id]; return `${r.name}: ${r.stats.map(([k]) => statName(k)).join(' / ')}`; };
function gearPieces() {
  const out = [];
  for (const slot of SLOTS) { const it = G.eq[slot]; if (tmIsGear(it)) out.push({ it, eq: slot }); }
  for (const it of G.bag || []) if (tmIsGear(it)) out.push({ it, eq: null });
  return out;
}
function payFor(c) {
  G.gold -= c.gold; G.inv.scrap -= c.scrap || 0;
  if (c.shard) G.inv.shard -= c.shard;
  if (c.ember) G.inv.ember -= c.ember;
  if (c.star) G.inv.star_shard -= c.star;
}
const refresh = () => { const D = derive(G); G.hp = Math.min(G.hp, D.hpMax); saveGame(); };
const roll = () => (typeof R === 'function' ? R() : Math.random());

function temperInto(it, recipeId, slot) {
  const why = tmBlock(it, recipeId, slot, G.lvl, G.inv, G.gold); if (why) { SFX.error(); return say(why); }
  payFor(tmCost(it, slot != null, recipeId));
  const line = tmRoll(it, recipeId, roll(), roll()), list = tmTempers(it).slice();
  if (slot == null) list.push(line); else { list[slot] = line; it.temperDur = tmDurability(it) - 1; }
  it.temper = list; it.tempers = tmLegacy(it) + list.length;
  if (it.temperDur == null) it.temperDur = TM_DURABILITY;
  if (!it.tl) it.tl = 1;
  refresh(); SFX.temper();
  toast(slot == null ? 'TEMPERED' : 'REROLLED', statLine([line.s, line.v]), itemIcon(it), 'buff');
}

function raiseTemperLevel(it) {
  const why = tlBlock(it, G.lvl, G.inv, G.gold); if (why) { SFX.error(); return say(why); }
  payFor(tlCost(it));
  const before = tmDurability(it), r = tlApply(it);
  it.tl = r.tl; it.temperDur = r.temperDur;
  refresh(); SFX.temper();
  toast(`TEMPER LV ${r.tl}`, `TEMPERS +${Math.round(TL_STEP * (r.tl - 1) * 100)}%`, itemIcon(it), 'buff');
  if (r.temperDur > before) say([`TEMPER LEVEL ${r.tl}!`, 'One point of temper durability restored.']);
}
class TemperingScene extends ListScene {
  constructor() { super(6); }
  items() { return gearPieces(); }
  update() {
    this.navList();
    if (P('b')) { SFX.back(); removeScene(this); return; }
    const row = this.items()[this.i]; if (!row) return;
    const it = row.it;
    if (P('select')) return say(tmRecipesFor(it).map(id => `${recipeLine(id)}${G.lvl < TEMPER_RECIPES[id].lvl ? ` (LV${TEMPER_RECIPES[id].lvl})` : ''}`));
    if (!P('a')) return;
    const tempers = tmTempers(it), opts = [], acts = [];
    if (tmFreeSlots(it)) { opts.push('ADD TEMPER'); acts.push(['add']); }
    tempers.forEach((t, i) => { opts.push(`REROLL ${i + 1}: ${statName(t.s).slice(0, 10)}`); acts.push(['reroll', i]); });
    if (tempers.length && tlLevel(it) < TL_MAX) { opts.push(`TEMPER LEVEL ${tlLevel(it) + 1}`); acts.push(['level']); }
    if (!opts.length) { SFX.error(); return say(tmLegacy(it) ? 'Both slots hold older tempers, which cannot be rerolled.' : 'Nothing to temper.'); }
    opts.push('CANCEL');
    choose(opts, k => {
      const act = acts[k]; if (!act) return;
      if (act[0] === 'level') return raiseTemperLevel(it);
      if (act[0] === 'reroll') {
        const t = tempers[act[1]], c = tmCost(it, true, t.r);
        return choose([`REROLL (${c.gold}G ${c.scrap}SCRAP${c.shard ? ' 1SH' : ''})`, 'BACK'], j => { if (j === 0) temperInto(it, t.r, act[1]); }, `${recipeLine(t.r)}. Durability ${tmDurability(it)}/${TM_DURABILITY}.`);
      }
      const fams = TEMPER_FAMILIES.filter(f => tmRecipesFor(it).some(id => TEMPER_RECIPES[id].fam === f));
      choose(fams.concat('CANCEL'), j => {
        if (j < 0 || j >= fams.length) return;
        const ids = tmRecipesFor(it).filter(id => TEMPER_RECIPES[id].fam === fams[j]);
        choose(ids.map(id => `${TEMPER_RECIPES[id].name}${G.lvl < TEMPER_RECIPES[id].lvl ? ` (LV${TEMPER_RECIPES[id].lvl})` : ''}`).concat('CANCEL'), q => {
          if (q < 0 || q >= ids.length) return;
          const id = ids[q], c = tmCost(it, false, id), rec = TEMPER_RECIPES[id];
          const ranges = rec.stats.map(([s]) => `${statName(s)} ${tmValue(it, id, s, 0)}-${tmValue(it, id, s, 1)}`).join(', ');
          choose([`TEMPER (${c.gold}G ${c.scrap}SCRAP${c.shard ? ' 1SH' : ''})`, 'BACK'], z => { if (z === 0) temperInto(it, id, null); }, `${rec.name} rolls one of: ${ranges}.`);
        }, `${fams[j]} RECIPES`);
      }, 'CHOOSE A RECIPE FAMILY');
    }, `TEMPER ${it.name.slice(0, 18)}`);
  }
  draw() {
    fill(0, 0, W, H, 0); hdr();
    const L = this.items();
    text('TEMPERING', 4, 13, 'gold'); textR(`SCRAP ${G.inv.scrap || 0}`, 156, 13, 2);
    if (!L.length) { textC('NO GEAR TO TEMPER.', 80, 60, 2); textC('B  BACK', 80, 136, 2); return; }
    for (let r = 0; r < this.rows; r++) {
      const k = this.top + r, row = L[k]; if (!row) break;
      const it = row.it, y = 23 + r * 10, sel = k === this.i, used = TM_SLOTS - tmFreeSlots(it);
      if (sel) fill(2, y - 1, 152, 10, 1);
      const ic = itemIcon(it); if (ic && IMG[ic]) blit(sprFit(ic, 8), 4, y); else fill(5, y + 1, 6, 6, rarityCol(it.rarity || 1));
      text(it.name, 15, y, row.eq ? 'gold' : 3, 1, 118);
      for (let s = 0; s < TM_SLOTS; s++) fill(140 + s * 7, y + 2, 5, 5, s < used ? 'gold' : 2);
    }
    this.scrollbar(155, 23, 59);
    const row = L[this.i], it = row && row.it; if (!it) return;
    frame(2, 84, 156, 50);
    text(`LV ${tlLevel(it)}/${TL_MAX}  SLOTS ${TM_SLOTS - tmFreeSlots(it)}/${TM_SLOTS}  DUR ${tmDurability(it)}/${TM_DURABILITY}`, 6, 87, 'gold', 1, 150);
    const tempers = tmTempers(it), m = (1 + MW_STEP * tmRank(it)) * tlFactor(it);
    for (let s = 0; s < TM_SLOTS; s++) {
      const t = tempers[s], y = 97 + s * 9;
      if (t) text(`${s + 1} ${statLine([t.s, Math.max(1, Math.round(t.v * m))])} ${TEMPER_RECIPES[t.r].name}`, 6, y, 3, 1, 150);
      else text(s < tempers.length + tmLegacy(it) ? `${s + 1} OLDER TEMPER (IN AFFIXES)` : `${s + 1} EMPTY`, 6, y, 2, 1, 150);
    }
    if (tempers.length && tlLevel(it) < TL_MAX) {
      const c = tlCost(it), t = mwTier(tlLevel(it) + 1);
      text(G.lvl >= t.lvl ? `NEXT LV ${c.gold}G ${c.scrap}SCRAP${c.shard ? ` ${c.shard}SH` : ''}${c.ember ? ' 1EM' : ''}` : `LV ${t.from}+ NEEDS HERO LV ${t.lvl}`, 6, 118, G.lvl >= t.lvl ? 2 : 'red', 1, 150);
    } else { const c = tmCost(it); text(`COST ${c.gold}G ${c.scrap}SCRAP, REROLL ${tmCost(it, true).gold}G`, 6, 118, 2, 1, 150); }
    fill(0, 135, W, 9, 0);
    text('A:TEMPER', 3, 136, 'gold'); textR('SEL:RECIPES', 157, 136, 2);
  }
}

class MasterworkScene extends ListScene {
  constructor() { super(6); }
  items() { return gearPieces(); }
  update() {
    this.navList();
    if (P('b')) { SFX.back(); removeScene(this); return; }
    const row = this.items()[this.i]; if (!row) return;
    const it = row.it;
    if (P('select') && tmRank(it)) {
      const cost = mwResetCost(it);
      return choose([`RESET (${cost}G)`, 'CANCEL'], k => {
        if (k !== 0) return;
        if (G.gold < cost) { SFX.error(); return say(`Resetting costs ${cost} G.`); }
        G.gold -= cost; Object.assign(it, mwReset(it)); refresh(); SFX.reforge();
        toast('MASTERWORK RESET', it.name, itemIcon(it), 'confirm');
      }, 'Return this item to rank 0? Materials are not refunded.');
    }
    if (!P('a')) return;
    const why = mwBlock(it, G.lvl, G.inv, G.gold); if (why) { SFX.error(); return say(why); }
    payFor(mwCost(it));
    const r = mwApply(it, roll());
    it.mw = r.mw; it.mwv = r.mwv; it.mwBase = r.mwBase; it.mwCrit = r.mwCrit; it.affixes = r.affixes;
    refresh();
    if (r.critIndex != null) { SFX.levelup(); say([`CRITICAL MASTERWORK! RANK ${r.mw}`, `${statName(r.mwBase[r.critIndex][0])} +25%.`, r.mw >= MW_RANKS ? 'FULLY MASTERWORKED.' : `${mwTier(r.mw + 1).name} TIER NEXT.`]); }
    else { SFX.craft(); toast(`MASTERWORK ${r.mw}/${MW_RANKS}`, it.name, itemIcon(it), 'buff'); }
  }
  draw() {
    fill(0, 0, W, H, 0); hdr();
    const L = this.items();
    text('MASTERWORK', 4, 13, 'gold'); textR(`SH ${G.inv.shard || 0} EM ${G.inv.ember || 0} ST ${G.inv.star_shard || 0}`, 156, 13, 2);
    if (!L.length) { textC('NO GEAR TO MASTERWORK.', 80, 60, 2); textC('B  BACK', 80, 136, 2); return; }
    for (let r = 0; r < this.rows; r++) {
      const k = this.top + r, row = L[k]; if (!row) break;
      const it = row.it, y = 23 + r * 10, sel = k === this.i, rank = tmRank(it);
      if (sel) fill(2, y - 1, 152, 10, 1);
      const ic = itemIcon(it); if (ic && IMG[ic]) blit(sprFit(ic, 8), 4, y); else fill(5, y + 1, 6, 6, rarityCol(it.rarity || 1));
      text(it.name, 15, y, row.eq ? 'gold' : 3, 1, 112);
      textR(`${rank}/${MW_RANKS}`, 152, y, rank >= MW_RANKS ? 'gold' : rank ? 3 : 2);
    }
    this.scrollbar(155, 23, 59);
    const row = L[this.i], it = row && row.it; if (!it) return;
    const rank = tmRank(it), next = rank < MW_RANKS ? rank + 1 : 0;
    frame(2, 84, 156, 50);
    // twelve pips, critical ranks taller
    // progress to 100, with a tick at every critical rank
    fill(6, 88, 100, 4, 2); fill(6, 88, rank, 4, 'gold');
    for (let k = 10; k < MW_RANKS; k += 10) fill(5 + k, 87, 1, 6, 0);
    text(rank ? mwTier(rank).name.slice(0, 9) : '-', 110, 86, 'gold');
    const now = (it.affixes || []).slice(0, 2);
    text(now.length ? now.map(statLine).join('  ') : 'NO AFFIXES', 6, 96, 3, 1, 150);
    if (next) {
      const base = it.mwBase || it.affixes || [], after = mwAffixes(base, next, it.mwCrit || []).slice(0, 2);
      text(`NEXT ${next}: ${after.map(statLine).join('  ')}`, 6, 105, 2, 1, 150);
      const c = mwCost(it, next), t = mwTier(next), lvlOk = G.lvl >= t.lvl;
      const parts = [`${c.scrap}SCRAP`, c.shard ? `${c.shard}SH` : '', c.ember ? '1EM' : '', c.star ? '1STAR' : '', `${c.gold}G`].filter(Boolean).join(' ');
      text(lvlOk ? parts : `${t.name} NEEDS HERO LV ${t.lvl}`, 6, 114, lvlOk ? 3 : 'red', 1, 150);
      text(next % 10 === 0 ? 'CRITICAL RANK: +25% TO ONE AFFIX' : `RANK ${next}/${MW_RANKS}  ${t.name}`, 6, 123, next % 10 === 0 ? 'gold' : 2, 1, 150);
    } else text('FULLY MASTERWORKED', 6, 110, 'gold');
    fill(0, 135, W, 9, 0);
    text('A:UPGRADE', 3, 136, 'gold'); textR(rank ? 'SEL:RESET' : '', 157, 136, 2);
  }
}
Object.assign(window, { TemperingScene, MasterworkScene });

// main menu: TEMPERING and MASTERWORK after GEAR ENHANCE (or the OCCULTIST)
if (typeof MainMenu !== 'undefined') {
  const i0 = MainMenu.prototype.items;
  MainMenu.prototype.items = function () {
    const L = i0.apply(this, arguments);
    if (!L.includes('TEMPERING')) {
      const anchor = ['GEAR ENHANCE', 'GEAR AWAKENING', 'OCCULTIST'].map(n => L.indexOf(n)).find(i => i >= 0);
      L.splice(anchor >= 0 ? anchor + 1 : L.length, 0, 'TEMPERING', 'MASTERWORK');
    }
    return L;
  };
  const u0 = MainMenu.prototype.update;
  MainMenu.prototype.update = function () {
    const o = P('a') && this.items()[this.i];
    if (o === 'TEMPERING') { SFX.select(); return push(new TemperingScene()); }
    if (o === 'MASTERWORK') { SFX.select(); return push(new MasterworkScene()); }
    return u0.apply(this, arguments);
  };
}
window.MENU_HELP_EXTRA = Object.assign(window.MENU_HELP_EXTRA || {}, {
  TEMPERING: 'Up to 2 temper lines from 12 recipes, rerolls, and temper level 1-100 (+3% per level).',
  MASTERWORK: 'Masterwork 1-100 in ten tiers: +1% affixes per rank, critical +25% every tenth rank.',
});
})();
