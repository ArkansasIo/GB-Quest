import test from "node:test";
import assert from "node:assert/strict";
import { AINCRAD_FORTRESS, getAincradFloor, listAincradFloors, validateAincradFortress } from "../../src/mmorpg/world/aincrad-fortress.js";
import { getWorldHub, getWorldHubCityMap, listWorldHubs, validateWorldMapAtlas } from "../../src/mmorpg/world/map-registry.js";

test("Aincrad Fortress is the central floating capital with one hundred floors", () => {
  assert.equal(AINCRAD_FORTRESS.name, "Aincrad Fortress");
  assert.equal(AINCRAD_FORTRESS.role, "main-city");
  assert.deepEqual(AINCRAD_FORTRESS.mapAnchor, { x: 0.5, y: 0.5, normalized: true, region: "world-center" });
  assert.equal(AINCRAD_FORTRESS.floors.length, 100);
  assert.equal(getWorldHub("aincrad-fortress").role, "main-city");
  assert.equal(getWorldHub("aincrad-fortress").cityMapId, "aincrad-fortress-city-map");
  assert.equal(getWorldHubCityMap("aincrad-fortress").spawn.districtId, "crownward");
  assert.equal(getWorldHubCityMap("missing"), null);
  assert.equal(listWorldHubs().length, 1);
  assert.equal(validateWorldMapAtlas().valid, true);
  assert.equal(getAincradFloor(1).floor, 1);
  assert.equal(getAincradFloor(100).finalBoss, true);
  assert.equal(getAincradFloor(0), null);
  assert.equal(getAincradFloor(101), null);
  assert.deepEqual(validateAincradFortress(), {
    valid: true, floorCount: 100, checkpointCount: 10, bossFloorCount: 10,
    miniBossFloorCount: 10, isWorldCenter: true
  });
});

test("Aincrad floor catalogue filters regions, level bands and boss floors", () => {
  assert.equal(listAincradFloors({ region: "Verdant Dawn" }).length, 10);
  assert.equal(listAincradFloors({ minLevel: 696, maxLevel: 696 })[0].floor, 100);
  assert.equal(listAincradFloors({ includeBosses: false }).some(floor => floor.boss || floor.miniBoss), false);
  assert.equal(getAincradFloor(10).checkpoint, true);
  assert.equal(getAincradFloor(5).miniBoss, true);
});
