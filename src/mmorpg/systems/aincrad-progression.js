import { getAincradFloor } from "../world/aincrad-fortress.js";

export const AINCRAD_DISTRICT_QUESTS = Object.freeze([
  { id: "aq-crownward-01", districtId: "crownward", factionId: "crownward-accord", giver: "Captain Lyra", title: "A Beacon in the Clouds", objective: { type: "discover", target: "crownward-beacon", required: 3 }, rewards: { xp: 900, gold: 180, reputation: 120 } },
  { id: "aq-crownward-02", districtId: "crownward", factionId: "crownward-accord", giver: "Captain Lyra", title: "The Missing Flight Ledger", objective: { type: "collect", target: "flight-ledger-pages", required: 4 }, prerequisites: ["aq-crownward-01"], rewards: { xp: 1200, gold: 240, reputation: 160 } },
  { id: "aq-merchant-01", districtId: "merchant-ring", factionId: "merchant-conclave", giver: "Mira Ledger", title: "A Fair Exchange", objective: { type: "deliver", target: "merchant-parcels", required: 3 }, rewards: { xp: 900, gold: 220, reputation: 120 } },
  { id: "aq-merchant-02", districtId: "merchant-ring", factionId: "merchant-conclave", giver: "Orin Gilt", title: "Counterfeit Crownmarks", objective: { type: "investigate", target: "counterfeit-stalls", required: 3 }, prerequisites: ["aq-merchant-01"], rewards: { xp: 1300, gold: 300, reputation: 170 } },
  { id: "aq-guild-01", districtId: "guildspire", factionId: "guildspire-charter", giver: "Thane of Banners", title: "A Banner for Every Hand", objective: { type: "help", target: "guild-recruits", required: 4 }, rewards: { xp: 1000, gold: 200, reputation: 130 } },
  { id: "aq-guild-02", districtId: "guildspire", factionId: "guildspire-charter", giver: "Marshal Voss", title: "The First Expedition", objective: { type: "complete", target: "guild-expedition", required: 1 }, prerequisites: ["aq-guild-01"], rewards: { xp: 1500, gold: 320, reputation: 180 } },
  { id: "aq-artisan-01", districtId: "artisan-terrace", factionId: "artisan-compact", giver: "Brunna Ironvein", title: "Tools of the Terrace", objective: { type: "collect", target: "skyiron-ingots", required: 5 }, rewards: { xp: 950, gold: 190, reputation: 130 } },
  { id: "aq-artisan-02", districtId: "artisan-terrace", factionId: "artisan-compact", giver: "Tovin Ashmark", title: "Aether in the Anvil", objective: { type: "craft", target: "aether-tempered-tool", required: 1 }, prerequisites: ["aq-artisan-01"], rewards: { xp: 1450, gold: 280, reputation: 190 } },
  { id: "aq-sanctum-01", districtId: "sanctum-gardens", factionId: "sanctum-vigil", giver: "Sister Elowen", title: "Mending the Skygarden", objective: { type: "gather", target: "sunblossom", required: 6 }, rewards: { xp: 900, gold: 180, reputation: 130 } },
  { id: "aq-sanctum-02", districtId: "sanctum-gardens", factionId: "sanctum-vigil", giver: "Master Kael", title: "The Quieting Rite", objective: { type: "defeat", target: "garden-wraith", required: 3 }, prerequisites: ["aq-sanctum-01"], rewards: { xp: 1400, gold: 260, reputation: 190 } },
  { id: "aq-skydocks-01", districtId: "sky-docks", factionId: "sky-dock-pilots", giver: "Aeris Cloudwing", title: "Clear Skies Ahead", objective: { type: "defeat", target: "cloud-raiders", required: 5 }, rewards: { xp: 1000, gold: 210, reputation: 140 } },
  { id: "aq-skydocks-02", districtId: "sky-docks", factionId: "sky-dock-pilots", giver: "Ryn Cloudmane", title: "The Lost Aetherwing", objective: { type: "rescue", target: "aetherwing", required: 1 }, prerequisites: ["aq-skydocks-01"], rewards: { xp: 1500, gold: 300, reputation: 200 } },
  { id: "aq-tower-01", districtId: "hundred-floor-gate", factionId: "ascension-wardens", giver: "Warden Ash", title: "First Steps of the Ascension", objective: { type: "clear-floor", target: "aincrad-floor-001", required: 1 }, rewards: { xp: 1200, gold: 250, reputation: 160 } },
  { id: "aq-tower-02", districtId: "hundred-floor-gate", factionId: "ascension-wardens", giver: "Warden Ash", title: "Proof of the Tenfold Gate", objective: { type: "clear-floor", target: "aincrad-floor-010", required: 1 }, prerequisites: ["aq-tower-01"], rewards: { xp: 2200, gold: 500, reputation: 300 } }
]);

