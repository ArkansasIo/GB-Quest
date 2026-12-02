import test from "node:test";
import assert from "node:assert/strict";
import {
  AINCRAD_CITY_MAP, getAincradCityMap, getAincradDistrict, getAincradServiceNode,
  findAincradServiceAt, getAincradTravelRoute, isAincradSafeZone, listAincradDistricts, listAincradServiceNodes, validateAincradCityMap
} from "../../src/mmorpg/world/aincrad-city.js";

test("Aincrad is a navigable seven-district floating capital", () => {
  assert.equal(AINCRAD_CITY_MAP.hubId, "aincrad-fortress");
  assert.deepEqual(AINCRAD_CITY_MAP.spawn, { x: 64, y: 66, facing: "north", districtId: "crownward" });
  assert.equal(listAincradDistricts().length, 7);
  assert.equal(getAincradDistrict("hundred-floor-gate").landmark, "The Ascension Lift");
  assert.equal(getAincradDistrict("missing"), null);
  assert.equal(getAincradCityMap().dimensionsTiles[0], 128);
});

test("Aincrad service nodes and skybridge routes resolve by ID and district", () => {
  assert.equal(listAincradServiceNodes().length, 19);
  assert.equal(listAincradServiceNodes({ districtId: "merchant-ring" }).length, 3);
  assert.equal(listAincradServiceNodes({ service: "bank" })[0].id, "bank-vault");
  assert.equal(listAincradServiceNodes({ query: "auction" })[0].id, "auction-house");
  assert.equal(getAincradServiceNode("ascension-lift").service, "tower_lobby");
  assert.equal(findAincradServiceAt(64, 96).id, "ascension-lift");
  assert.equal(findAincradServiceAt(64, 96, { districtId: "merchant-ring" }), null);
  assert.equal(findAincradServiceAt(NaN, 96), null);
  assert.equal(isAincradSafeZone(), true);
  assert.equal(getAincradTravelRoute("crownward", "hundred-floor-gate").mode, "crown-elevator");
  assert.equal(getAincradTravelRoute("unknown", "merchant-ring"), null);
});

test("Aincrad city layout has valid coordinates, links and safe-zone rules", () => {
  assert.deepEqual(validateAincradCityMap(), {
    valid: true, districtCount: 7, serviceCount: 19, routeCount: 6, safeZone: true
  });
});
