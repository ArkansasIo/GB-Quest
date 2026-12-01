import test from "node:test";
import assert from "node:assert/strict";
import {
  AINCRAD_DISTRICT_QUESTS,
  AINCRAD_TENTH_FLOOR_GUARDIANS,
  acceptAincradQuest,
  applyAincradQuestEvent,
  completeAincradQuest,
  createAincradProgressionState,
  getAincradFloorAccess,
  getAincradGuardian,
  getAincradReputationRank,
  getAvailableAincradQuests,
  recordAincradFloorClear
} from "../../src/mmorpg/systems/aincrad-progression.js";

test("Aincrad contains two linked quests for each of its seven districts", () => {
  assert.equal(AINCRAD_DISTRICT_QUESTS.length, 14);
  for (const districtId of ["crownward", "merchant-ring", "guildspire", "artisan-terrace", "sanctum-gardens", "sky-docks", "hundred-floor-gate"]) {
    const quests = AINCRAD_DISTRICT_QUESTS.filter(quest => quest.districtId === districtId);
    assert.equal(quests.length, 2, districtId);
    assert.equal(quests[1].prerequisites[0], quests[0].id);
  }
});

test("district quests progress, pay rewards once and increase faction reputation", () => {
  const state = createAincradProgressionState();
  assert.equal(getAvailableAincradQuests(state, "crownward").length, 1);
  assert.equal(acceptAincradQuest(state, "aq-crownward-01").ok, true);
  assert.equal(acceptAincradQuest(state, "aq-crownward-02").reason, "prerequisites_missing");
  assert.deepEqual(applyAincradQuestEvent(state, { type: "discover", target: "crownward-beacon", amount: 2 }), [
    { questId: "aq-crownward-01", count: 2 }
  ]);
  assert.equal(completeAincradQuest(state, "aq-crownward-01").reason, "objectives_incomplete");
  applyAincradQuestEvent(state, { type: "discover", target: "crownward-beacon" });
  const completed = completeAincradQuest(state, "aq-crownward-01");
  assert.equal(completed.ok, true);
  assert.equal(completed.reputation, 120);
  assert.equal(getAincradReputationRank(300), "Friendly");
  assert.equal(getAvailableAincradQuests(state, "crownward")[0].id, "aq-crownward-02");
  assert.equal(acceptAincradQuest(state, "aq-crownward-01").reason, "already_completed");
});

test("tower progression unlocks each tenth-floor checkpoint after the prior nine floors", () => {
  const state = createAincradProgressionState();
  assert.equal(getAincradFloorAccess(state, 1).available, true);
  assert.equal(getAincradFloorAccess(state, 10).reason, "checkpoint_locked");
  for (let floor = 1; floor <= 9; floor++) assert.equal(recordAincradFloorClear(state, floor).ok, true);
  assert.deepEqual(getAincradFloorAccess(state, 10), { available: true, reason: null });
  const boss = recordAincradFloorClear(state, 10);
  assert.equal(boss.ok, true);
  assert.equal(boss.guardian.name, "Verdant Warden, Thorn-Crowned");
  assert.equal(boss.rewards.itemId, "verdant-heart-sigil");
  assert.equal(boss.checkpointUnlocked, null);
  assert.equal(recordAincradFloorClear(state, 10).reason, "already_cleared");
  assert.equal(recordAincradFloorClear(state, 12).reason, "out_of_order");
});

test("all ten milestone guardians have unique mechanics and floor 100 is the final boss", () => {
  assert.equal(AINCRAD_TENTH_FLOOR_GUARDIANS.length, 10);
  assert.equal(new Set(AINCRAD_TENTH_FLOOR_GUARDIANS.map(boss => boss.id)).size, 10);
  for (const boss of AINCRAD_TENTH_FLOOR_GUARDIANS) {
    assert.equal(boss.floor % 10, 0);
    assert.ok(boss.mechanics.length >= 3);
    assert.ok(boss.reward.itemId);
    assert.equal(getAincradGuardian(boss.floor).id, boss.id);
  }
  assert.equal(getAincradGuardian(100).name, "Malgreth Shadowbane, Apex of Aether");
  const state = createAincradProgressionState();
  for (let floor = 1; floor <= 100; floor++) {
    const result = recordAincradFloorClear(state, floor);
    assert.equal(result.ok, true, `floor ${floor}`);
    if (floor % 10 === 9 && floor < 100) assert.equal(result.checkpointUnlocked, floor + 1);
  }
  assert.equal(state.bestFloor, 100);
  assert.equal(state.claimedBossRewards.length, 10);
  assert.equal(recordAincradFloorClear(state, 100).reason, "already_cleared");
});

test("invalid floors and unknown quests fail closed", () => {
  const state = createAincradProgressionState();
  assert.equal(getAincradFloorAccess(state, 101).reason, "invalid_floor");
  assert.equal(recordAincradFloorClear(state, 0).reason, "invalid_floor");
  assert.equal(acceptAincradQuest(state, "not-a-quest").reason, "unknown_quest");
});

test("the tower finder exposes the next checkpoint when the preceding floor is cleared", () => {
  const milestoneRun = startTowerRun({ level: 66, floor: 10, bestFloor: 9 });
  assert.equal(milestoneRun.ok, true);
  assert.equal(milestoneRun.run.guardian.name, "Verdant Warden, Thorn-Crowned");
  assert.equal(startTowerRun({ level: 66, floor: 20, bestFloor: 19 }).ok, true);
  assert.equal(startTowerRun({ level: 66, floor: 20, bestFloor: 18 }).reason, "checkpoint_locked");
});