export const AINCRAD_TENTH_FLOOR_GUARDIANS = Object.freeze([
  { floor: 10, id: "verdant-warden", name: "Verdant Warden, Thorn-Crowned", role: "Nature guardian", mechanics: ["Rootbind zones", "Thorn-wall charge", "Blooming adds"], reward: { itemId: "verdant-heart-sigil", name: "Verdant Heart Sigil", rank: "A", gold: 500 } },
  { floor: 20, id: "tidebreaker-regent", name: "Tidebreaker Regent", role: "Tidal guardian", mechanics: ["Rising tide lanes", "Undertow pull", "Harbour-bell interrupt"], reward: { itemId: "tidebreaker-crest", name: "Tidebreaker Crest", rank: "A", gold: 700 } },
  { floor: 30, id: "silverpine-huntmaster", name: "The Silverpine Huntmaster", role: "Beastmaster", mechanics: ["Marked prey", "Pack flanking", "Moonlit volley"], reward: { itemId: "silverpine-hunt-token", name: "Silverpine Hunt Token", rank: "S", gold: 900 } },
  { floor: 40, id: "dragonspine-archon", name: "Dragonspine Archon", role: "Frost drake", mechanics: ["Glacial breath cones", "Shatter armor", "Icicle fall"], reward: { itemId: "dragonspine-scale", name: "Dragonspine Scale", rank: "S", gold: 1100 } },
  { floor: 50, id: "emberfall-colossus", name: "Emberfall Colossus", role: "Siege construct", mechanics: ["Molten fissures", "Overheat vent", "Core exposure"], reward: { itemId: "emberfall-core", name: "Emberfall Core", rank: "SS", gold: 1400 } },
  { floor: 60, id: "eclipse-duelist", name: "Eclipse Vale Duelist", role: "Shadow champion", mechanics: ["Light-and-dark stance", "Mirror feint", "Dusk execution"], reward: { itemId: "eclipse-duelist-seal", name: "Eclipse Duelist Seal", rank: "SS", gold: 1700 } },
  { floor: 70, id: "astral-oracle", name: "Oracle of the Astral Gardens", role: "Astral caster", mechanics: ["Constellation beams", "Starfall markers", "Astral echo"], reward: { itemId: "astral-oracle-lens", name: "Astral Oracle Lens", rank: "SS", gold: 2000 } },
  { floor: 80, id: "stormwall-titan", name: "Stormwall Titan", role: "Storm titan", mechanics: ["Lightning rods", "Gale knockback", "Thunderclap"], reward: { itemId: "stormwall-heart", name: "Stormwall Heart", rank: "SSS", gold: 2400 } },
  { floor: 90, id: "frostveil-sovereign", name: "Frostveil Sovereign", role: "Frost sovereign", mechanics: ["Permafrost fields", "Frozen mirrors", "Absolute-zero cast"], reward: { itemId: "frostveil-crown", name: "Frostveil Crown", rank: "SSS", gold: 2800 } },
  { floor: 100, id: "malgreth-shadowbane", name: "Malgreth Shadowbane, Apex of Aether", role: "Final arc boss", mechanics: ["Aether collapse", "Shadowbane seals", "Crown-shard phases", "Final stand"], reward: { itemId: "apex-of-aether-relic", name: "Apex of Aether Relic", rank: "Mythic", gold: 5000 } }
]);

const guardianByFloor = new Map(AINCRAD_TENTH_FLOOR_GUARDIANS.map(guardian => [guardian.floor, guardian]));
const questById = new Map(AINCRAD_DISTRICT_QUESTS.map(quest => [quest.id, quest]));

export function createAincradProgressionState() {
  return {
    bestFloor: 0,
    clearedFloors: [],
    unlockedCheckpoints: [1],
    acceptedQuests: [],
    completedQuests: [],
    objectiveCounts: {},
    reputation: {},
    claimedBossRewards: []
  };
}

export function getAincradGuardian(floor) {
  return guardianByFloor.get(floor) ?? null;
}

