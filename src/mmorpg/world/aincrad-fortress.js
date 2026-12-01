import hub from "../../../world/hubs/aincrad-fortress.json" with { type: "json" };

const floorsByNumber = new Map(hub.floors.map(floor => [floor.floor, floor]));

export const AINCRAD_FORTRESS = hub;

export function getAincradFloor(floor) {
  if (!Number.isInteger(floor) || floor < 1 || floor > hub.access.totalFloors) return null;
  return floorsByNumber.get(floor) ?? null;
}

export function listAincradFloors({ region = null, minLevel = null, maxLevel = null, includeBosses = true } = {}) {
  return hub.floors.filter(floor =>
    (!region || floor.region === region) &&
    (minLevel === null || floor.recommendedLevel >= minLevel) &&
    (maxLevel === null || floor.recommendedLevel <= maxLevel) &&
    (includeBosses || !floor.boss && !floor.miniBoss)
  );
}

export function validateAincradFortress() {
  const floors = hub.floors;
  return {
    valid: floors.length === 100 &&
      floors.every((floor, index) => floor.floor === index + 1 && floor.id === `aincrad-floor-${String(index + 1).padStart(3, "0")}`) &&
      floors.filter(floor => floor.checkpoint).length === 10 &&
      floors.filter(floor => floor.boss).length === 10 &&
      hub.mapAnchor.x === 0.5 && hub.mapAnchor.y === 0.5 &&
      hub.access.startingFloor === 1 && hub.access.totalFloors === 100,
    floorCount: floors.length,
    checkpointCount: floors.filter(floor => floor.checkpoint).length,
    bossFloorCount: floors.filter(floor => floor.boss).length,
    miniBossFloorCount: floors.filter(floor => floor.miniBoss).length,
    isWorldCenter: hub.mapAnchor.x === 0.5 && hub.mapAnchor.y === 0.5
  };
}
