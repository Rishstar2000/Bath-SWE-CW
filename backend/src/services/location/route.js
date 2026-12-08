// getRoute(from, to): walking route from the OSRM foot profile hosted by openstreetmap.de (free, no key).
const UA = 'Scran/1.0 (University of Bath CM22007 student project)';

export async function getRoute(from, to, opts = {}) {
  return getMultiRoute([from, to], opts);
}

// A route through several points in order: home, shop A, shop B (FR-4.2 shop mixes).
export async function getMultiRoute(points, { mode = 'foot', fetchImpl = fetch } = {}) {
  const profile = mode === 'bike' ? 'routed-bike' : mode === 'car' ? 'routed-car' : 'routed-foot';
  const coords = points.map((p) => `${p.lng},${p.lat}`).join(';');
  const url = `https://routing.openstreetmap.de/${profile}/route/v1/driving/${coords}?overview=full&geometries=geojson&steps=true`;
  const res = await fetchImpl(url, { headers: { 'User-Agent': UA }, signal: AbortSignal.timeout(10000) });
  if (!res.ok) throw new Error(`Routing service returned ${res.status}`);
  const json = await res.json();
  const route = json.routes?.[0];
  if (json.code !== 'Ok' || !route) throw new Error('No route found');
  const steps = route.legs.flatMap((l) => l.steps).map((s) => ({
    instruction: describe(s),
    distanceMetres: Math.round(s.distance),
  }));
  return {
    mode,
    distanceMetres: Math.round(route.distance),
    durationSeconds: Math.round(route.duration),
    geometry: route.geometry.coordinates.map(([lng, lat]) => [lat, lng]),
    steps: steps.filter((s) => s.instruction),
    source: 'OSRM via routing.openstreetmap.de',
  };
}

function describe(step) {
  const m = step.maneuver || {};
  const road = step.name ? ` onto ${step.name}` : '';
  switch (m.type) {
    case 'depart':
      return `Head ${m.bearing_after != null ? compass(m.bearing_after) : 'off'}${step.name ? ` on ${step.name}` : ''}`;
    case 'arrive':
      return 'Arrive at the shop';
    case 'waypoint':
      return 'Arrive at the first shop';
    case 'turn':
    case 'end of road':
    case 'fork':
      return `Turn ${m.modifier || ''}${road}`.replace(/\s+/g, ' ').trim();
    case 'roundabout':
    case 'rotary':
      return `At the roundabout, take exit ${m.exit ?? ''}${road}`.trim();
    case 'new name':
    case 'continue':
      return step.name ? `Continue on ${step.name}` : null;
    default:
      return step.name ? `Continue on ${step.name}` : null;
  }
}

function compass(b) {
  return ['north', 'north-east', 'east', 'south-east', 'south', 'south-west', 'west', 'north-west'][Math.round(b / 45) % 8];
}