export function getAincradFloorAccess(state, floor) {
  if (!state || !Number.isInteger(floor) || floor < 1 || floor > 100) return { available: false, reason: "invalid_floor" };
  if (floor === 1 || (floor % 10 === 0 && state.unlockedCheckpoints.includes(floor))) return { available: true, reason: null };
  return { available: false, reason: floor % 10 === 0 ? "checkpoint_locked" : "not_a_checkpoint" };
}

export function getAvailableAincradQuests(state, districtId = null) {
  return AINCRAD_DISTRICT_QUESTS.filter(quest =>
    (!districtId || quest.districtId === districtId) &&
    !state.completedQuests.includes(quest.id) &&
    !state.acceptedQuests.includes(quest.id) &&
    (quest.prerequisites || []).every(id => state.completedQuests.includes(id))
  );
}

export function acceptAincradQuest(state, questId) {
  const quest = questById.get(questId);
  if (!state || !quest) return { ok: false, reason: "unknown_quest" };
  if (state.completedQuests.includes(questId)) return { ok: false, reason: "already_completed" };
  if (state.acceptedQuests.includes(questId)) return { ok: false, reason: "already_active" };
  if (!(quest.prerequisites || []).every(id => state.completedQuests.includes(id))) return { ok: false, reason: "prerequisites_missing" };
  state.acceptedQuests.push(questId);
  state.objectiveCounts[questId] ??= 0;
  return { ok: true, quest };
}

export function applyAincradQuestEvent(state, event) {
  if (!state || !event || typeof event.type !== "string" || typeof event.target !== "string") return [];
  const progressed = [];
  for (const questId of state.acceptedQuests) {
    const quest = questById.get(questId);
    if (!quest || quest.objective.type !== event.type || quest.objective.target !== event.target) continue;
    const before = state.objectiveCounts[questId] || 0;
    const amount = Math.max(0, Math.floor(Number(event.amount ?? 1) || 0));
    state.objectiveCounts[questId] = Math.min(quest.objective.required, before + amount);
    if (state.objectiveCounts[questId] > before) progressed.push({ questId, count: state.objectiveCounts[questId] });
  }
  return progressed;
}

export function completeAincradQuest(state, questId) {
  const quest = questById.get(questId);
  if (!state || !quest) return { ok: false, reason: "unknown_quest" };
  if (!state.acceptedQuests.includes(questId)) return { ok: false, reason: "not_accepted" };
  if ((state.objectiveCounts[questId] || 0) < quest.objective.required) return { ok: false, reason: "objectives_incomplete" };
  state.acceptedQuests = state.acceptedQuests.filter(id => id !== questId);
  state.completedQuests.push(questId);
  state.reputation[quest.factionId] = Math.max(0, state.reputation[quest.factionId] || 0) + quest.rewards.reputation;
  return { ok: true, rewards: { ...quest.rewards }, factionId: quest.factionId, reputation: state.reputation[quest.factionId] };
}

export function getAincradReputationRank(points) {
  const score = Math.max(0, Number(points) || 0);
  if (score >= 3000) return "Exalted";
  if (score >= 1800) return "Revered";
  if (score >= 900) return "Honored";
  if (score >= 300) return "Friendly";
  return "Neutral";
}

export function recordAincradFloorClear(state, floor) {
  if (!state || !Number.isInteger(floor) || floor < 1 || floor > 100) return { ok: false, reason: "invalid_floor" };
  if (state.clearedFloors.includes(floor)) return { ok: false, reason: "already_cleared" };
  if (floor !== state.bestFloor + 1) return { ok: false, reason: "out_of_order" };
  const definition = getAincradFloor(floor);
  state.clearedFloors.push(floor);
  state.bestFloor = floor;
  const guardian = guardianByFloor.get(floor) ?? null;
  const rewards = guardian && !state.claimedBossRewards.includes(guardian.id) ? { ...guardian.reward } : null;
  if (guardian && rewards) state.claimedBossRewards.push(guardian.id);
  if (floor % 10 === 0 && floor < 100) state.unlockedCheckpoints.push(floor + 10);
  return {
    ok: true,
    floor,
    checkpointUnlocked: floor % 10 === 0 && floor < 100 ? floor + 10 : null,
    guardian: guardian ? { id: guardian.id, name: guardian.name, role: guardian.role, mechanics: [...guardian.mechanics] } : null,
    rewards,
    finalBossDefeated: Boolean(definition?.finalBoss)
  };
}
