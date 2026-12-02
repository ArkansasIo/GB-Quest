import cityMap from "../../../world/hubs/aincrad-city-map.json" with { type: "json" };

const districtIndex = new Map(cityMap.districts.map(district => [district.id, district]));
const serviceIndex = new Map(cityMap.serviceNodes.map(node => [node.id, node]));

export const AINCRAD_CITY_MAP = cityMap;

export function getAincradCityMap() { return cityMap; }
export function getAincradDistrict(districtId) { return districtIndex.get(districtId) ?? null; }
export function listAincradDistricts() { return [...cityMap.districts]; }
export function getAincradServiceNode(nodeId) { return serviceIndex.get(nodeId) ?? null; }
export function findAincradServiceAt(x, y, { maxDistance = 2, districtId = null } = {}) {
  if (!Number.isFinite(x) || !Number.isFinite(y) || !Number.isFinite(maxDistance) || maxDistance < 0) return null;
  let nearest = null;
  let nearestDistance = Infinity;
  for (const node of cityMap.serviceNodes) {
    if (districtId && node.districtId !== districtId) continue;
    const distance = Math.hypot(node.position.x - x, node.position.y - y);
    if (distance <= Math.min(maxDistance, node.interactionRadius) && distance < nearestDistance) {
      nearest = node;
      nearestDistance = distance;
    }
  }
  return nearest ? { ...nearest, distance: Number(nearestDistance.toFixed(3)) } : null;
}
export function isAincradSafeZone() {
  return !cityMap.safety.combatAllowed && !cityMap.safety.pvpAllowed && cityMap.safety.guarded;
}
export function listAincradServiceNodes({ districtId = null, service = null, query = "" } = {}) {
  const needle = String(query).trim().toLowerCase();
  return cityMap.serviceNodes.filter(node =>
    (!districtId || node.districtId === districtId) &&
    (!service || node.service === service) &&
    (!needle || `${node.name} ${node.id} ${node.service}`.toLowerCase().includes(needle))
  );
}
export function getAincradTravelRoute(from, to) {
  return cityMap.travelRoutes.find(route =>
    route.from === from && route.to === to || route.from === to && route.to === from
  ) ?? null;
}
export function validateAincradCityMap() {
  const districtIds = cityMap.districts.map(district => district.id);
  const serviceIds = cityMap.serviceNodes.map(node => node.id);
  const districtSet = new Set(districtIds);
  const routeIds = cityMap.travelRoutes.map(route => route.id);
  return {
    valid: cityMap.dimensionsTiles.length === 2 &&
      cityMap.spawn.x >= 0 && cityMap.spawn.x < cityMap.dimensionsTiles[0] &&
      cityMap.spawn.y >= 0 && cityMap.spawn.y < cityMap.dimensionsTiles[1] &&
      districtSet.has(cityMap.spawn.districtId) &&
      new Set(districtIds).size === districtIds.length &&
      new Set(serviceIds).size === serviceIds.length &&
      new Set(routeIds).size === routeIds.length &&
      cityMap.serviceNodes.every(node => districtSet.has(node.districtId) &&
        node.position.x >= 0 && node.position.x < cityMap.dimensionsTiles[0] &&
        node.position.y >= 0 && node.position.y < cityMap.dimensionsTiles[1]) &&
      cityMap.travelRoutes.every(route => districtSet.has(route.from) && districtSet.has(route.to)),
    districtCount: districtIds.length,
    serviceCount: serviceIds.length,
    routeCount: routeIds.length,
    safeZone: !cityMap.safety.combatAllowed && !cityMap.safety.pvpAllowed
  };
}
