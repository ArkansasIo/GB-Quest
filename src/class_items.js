'use strict';
(() => { // own scope: every module loads as a classic script sharing one global scope
// ================================================================ CLASS GEAR: 23 UNIQUE AND SET ITEMS FOR EVERY CLASS (MAIN MENU > CLASS GEAR)
// Every one of the 27 classes gets 23 named items across all 9 rarities, built from the class's theme, role,
// weapons and armour:
//   POOR 1 · COMMON 2 · UNCOMMON 3 · RARE 3 · VERY RARE 3 · LEGENDARY 4 · MYTHIC 3 · ANCESTRAL 3 · DIVINE 1
//   * Weapons use the class's own starting weapon, body armour its own armour, the rest are jewellery and
//     wondrous pieces (heavy-armour classes get helms, gauntlets and sabatons; others circlets, gloves, boots).
//   * SUBCLASS ITEMS: one very rare and one legendary item for each of the class's two subclasses.
//   * CLASS SET: the 3 mythic and 3 ancestral items form the class set, with 2-, 3- and 6-piece bonuses.
//   * DIVINE: one godforged weapon per class.
//   * CLASS BONUS: worn by its own class, every class item adds an extra line; subclass items add another line
//     when worn by that subclass.
//   * DROPS: any foe can drop class gear (bosses most often, elites and champions sometimes), usually for your own
//     class; the rarity follows the normal rarity roll and its level gates. CLASS GEAR shows the catalogue for
//     every class and which pieces you have found.
// The catalogue is built by a pure function and exported as GBQClassItems for tests.

const CI_PER_CLASS = 23;
// rarity of each of the 23 items, in order
const CI_RARITY = [0, 1, 1, 2, 2, 2, 3, 3, 3, 4, 4, 4, 5, 5, 5, 5, 6, 6, 6, 7, 7, 7, 8];
// class themes: a motif word and an element for damage classes
const CI_THEMES = {
  warden: ['IRONVOW', null], berserker: ['BLOODHOWL', 'fire'], vanguard: ['OATHBRAND', 'radiant'], strider: ['WINDTRACK', 'lightning'],
  shade: ['NIGHTSTEP', 'necrotic'], ascetic: ['STILLPALM', 'lightning'], arcanist: ['STARWEAVE', 'lightning'], wildblood: ['WYRMSPARK', 'fire'],
  pactbound: ['HEXBOUND', 'necrotic'], cantor: ['SILVERSONG', 'radiant'], chaplain: ['DAWNPRAYER', 'radiant'], verdant: ['THORNGROVE', 'cold'],
  necromancer: ['GRAVEBLOOM', 'necrotic'], summoner: ['SPIRITCALL', 'radiant'], sunwarden: ['SUNCREST', 'radiant'], runeblade: ['RUNEFROST', 'cold'],
  ronin: ['DRIFTSTEEL', null], shinobi: ['SMOKEVEIL', 'necrotic'], bladedancer: ['SILKEDGE', null], wyrmlancer: ['SKYFANG', 'lightning'],
  corsair: ['SALTFIRE', 'fire'], beastcaller: ['WILDHEART', null], puppeteer: ['STRINGWORK', null], dreadknight: ['DREADMARCH', 'necrotic'],
  voidhunter: ['VOIDMARK', 'necrotic'], scalesage: ['DRAKESCALE', 'fire'], stormcaller: ['TIDESTORM', 'lightning'],
};
const CI_ROLE_STATS = {
  tank: ['hp', 'acb', 'block', 'resist', 'thorns'],
  healer: ['heal', 'hp', 'resist', 'leech', 'haste'],
  dps: ['dmg', 'crit', 'critdmg', 'haste', 'hit'],
};
// base value per stat for a rarity-1 item; flat stats (armour, accuracy) grow slowly instead
const CI_BASE = { hp: 22, block: 2, resist: 2, thorns: 4, dmg: 4, crit: 1.5, critdmg: 8, haste: 2, heal: 3, leech: 1, fire: 4, cold: 4, lightning: 4, necrotic: 4, radiant: 4 };
const CI_MULT = [0.5, 0.8, 1.2, 1.7, 2.4, 3.3, 4.4, 5.6, 7.2];
const CI_AFFIXES = [1, 1, 2, 2, 3, 3, 4, 4, 5];
const CI_ADJ = ['WORN', 'PLAIN', 'KEEN', 'GILDED', 'RUNED'];
const CI_SET_BONUS = (stats, m) => ({ two: [[stats[0], m(stats[0], 4)]], three: [[stats[1], m(stats[1], 4)], [stats[2], m(stats[2], 3)]], six: [[stats[0], m(stats[0], 8)], [stats[3], m(stats[3], 6)]] });

function statValue(stat, rarity, weight = 1) {
  if (stat === 'acb' || stat === 'hit') return Math.max(1, Math.round((rarity + 1) / 3 * weight));
  return Math.max(1, Math.round((CI_BASE[stat] || 2) * CI_MULT[rarity] * weight));
}
const statsFor = (cls, theme) => {
  const base = CI_ROLE_STATS[cls.role] || CI_ROLE_STATS.dps;
  if (cls.role === 'dps' && theme[1] && cls.caster) return ['dmg', theme[1], 'crit', 'critdmg', 'haste'];
  if (cls.role === 'dps' && theme[1]) return ['dmg', 'crit', theme[1], 'critdmg', 'haste'];
  return base;
};
// heavy or light jewellery and armour pieces by the class's armour training
const piecesFor = cls => (cls.armor || []).includes('heavy')
  ? { head: 'helm', hands: 'gauntlets', feet: 'sabatons', legs: 'greaves', waist: 'girdle', back: 'mantle' }
  : { head: (cls.armor || []).length ? 'circlet' : 'mask', hands: 'gloves', feet: 'boots', legs: 'leggings', waist: 'belt', back: 'cloak' };

// the 23 items of one class (pure). names: (kind, base) -> display noun; returns { items, set }
function buildClassItems(clsId, cls, names) {
  const theme = CI_THEMES[clsId] || [String(clsId).toUpperCase(), null], M = theme[0];
  const stats = statsFor(cls, theme), P = piecesFor(cls), gear = cls.gear || [];
  const weapon = gear[0], armor = gear.find((g, i) => i > 0 && names('armor', g)) || null;
  const body = armor ? ['armor', armor] : ['wondrous', 'mantle'];
  const subs = (cls.subs || []).slice(0, 2);
  // [kind, base, owner] for each item in CI_RARITY order; owner: 'class', 'sub0', 'sub1', 'set'
  const plan = [
    ['weapon', weapon], body, ['wondrous', 'ring'],
    ['weapon', weapon], ['wondrous', P.hands], ['wondrous', P.feet],
    ['wondrous', P.head], ['wondrous', 'amulet'], ['wondrous', P.waist],
    ['weapon', weapon], ['wondrous', P.back, 'sub0'], ['wondrous', 'charm', 'sub1'],
    ['weapon', weapon], ['wondrous', 'pendant'], ['wondrous', P.hands, 'sub0'], ['wondrous', 'band', 'sub1'],
    ['wondrous', P.head, 'set'], ['wondrous', P.hands, 'set'], ['wondrous', P.feet, 'set'],
    [...body, 'set'], ['wondrous', P.legs, 'set'], ['wondrous', 'ring', 'set'],
    ['weapon', weapon],
  ];
  const setId = 'cls_' + clsId, setName = `${M} REGALIA`;
  const items = plan.map(([kind, base, owner], i) => {
    const r = CI_RARITY[i], noun = names(kind, base) || String(base).toUpperCase();
    const sub = owner === 'sub0' ? subs[0] : owner === 'sub1' ? subs[1] : null;
    const name = r === 8 ? `GODFORGED ${M}`
      : owner === 'set' ? `${M} ${noun}`
      : sub ? (r >= 5 ? `${sub.name}'S ${noun}` : `${sub.name} ${noun}`)
      : r >= 5 ? `${M} ${r === 5 && kind === 'weapon' ? 'LEGEND' : noun}`
      : `${CI_ADJ[r] || 'FINE'} ${M} ${noun}`;
    const n = CI_AFFIXES[r], picks = [];
    for (let k = 0; k < n; k++) picks.push(stats[(k + i) % stats.length]);
    const affixes = [...new Set(picks)].map(s => [s, statValue(s, r)]);
    const lead = stats[i % stats.length];
    const item = {
      id: `ci_${clsId}_${String(i + 1).padStart(2, '0')}`, name: name.slice(0, 26), kind, base, rarity: r, affixes,
      forCls: clsId, clsBonus: [[lead, statValue(lead, r, 0.5)]],
      lore: r === 8 ? `The ${cls.name.toLowerCase()} weapon the gods forged first.` : owner === 'set' ? `Part of the ${setName.toLowerCase()}.` : sub ? `Made for the ${sub.name.toLowerCase()} way.` : `${cls.name} gear, marked with the ${M.toLowerCase()} sign.`,
      src: { cat: 'class', cls: clsId }
    };
    if (sub) { const s2 = stats[(i + 2) % stats.length]; item.forSub = sub.id; item.subBonus = [[s2, statValue(s2, r, 0.75)]]; }
    if (owner === 'set') item.setId = setId;
    return item;
  });
  const m = (s, w) => statValue(s, 6, w / 4);
  const set = { id: setId, name: setName, pieces: items.filter(it => it.setId).map(it => it.id), ...CI_SET_BONUS(stats, m) };
  return { items, set };
}
function buildCatalogue(classes, names) {
  const items = [], sets = {}, seen = new Set();
  for (const [id, cls] of Object.entries(classes || {})) {
    const r = buildClassItems(id, cls, names), M = (CI_THEMES[id] || [String(id).toUpperCase()])[0];
    // subclass names are shared by some classes (two VENGEANCE subclasses): give a clashing item the class motif
    for (const it of r.items) { if (seen.has(it.name)) it.name = `${M} ${it.name}`.slice(0, 26); seen.add(it.name); }
    items.push(...r.items); sets[r.set.id] = r.set;
  }
  return { items, sets };
}
// extra stat lines an equipped class item gives this character (class bonus, subclass bonus)
function classItemBonus(c, it) {
  const out = [];
  if (!it || !it.forCls || !c || c.cls !== it.forCls) return out;
  out.push(...(it.clsBonus || []));
  if (it.forSub && c.sub === it.forSub) out.push(...(it.subBonus || []));
  return out;
}
// drop chance by foe type; most drops are for the hero's own class
const classDropChance = (f, isBoss) => (isBoss ? 0.12 : f && (f.elite || f.champion) ? 0.03 : 0.004);
// the item of a class closest to (at or below) a rarity
function pickClassItem(items, clsId, rarity, roll) {
  const own = items.filter(it => it.forCls === clsId);
  for (let r = rarity; r >= 0; r--) { const at = own.filter(it => it.rarity === r); if (at.length) return at[Math.min(at.length - 1, Math.floor(roll * at.length))]; }
  return null;
}

if (typeof globalThis !== 'undefined') globalThis.GBQClassItems = {
  CI_PER_CLASS, CI_RARITY, CI_THEMES, buildClassItems, buildCatalogue, classItemBonus, classDropChance, pickClassItem, statValue,
};

// ---------------------------------------------------------------- game wiring
if (typeof window === 'undefined' || typeof NAMED_ITEMS === 'undefined' || typeof CLASSES === 'undefined' || typeof LEGENDARY_SET_DEFS === 'undefined') return;

const nounOf = (kind, base) => {
  const src = kind === 'weapon' ? WEAPONS[base] : kind === 'armor' ? ARMORS[base] : WONDROUS.find(w => w.id === base);
  return src ? String(src.name).split(' ').slice(-1)[0] : null;
};
const CAT = buildCatalogue(CLASSES, nounOf);
for (const it of CAT.items) { NAMED_ITEMS.push(it); NAMED_BY_ID[it.id] = it; }
Object.assign(LEGENDARY_SET_DEFS, CAT.sets);
window.CLASS_ITEMS = CAT.items;

// named items keep their class data, scaled with item level like their affixes
if (typeof makeNamed === 'function') {
  const m0 = makeNamed;
  makeNamed = function (id, lvl) {
    const it = m0.apply(this, arguments), n = NAMED_BY_ID[id];
    if (it && n && n.forCls) {
      const scale = 1 + Math.max(0, it.ilvl - 20) / 60, flat = ['acb', 'hit'];
      const sc = list => (list || []).map(([k, v]) => [k, flat.includes(k) ? v : SUBSTATS[k] ? Math.min(SUBSTATS[k].max, Math.round(v * scale)) : v]).filter(([k]) => SUBSTATS[k]); // flat armour/accuracy do not grow with item level
      it.rarity = n.rarity; // wondrous items are normally forced to uncommon+; class items keep their designed rarity
      it.forCls = n.forCls; it.clsBonus = sc(n.clsBonus);
      if (n.forSub) { it.forSub = n.forSub; it.subBonus = sc(n.subBonus); }
    }
    return it;
  };
}
// stats: class and subclass bonuses of equipped class items
window.classItemAffixes = c => { const out = []; for (const slot of SLOTS) out.push(...classItemBonus(c, c && c.eq && c.eq[slot])); return out; };
if (typeof gearAffixes === 'function') {
  const g0 = gearAffixes;
  gearAffixes = function (c) { const s = g0.apply(this, arguments); for (const [k, v] of window.classItemAffixes(c)) s[k] = (s[k] || 0) + v; return s; };
}
// drops: any foe can drop class gear
if (typeof rollDrops === 'function') {
  const d0 = rollDrops;
  rollDrops = function (f, ctx = {}) {
    const out = d0.apply(this, arguments), c = ctx.hero || G, B = f && f.bossId && typeof BOSS_BY_ID !== 'undefined' && BOSS_BY_ID[f.bossId];
    if (c && R() < classDropChance(f, !!B) * (ctx.loot || 1)) {
      const ids = Object.keys(CLASSES), cls = R() < 0.85 && CLASSES[c.cls] ? c.cls : ids[Math.floor(R() * ids.length)];
      const D = derive(c), r = rollRarity(f.lvl || 1, D.mf, !!B, ctx.loot || 1);
      const pickIt = pickClassItem(CAT.items, cls, r, R());
      if (pickIt) { out.items.push(makeNamed(pickIt.id, f.lvl || 1)); (c.classGear ||= {})[pickIt.id] = 1; }
    }
    return out;
  };
}
// item text: who it is for
if (typeof itemDesc === 'function') {
  const d0 = itemDesc;
  itemDesc = function (it) {
    const s = d0.apply(this, arguments); if (!it || !it.forCls || !CLASSES[it.forCls]) return s;
    const cls = CLASSES[it.forCls], sub = it.forSub && (cls.subs || []).find(x => x.id === it.forSub);
    const line = l => (l || []).map(([k, v]) => `+${v} ${(SUBSTATS[k] || { name: k }).name}`).join(', ');
    return `${cls.name} GEAR: ${line(it.clsBonus)} for ${cls.name}S.${sub ? ` ${sub.name}: ${line(it.subBonus)}.` : ''} ${s}`;
  };
}

const RN = r => (RARITY[r] ? RARITY[r].name : String(r));
class ClassGearScene extends ListScene {
  constructor(clsId) { super(8); const ids = Object.keys(CLASSES); this.ci = Math.max(0, ids.indexOf(clsId || (G && G.cls))); }
  cls() { return Object.keys(CLASSES)[this.ci]; }
  items() { return CAT.items.filter(it => it.forCls === this.cls()); }
  update() {
    this.navList();
    if (P('left') || P('right')) { const n = Object.keys(CLASSES).length; this.ci = (this.ci + (P('right') ? 1 : n - 1)) % n; this.i = 0; this.top = 0; SFX.cursor(); return; }
    if (P('b')) { SFX.back(); removeScene(this); return; }
    if (!P('a')) return;
    const it = this.items()[this.i]; if (!it) return;
    const cls = CLASSES[it.forCls], sub = it.forSub && (cls.subs || []).find(x => x.id === it.forSub), set = it.setId && LEGENDARY_SET_DEFS[it.setId];
    const line = l => (l || []).map(([k, v]) => `${(SUBSTATS[k] || { name: k }).name} +${v}`).join(', ');
    SFX.select();
    say([`${it.name}`, `${RN(it.rarity)} ${it.kind === 'weapon' ? 'WEAPON' : it.kind === 'armor' ? 'ARMOUR' : 'GEAR'}${sub ? ` · ${sub.name}` : ''}`, line(it.affixes),
      `AS ${cls.name}: ${line(it.clsBonus)}`, sub ? `AS ${sub.name}: ${line(it.subBonus)}` : '', set ? `SET ${set.name}: 2 ${line(set.two)}; 3 ${line(set.three)}; 6 ${line(set.six)}` : '', it.lore].filter(Boolean));
  }
  draw() {
    fill(0, 0, W, H, 0); hdr();
    const id = this.cls(), L = this.items(), found = (G && G.classGear) || {}, have = L.filter(it => found[it.id]).length;
    text(CLASSES[id].name, 4, 13, id === (G && G.cls) ? 'gold' : 3); textR(`FOUND ${have}/${L.length}`, 156, 13, 2);
    for (let r = 0; r < this.rows; r++) {
      const k = this.top + r, it = L[k]; if (!it) break;
      const y = 23 + r * 12, sel = k === this.i;
      if (sel) fill(2, y - 2, 152, 11, 1);
      fill(5, y + 1, 5, 5, rarityCol(it.rarity));
      text(found[it.id] ? it.name : '?????', 13, y, found[it.id] ? (it.setId || it.forSub ? 'gold' : 3) : 2, 1, 112);
      textR(RN(it.rarity).slice(0, 4), 152, y, 2);
    }
    this.scrollbar(155, 23, 94);
    fill(0, 120, W, 24, 0);
    const it = L[this.i];
    if (it) text(`${RN(it.rarity)}${it.forSub ? ' · ' + ((CLASSES[id].subs || []).find(s => s.id === it.forSub) || {}).name : it.setId ? ' · CLASS SET' : ''}`, 4, 123, 2, 1, 152);
    text('A:DETAILS', 3, 136, 'gold'); textR('<>:CLASS', 157, 136, 2);
  }
}
window.ClassGearScene = ClassGearScene;
if (typeof MainMenu !== 'undefined') {
  const i0 = MainMenu.prototype.items;
  MainMenu.prototype.items = function () {
    const L = i0.apply(this, arguments);
    if (!L.includes('CLASS GEAR')) { const at = ['MASTERWORK', 'GEAR ENHANCE', 'GEAR AWAKENING', 'ARMOURY'].map(n => L.indexOf(n)).find(i => i >= 0); L.splice(at >= 0 ? at + 1 : L.length, 0, 'CLASS GEAR'); }
    return L;
  };
  const u0 = MainMenu.prototype.update;
  MainMenu.prototype.update = function () { if (P('a') && this.items()[this.i] === 'CLASS GEAR') { SFX.select(); return push(new ClassGearScene()); } return u0.apply(this, arguments); };
}
window.MENU_HELP_EXTRA = Object.assign(window.MENU_HELP_EXTRA || {}, { 'CLASS GEAR': '23 unique and set items for every class, poor to divine, with class and subclass bonuses.' });
})();
