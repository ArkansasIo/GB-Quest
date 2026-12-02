'use strict';
(() => { // own scope: every module loads as a classic script sharing one global scope
// ================================================================ GEAR ENHANCEMENT +1 TO +100 (MAIN MENU > GEAR ENHANCE)
// Every piece of gear (weapons, armour, shields and every wondrous slot: head, neck, ear, back, hands, waist,
// legs, feet, rings, trinkets, artifacts and relics) can be ENHANCED one level at a time, from +0 to +100.
//   * TIERS: ten tiers of ten levels (I = +1..+10 ... X = +91..+100). Each tier needs a hero level
//     (1 / 5 / 10 / 20 / 30 / 45 / 60 / 80 / 100 / 120) and has its own base success chance
//     (100 / 95 / 90 / 80 / 70 / 60 / 50 / 40 / 30 / 20 %).
//   * FAILURE: up to +50 a failed attempt only costs the materials. Above +50 it also drops the item one level,
//     unless a WARDING SCROLL is used (it is spent only when it saves the item).
//   * PITY: every failure adds +5% to the next attempt on that item (up to +25%); a success resets it.
//   * BONUSES: weapons gain +1% DAMAGE per level; armour and shields gain MAX HP per level and +1 ARMOUR at
//     +25/+50/+75/+100; wondrous pieces gain MAX HP per level. Every tenth level adds a milestone bonus in the
//     piece's own stat (crit on weapons, rings, necks and ears; resist on armour, heads and legs; and so on).
//     HP scales with item level (x(1 + ilvl/60)), so a high-level piece stays relevant.
//   * COST per attempt at level n: gold round(20 * n^1.5 * (1 + ilvl/40)), ENHANCEMENT STONES ceil(n/10),
//     GLIMMER SHARDS ceil((n-50)/10) above +50, one STAR SHARD above +90.
//   * STONES come from salvaging any gear (+1, +1 for rare+, +1 for legendary+, plus a third of the stones the
//     item's enhancement cost), or TRANSMUTE: 5 scrap + 30 G -> 1 stone. WARDING SCROLLS: 5 stones + 2 shards + 500 G.
// Pure rules are exported as GBQGearEnhance for tests; the game wiring runs only inside the game.

const GE_MAX = 100;
const GE_TIER_NAME = ['I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII', 'IX', 'X'];
const GE_TIER_LEVEL = [1, 5, 10, 20, 30, 45, 60, 80, 100, 120];   // hero level needed for tier t (index t-1)
const GE_TIER_CHANCE = [100, 95, 90, 80, 70, 60, 50, 40, 30, 20]; // base success % for tier t
const GE_SAFE_UNTIL = 50;          // failures at or below this level never lose a level
const GE_PITY_STEP = 5, GE_PITY_MAX = 25;
const GE_TRANSMUTE = { scrap: 5, gold: 30 };
const GE_WARD_RECIPE = { stone: 5, shard: 2, gold: 500 };
const GE_KINDS = ['weapon', 'armor', 'wondrous'];
// milestone stat (every tenth level) for each kind of piece
const GE_MILESTONE = {
  weapon: ['crit', 1], shield: ['block', 1], armor: ['resist', 1],
  head: ['resist', 1], neck: ['crit', 1], ear: ['crit', 1], back: ['dodge', 1], hands: ['haste', 1], waist: ['block', 1],
  legs: ['resist', 1], feet: ['dodge', 1], ring: ['crit', 1], trinket: ['critdmg', 3], artifact: ['dmg', 2], relic: ['dmg', 2]
};

const geCanEnhance = it => !!it && GE_KINDS.includes(it.kind);
const geLevel = it => Math.max(0, Math.min(GE_MAX, Math.floor(Number(it && it.enh) || 0)));
const gePity = it => Math.max(0, Math.min(GE_PITY_MAX, Math.floor(Number(it && it.enhFail) || 0) * GE_PITY_STEP));
const geTier = n => Math.max(1, Math.min(10, Math.ceil(Math.max(1, n) / 10)));   // tier of level n (1-10)
const geScale = it => 1 + Math.max(1, Number(it && it.ilvl) || 1) / 60;
// which milestone row a piece uses: weapons, shields, body armour, or the wondrous item's slot
function gePieceType(it, slotOf) {
  if (!it) return null;
  if (it.kind === 'weapon') return 'weapon';
  if (it.kind === 'armor') return (it.shield || (slotOf && slotOf(it) === 'offhand')) ? 'shield' : 'armor';
  const s = String(it.slot || (slotOf && slotOf(it)) || '').replace(/[0-9]+$/, '');
  return GE_MILESTONE[s] ? s : 'neck';
}

// All stats a piece gets from enhancement at level n (defaults to its current level), as [[stat, value]].
function geStats(it, n, slotOf) {
  if (!geCanEnhance(it)) return [];
  const lv = n == null ? geLevel(it) : Math.max(0, Math.min(GE_MAX, Math.floor(n)));
  if (!lv) return [];
  const out = {}, add = (k, v) => { if (v) out[k] = (out[k] || 0) + v; };
  const type = gePieceType(it, slotOf);
  if (it.kind === 'weapon') add('dmg', lv);
  else if (it.kind === 'armor') {
    add('hp', Math.round(4 * lv * geScale(it)));
    add('acb', Math.floor(lv / 25));
  } else add('hp', Math.round(2 * lv * geScale(it)));
  const [stat, per] = GE_MILESTONE[type] || GE_MILESTONE.neck;
  add(stat, Math.floor(lv / 10) * per);
  return Object.entries(out);
}
// Cost of an attempt to reach level n (defaults to the next level).
function geCost(it, n) {
  const k = n == null ? geLevel(it) + 1 : n, lv = Math.max(1, Number(it && it.ilvl) || 1);
  return {
    gold: Math.round(20 * Math.pow(k, 1.5) * (1 + lv / 40)),
    stone: Math.ceil(k / 10),
    shard: k > GE_SAFE_UNTIL ? Math.ceil((k - GE_SAFE_UNTIL) / 10) : 0,
    star: k > 90 ? 1 : 0
  };
}
// Success chance (%) of the next attempt: the tier's base chance plus pity, never above 100.
const geChance = (it, n) => Math.min(100, GE_TIER_CHANCE[geTier(n == null ? geLevel(it) + 1 : n) - 1] + gePity(it));
// Stones an item's enhancement has cost so far (used by salvage refunds).
function geSpentStones(it) { let s = 0; for (let k = 1; k <= geLevel(it); k++) s += geCost(it, k).stone; return s; }
// Why the next attempt can't be made (null when it can). inv: { enh_stone, shard, star_shard }, gold, heroLvl.
function geBlock(it, heroLvl, inv, gold) {
  if (!geCanEnhance(it)) return 'Only gear can be enhanced.';
  const lv = geLevel(it), n = lv + 1;
  if (lv >= GE_MAX) return 'Fully enhanced (+100).';
  const t = geTier(n);
  if ((heroLvl || 0) < GE_TIER_LEVEL[t - 1]) return `Tier ${GE_TIER_NAME[t - 1]} (+${(t - 1) * 10 + 1}) needs hero level ${GE_TIER_LEVEL[t - 1]}.`;
  const c = geCost(it, n), have = inv || {};
  if ((have.enh_stone || 0) < c.stone) return `Needs ${c.stone} enhancement stone${c.stone > 1 ? 's' : ''} (you have ${have.enh_stone || 0}).`;
  if ((have.shard || 0) < c.shard) return `Needs ${c.shard} glimmer shard${c.shard > 1 ? 's' : ''}.`;
  if ((have.star_shard || 0) < c.star) return 'Needs 1 star shard.';
  if ((gold || 0) < c.gold) return `Needs ${c.gold} G.`;
  return null;
}
// Resolve one attempt (pure). roll is a number in [0, 1); ward says a warding scroll is available.
// Returns { success, level, fail, wardUsed, dropped, chance } — the item's new enh level and failure streak.
function geAttempt(it, roll, ward = false) {
  const lv = geLevel(it), n = lv + 1, chance = geChance(it, n);
  if (lv >= GE_MAX) throw new Error('already at +100');
  const success = roll * 100 < chance;
  if (success) return { success: true, level: n, fail: 0, wardUsed: false, dropped: false, chance };
  const fail = Math.min(GE_PITY_MAX / GE_PITY_STEP, Math.floor(Number(it.enhFail) || 0) + 1);
  const risky = n > GE_SAFE_UNTIL && lv > 0;
  if (risky && ward) return { success: false, level: lv, fail, wardUsed: true, dropped: false, chance };
  return { success: false, level: risky ? lv - 1 : lv, fail, wardUsed: false, dropped: risky, chance };
}
const geTag = it => { const n = geLevel(it); return n ? `+${n}` : ''; };

if (typeof globalThis !== 'undefined') globalThis.GBQGearEnhance = {
  GE_MAX, GE_TIER_NAME, GE_TIER_LEVEL, GE_TIER_CHANCE, GE_SAFE_UNTIL, GE_PITY_STEP, GE_PITY_MAX, GE_TRANSMUTE, GE_WARD_RECIPE, GE_MILESTONE,
  geCanEnhance, geLevel, geTier, gePieceType, geStats, geCost, geChance, geSpentStones, geBlock, geAttempt, geTag,
};

// ---------------------------------------------------------------- game wiring
if (typeof window === 'undefined' || typeof ITEMS === 'undefined' || typeof SUBSTATS === 'undefined') return;

ITEMS.enh_stone = { name: 'ENHANCEMENT STONE', icon: 'ne_gem_3', type: 'mat', price: 25, desc: 'Raises a piece of gear one enhancement level (+1 to +100).' };
ITEMS.enh_ward = { name: 'WARDING SCROLL', icon: 'ne_relic_0', type: 'mat', price: 400, desc: 'Stops a failed enhancement above +50 from losing a level. Used up only when it saves the item.' };
const slotOf = it => { try { return typeof itemSlot === 'function' ? itemSlot(it) : it.slot; } catch (_) { return it && it.slot; } };
const stats = (it, n) => geStats(it, n, slotOf);
window.enhanceAffixes = it => stats(it);
window.geTag = geTag;

// stats: fold enhancement into the gear affix totals
if (typeof gearAffixes === 'function') {
  const g0 = gearAffixes;
  gearAffixes = function (c) {
    const s = g0.apply(this, arguments);
    for (const slot of SLOTS) { const it = c && c.eq && c.eq[slot]; if (!it || !geLevel(it)) continue; for (const [k, v] of stats(it)) s[k] = (s[k] || 0) + v; }
    return s;
  };
}
// upgrade arrows and gear score see enhanced items as stronger
if (typeof itemScore === 'function') { const s0 = itemScore; itemScore = function (c, it) { return s0.apply(this, arguments) + geLevel(it) * 3; }; }
// salvage: stones from every piece of gear, plus a third of the stones its enhancement cost
window.SALVAGE_EXTRAS = (window.SALVAGE_EXTRAS || []).concat(it => geCanEnhance(it) ? { enh_stone: 1 + ((it.rarity || 0) >= 3 ? 1 : 0) + ((it.rarity || 0) >= 5 ? 1 : 0) + Math.floor(geSpentStones(it) / 3) } : null);

const statLine = ([k, v]) => `${(SUBSTATS[k] ? SUBSTATS[k].name : k.toUpperCase())} +${v}${SUBSTATS[k] && SUBSTATS[k].unit === '%' ? '%' : ''}`;
// every piece of gear you carry: equipped first
function gePieces() {
  const out = [];
  for (const slot of SLOTS) { const it = G.eq[slot]; if (geCanEnhance(it)) out.push({ it, eq: slot }); }
  for (const it of G.bag || []) if (geCanEnhance(it)) out.push({ it, eq: null });
  return out;
}
function enhanceOnce(it, useWard) {
  const why = geBlock(it, G.lvl, G.inv, G.gold); if (why) { SFX.error(); say(why); return null; }
  const c = geCost(it);
  G.gold -= c.gold; G.inv.enh_stone -= c.stone;
  if (c.shard) G.inv.shard -= c.shard;
  if (c.star) G.inv.star_shard -= c.star;
  const roll = typeof R === 'function' ? R() : Math.random();
  const r = geAttempt(it, roll, useWard && (G.inv.enh_ward || 0) > 0);
  it.enh = r.level; it.enhFail = r.success ? 0 : r.fail;
  if (r.wardUsed) G.inv.enh_ward -= 1;
  const D = derive(G); G.hp = Math.min(G.hp, D.hpMax);
  saveGame();
  if (r.success) {
    SFX.awaken();
    toast(`ENHANCED +${r.level}`, it.name, itemIcon(it), 'buff');
    if (r.level % 10 === 0) say([`${it.name} REACHED +${r.level}!`, r.level === GE_MAX ? 'FULLY ENHANCED.' : `TIER ${GE_TIER_NAME[geTier(r.level + 1) - 1]} IS NEXT.`, 'MILESTONE BONUS GAINED.']);
  } else {
    SFX.error();
    toast(r.dropped ? `FAILED: DOWN TO +${r.level}` : 'ENHANCE FAILED', r.wardUsed ? 'WARDING SCROLL SAVED IT' : `NEXT TRY +${gePity(it)}% CHANCE`, itemIcon(it), 'close');
  }
  return r;
}

class GearEnhanceScene extends ListScene {
  constructor() { super(6); this.ward = true; }
  items() { return gePieces(); }
  update() {
    this.navList();
    if (P('b')) { SFX.back(); removeScene(this); return; }
    if (P('select')) { // crafting: stones from scrap, warding scrolls from stones
      const T = GE_TRANSMUTE, W = GE_WARD_RECIPE;
      return choose([`STONE: ${T.scrap} SCRAP ${T.gold}G`, `WARD: ${W.stone}ST ${W.shard}SH ${W.gold}G`, 'CANCEL'], k => {
        if (k === 0) {
          if ((G.inv.scrap || 0) < T.scrap || G.gold < T.gold) { SFX.error(); return say([`${T.scrap} scrap + ${T.gold} G makes 1 stone.`, `You have ${G.inv.scrap || 0} scrap.`]); }
          G.inv.scrap -= T.scrap; G.gold -= T.gold; addItem('enh_stone', 1); saveGame(); SFX.buy(); toast('TRANSMUTED', '+1 ENHANCEMENT STONE', ITEMS.enh_stone.icon, 'confirm');
        } else if (k === 1) {
          if ((G.inv.enh_stone || 0) < W.stone || (G.inv.shard || 0) < W.shard || G.gold < W.gold) { SFX.error(); return say([`A warding scroll needs ${W.stone} stones,`, `${W.shard} glimmer shards and ${W.gold} G.`]); }
          G.inv.enh_stone -= W.stone; G.inv.shard -= W.shard; G.gold -= W.gold; addItem('enh_ward', 1); saveGame(); SFX.buy(); toast('CRAFTED', '+1 WARDING SCROLL', ITEMS.enh_ward.icon, 'confirm');
        }
      }, 'ENHANCEMENT CRAFTING');
    }
    if (P('start')) { this.ward = !this.ward; SFX.select(); return; }
    const row = this.items()[this.i]; if (!row) return;
    if (P('a')) enhanceOnce(row.it, this.ward);
  }
  draw() {
    fill(0, 0, W, H, 0); hdr();
    const L = this.items();
    text('GEAR ENHANCE', 4, 13, 'gold'); textR(`STONES ${G.inv.enh_stone || 0}`, 156, 13, 2);
    if (!L.length) { textC('NO GEAR TO ENHANCE.', 80, 60, 2); textC('B  BACK', 80, 136, 2); return; }
    for (let r = 0; r < this.rows; r++) {
      const k = this.top + r, row = L[k]; if (!row) break;
      const it = row.it, y = 23 + r * 10, sel = k === this.i, lv = geLevel(it);
      if (sel) fill(2, y - 1, 152, 10, 1);
      const ic = itemIcon(it); if (ic && IMG[ic]) blit(sprFit(ic, 8), 4, y); else fill(5, y + 1, 6, 6, rarityCol(it.rarity || 1));
      text(it.name, 15, y, row.eq ? 'gold' : 3, 1, 112);
      textR(lv ? `+${lv}` : '+0', 152, y, lv >= GE_MAX ? 'gold' : lv ? 3 : 2);
    }
    this.scrollbar(155, 23, 59);
    const row = L[this.i], it = row && row.it; if (!it) return;
    const lv = geLevel(it), next = lv < GE_MAX ? lv + 1 : 0;
    frame(2, 84, 156, 50);
    // progress bar to +100
    fill(6, 88, 100, 4, 2); fill(6, 88, lv, 4, 'gold');
    text(`+${lv}/${GE_MAX}`, 110, 86, 'gold');
    const now = stats(it).slice(0, 2).map(statLine);
    text(now.length ? now.join('  ') : 'NOT ENHANCED', 6, 96, 3, 1, 150);
    if (next) {
      const c = geCost(it, next), t = geTier(next), lvlOk = G.lvl >= GE_TIER_LEVEL[t - 1];
      const before = Object.fromEntries(stats(it)), diff = stats(it, next).map(([k, v]) => [k, v - (before[k] || 0)]).filter(([, v]) => v > 0).slice(0, 2);
      text(`NEXT +${next}: ${diff.map(statLine).join(' ') || '-'}`, 6, 105, 2, 1, 150);
      const parts = [`${c.stone}ST`, c.shard ? `${c.shard}SH` : '', c.star ? `${c.star}STAR` : '', `${c.gold}G`].filter(Boolean).join(' ');
      text(lvlOk ? `${geChance(it, next)}%  ${parts}` : `TIER ${GE_TIER_NAME[t - 1]} NEEDS HERO LV ${GE_TIER_LEVEL[t - 1]}`, 6, 114, lvlOk ? 3 : 'red', 1, 150);
      const risky = next > GE_SAFE_UNTIL, wards = G.inv.enh_ward || 0, guarded = this.ward && wards > 0;
      const line = !risky ? 'SAFE: FAIL KEEPS LEVEL' : guarded ? `WARD ON (${wards})  ST:OFF` : wards ? 'FAIL -1 LV  ST:WARD ON' : 'FAIL = -1 LEVEL';
      text(line, 6, 123, risky && !guarded ? 'red' : 2, 1, 150);
    } else text('FULLY ENHANCED', 6, 110, 'gold');
    fill(0, 135, W, 9, 0);
    text('A:ENHANCE', 3, 136, 'gold'); textR('SEL:CRAFT', 157, 136, 2);
  }
}
window.GearEnhanceScene = GearEnhanceScene;

// main-menu entry, right after GEAR AWAKENING
if (typeof MainMenu !== 'undefined') {
  const i0 = MainMenu.prototype.items;
  MainMenu.prototype.items = function () {
    const L = i0.apply(this, arguments);
    if (!L.includes('GEAR ENHANCE')) { const at = L.indexOf('GEAR AWAKENING') >= 0 ? L.indexOf('GEAR AWAKENING') : L.indexOf('ARMOURY'); L.splice(at >= 0 ? at + 1 : L.length, 0, 'GEAR ENHANCE'); }
    return L;
  };
  const u0 = MainMenu.prototype.update;
  MainMenu.prototype.update = function () { if (P('a') && this.items()[this.i] === 'GEAR ENHANCE') { SFX.select(); return push(new GearEnhanceScene()); } return u0.apply(this, arguments); };
}
window.MENU_HELP_EXTRA = Object.assign(window.MENU_HELP_EXTRA || {}, { 'GEAR ENHANCE': 'Enhance any gear from +1 to +100: ten tiers, milestone bonuses every 10 levels.' });
})();
