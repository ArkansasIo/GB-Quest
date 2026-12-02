import test from "node:test";
import assert from "node:assert/strict";

globalThis.G = { aincradPosition: null };
await import("../src/aincrad_city.js");
const city = globalThis.GBQAincradCity;
const scene = new city.Scene();

test("Aincrad scene exposes a seven-district floating capital and 19 service nodes", () => {
  assert.equal(city.definition.id, "aincrad-fortress");
  assert.equal(city.definition.width, 128);
  assert.equal(city.definition.height, 128);
  assert.equal(city.definition.districts.length, 7);
  assert.equal(city.definition.nodes.length, 19);
  assert.deepEqual(city.definition.spawn, { x: 64, y: 66, dir: "down" });
});

test("Aincrad movement has walkable districts, bridges and blocked sky gaps", () => {
  assert.equal(scene.districtAt(64, 60).id, "crownward");
  assert.equal(scene.districtAt(26, 59).id, "merchant-ring");
  assert.equal(scene.onBridge(45, 60), true);
  assert.equal(scene.blocked(64, 66), false);
  assert.equal(scene.blocked(2, 2), true);
  assert.equal(scene.blocked(20, 55), true);
  assert.equal(scene.blocked(64, 55), true); // central Crown Spire footprint
});

test("Aincrad service proximity resolves nearest service without exposing sky gaps", () => {
  scene.x = 58; scene.y = 55; // walkable floor beside the hall, outside the Crown Spire footprint
  assert.equal(scene.blocked(58, 55), false);
  assert.equal(scene.nearestNode().id, "world-map-hall");
  scene.x = 5; scene.y = 5;
  assert.equal(scene.nearestNode(), null);
});

test("Aincrad has named district residents and building interior scene support", () => {
  assert.equal(city.definition.residents.length, 15);
  assert.equal(typeof city.InteriorScene, "function");
  scene.x = 18; scene.y = 58;
  assert.equal(scene.nearestResident().id, "mira-ledger");
  assert.equal(scene.blocked(18, 58), true);
  const interior = new city.InteriorScene(city.definition.residents[0], true);
  assert.equal(interior.resident, true);
  assert.equal(interior.place.name, "CAPTAIN LYRA");
});
