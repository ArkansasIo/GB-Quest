import atlas from "../../../world/maps/index.json" with { type: "json" };
import { AINCRAD_FORTRESS } from "./aincrad-fortress.js";
import { AINCRAD_CITY_MAP } from "./aincrad-city.js";
const mapIndex = new Map(atlas.maps.map(map => [map.id, map]));
const worldHubs = Object.freeze([AINCRAD_FORTRESS]);
export const WORLD_MAP_COUNT = atlas.mapCount;
export function getWorldMap(mapId) { return mapIndex.get(mapId) ?? null; }
export function listWorldMaps({ kind = null, continentId = null, query = "", minLevel = null, maxLevel = null } = {}) {
  const q = query.toLowerCase();
  return atlas.maps.filter(map =>
    (!kind || map.kind === kind) &&
    (!continentId || map.continentId === continentId) &&
    (!q || map.name.toLowerCase().includes(q) || map.id.includes(q)) &&
    (minLevel === null || map.levelRange[1] >= minLevel) &&
    (maxLevel === null || map.levelRange[0] <= maxLevel)
  );
}
export function getWorldHub(hubId) { return worldHubs.find(hub => hub.id === hubId) ?? null; }
export function getWorldHubCityMap(hubId) { return hubId === AINCRAD_FORTRESS.id ? AINCRAD_CITY_MAP : null; }
export function listWorldHubs() { return [...worldHubs]; }
export function getWorldMapSummary() {
  return { ...atlas.counts, total: atlas.mapCount, worldId: atlas.worldId, coordinateSystem: atlas.coordinateSystem, centralHubId: AINCRAD_FORTRESS.id };
}
export function validateWorldMapAtlas() {
  const ids = atlas.maps.map(map => map.id);
  return { valid: ids.length === atlas.mapCount && new Set(ids).size === ids.length &&
    atlas.maps.every(map => map.dimensionsTiles?.length === 2 && map.chunkSize > 0) &&
    worldHubs.some(hub => hub.role === "main-city" && hub.mapAnchor.x === 0.5 && hub.mapAnchor.y === 0.5),
    count: ids.length, expected: atlas.mapCount, centralHub: AINCRAD_FORTRESS.id };
}
