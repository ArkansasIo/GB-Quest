import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";

globalThis.G = globalThis.G || { aincradPosition: null };
await import("../src/aincrad_city.js");
const city = globalThis.GBQAincradCity;
const hub = JSON.parse(fs.readFileSync(new URL("../world/hubs/aincrad-fortress.json", import.meta.url), "utf8"));
const cityMap = JSON.parse(fs.readFileSync(new URL("../world/hubs/aincrad-city-map.json", import.meta.url), "utf8"));
const THEMES = ["dungeon", "crypt", "ice", "lava", "temple", "void"];

test("the runtime has the same ten regions as the Aincrad floor manifest", () => {
  const manifest = [...new Set(hub.floors.map(f => f.region))];
  assert.equal(city.regions.length, 10);
  assert.deepEqual(city.regions.map(r => r.name), manifest.map(n => n.toUpperCase()));
  for (const r of city.regions) assert.ok(THEMES.includes(r.theme), `${r.name} uses a real dungeon theme`);
});

test("every one of the 100 floors matches the manifest: region, level, guardians and checkpoints", () => {
  for (const f of hub.floors) {
    const info = city.floor(f.floor);
    assert.equal(info.region, f.region.toUpperCase(), `floor ${f.floor} region`);
    assert.equal(info.level, f.recommendedLevel, `floor ${f.floor} level`);
    assert.equal(info.boss, f.boss, `floor ${f.floor} guardian`);
    assert.equal(info.miniBoss, f.miniBoss, `floor ${f.floor} mini-boss`);
    assert.equal(info.finalBoss, f.finalBoss, `floor ${f.floor} final guardian`);
    assert.equal(info.checkpoint, f.checkpoint, `floor ${f.floor} checkpoint`);
  }
  assert.equal(city.floor(0).floor, 1); assert.equal(city.floor(250).floor, 100);
  assert.equal(globalThis.aincradFloorTheme(45), "lava"); assert.equal(globalThis.aincradFloorTheme(85), "ice");
});

test("the city screen and the city map file agree on every service position", () => {
  const scene = new city.Scene();
  for (const node of cityMap.serviceNodes) {
    const s = city.definition.nodes.find(n => n.id === node.id);
    assert.ok(s, `${node.id} exists in the city screen`);
    assert.deepEqual({ x: s.x, y: s.y }, node.position, `${node.id} position`);
    const reachable = [[1, 0], [-1, 0], [0, 1], [0, -1]].some(([dx, dy]) => !scene.blocked(s.x + dx * 2, s.y + dy * 2));
    assert.ok(reachable, `${node.id} can be reached on foot`);
  }
});

test("the tower is Aincrad's: region themes, region labels at the lift and a floor banner", () => {
  const world = fs.readFileSync(new URL("../src/data_world.js", import.meta.url), "utf8");
  const scenes = fs.readFileSync(new URL("../src/scenes_world.js", import.meta.url), "utf8");
  const build = fs.readFileSync(new URL("../tools/build.cjs", import.meta.url), "utf8");
  assert.match(world, /name: 'AINCRAD TOWER'/);
  assert.match(world, /tw\.id === 'tower' && typeof aincradFloorTheme === 'function'/);
  assert.match(scenes, /aincradFloor\(f\)\.region/);
  assert.equal((scenes.match(/aincradFloorBanner\(/g) || []).length, 2, "banner on entering and on climbing");
  assert.match(build, /'aincrad_city'/);
  const citySrc = fs.readFileSync(new URL("../src/aincrad_city.js", import.meta.url), "utf8");
  assert.match(citySrc, /for \(const s of scenes\.slice\(field \+ 1\)\) removeScene\(s\)/, "entering a floor closes the city screens and menus above the field");
  const read = page => fs.readFileSync(new URL("../" + page, import.meta.url), "utf8");
  assert.ok(read("index.html").includes('src="src/aincrad_city.js"'), "index.html loads the Aincrad city");
  assert.ok(read("dist/gbquest.html").includes("AincradCityScene"), "the built game includes the Aincrad city");
});
