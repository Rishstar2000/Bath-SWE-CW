// findNearbyStores(lat, lng) -> Store[] using OpenStreetMap data.
// Overpass first (best data); Nominatim as fallback when Overpass is overloaded. Results cached by area.
// Only rounded coordinates leave the server (about 1 km), never a user id.
import { chainFromBrand, chainByKey } from '../food/catalogue.js';

const UA = 'Scran/1.0 (University of Bath CM22007 student project)';
// Public Overpass mirrors. Busy ones fail fast (502, or 200 with an HTML error), so ask them all.
const OVERPASS = [
  'https://overpass-api.de/api/interpreter',
  'https://overpass.kumi.systems/api/interpreter',
  'https://maps.mail.ru/osm/tools/overpass/api/interpreter',
];

export function distanceMetres(a, b) {
  const R = 6371000;
  const toRad = (d) => (d * Math.PI) / 180;
  const dLat = toRad(b.lat - a.lat);
  const dLng = toRad(b.lng - a.lng);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(toRad(a.lat)) * Math.cos(toRad(b.lat)) * Math.sin(dLng / 2) ** 2;
  return Math.round(2 * R * Math.asin(Math.sqrt(h)));
}

function toStore(raw) {
  const chain = chainFromBrand(raw.brand || raw.name);
  return {
    id: raw.id,
    name: raw.name || chainByKey(chain)?.name || 'Supermarket',
    chain,
    chainName: chainByKey(chain)?.name ?? null,
    lat: raw.lat,
    lng: raw.lng,
    address: raw.address || null,
  };
}

async function overpass(lat, lng, radius, fetchImpl) {
  const q = `[out:json][timeout:12];nwr["shop"~"^(supermarket|convenience)$"]["name"](around:${radius},${lat},${lng});out center 60;`;
  // Ask every mirror at once and take the first good answer: the main server often hangs.
  const one = async (url) => {
    const res = await fetchImpl(url, {
      method: 'POST',
      headers: { 'User-Agent': UA, 'Content-Type': 'application/x-www-form-urlencoded' },
      body: `data=${encodeURIComponent(q)}`,
      signal: AbortSignal.timeout(20000),
    });
    if (!res.ok) throw new Error(`Overpass ${res.status}`);
    const json = await res.json(); // a 200 with an HTML error page throws here, which is what we want
    return json.elements
      .map((e) => {
        const t = e.tags || {};
        const isConvenience = t.shop === 'convenience';
        const chain = chainFromBrand(t.brand || t.name);
        if (isConvenience && !chain) return null; // independent corner shops have no price data
        return toStore({
          id: `osm-${e.type}-${e.id}`,
          name: t.name,
          brand: t.brand,
          lat: e.lat ?? e.center?.lat,
          lng: e.lon ?? e.center?.lon,
          address: [t['addr:housenumber'], t['addr:street'], t['addr:postcode']].filter(Boolean).join(' ') || null,
        });
      })
      .filter((s) => s && Number.isFinite(s.lat));
  };
  return Promise.any(OVERPASS.map(one)).catch((e) => {
    throw e.errors?.[0] ?? e;
  });
}

async function nominatim(lat, lng, radius, fetchImpl) {
  const dLat = radius / 111000;
  const dLng = radius / (111000 * Math.cos((lat * Math.PI) / 180));
  const params = new URLSearchParams({
    q: 'supermarket',
    format: 'jsonv2',
    limit: '40',
    bounded: '1',
    viewbox: `${lng - dLng},${lat + dLat},${lng + dLng},${lat - dLat}`,
  });
  const res = await fetchImpl(`https://nominatim.openstreetmap.org/search?${params}`, {
    headers: { 'User-Agent': UA },
    signal: AbortSignal.timeout(9000),
  });
  if (!res.ok) throw new Error(`Nominatim ${res.status}`);
  const rows = await res.json();
  return rows.map((r) =>
    toStore({
      id: `osm-${r.osm_type}-${r.osm_id}`,
      name: r.name,
      lat: Number(r.lat),
      lng: Number(r.lon),
      address: r.display_name?.split(',').slice(1, 3).join(',').trim() || null,
    }),
  );
}

export async function findNearbyStores(lat, lng, { radius = 2500, fetchImpl = fetch, cache } = {}) {
  const rLat = Math.round(lat * 100) / 100;
  const rLng = Math.round(lng * 100) / 100;
  const key = `stores:v2:${rLat}:${rLng}:${radius}`;
  const hit = cache ? await cache.get(key, 7 * 24 * 3600) : null;
  let stores = hit?.stores ?? null;
  let source = hit?.source ?? 'OpenStreetMap';
  if (!stores) {
    // Overpass gives the fullest shop list but its servers are often slow or full.
    // Ask Overpass and Nominatim together: use Overpass if it answers within 3 s,
    // otherwise Nominatim now, and cache Overpass's answer for next time when it arrives.
    const op = overpass(rLat, rLng, radius + 800, fetchImpl).then((list) => {
      if (cache && list.length) cache.set(key, { stores: list, source: 'OpenStreetMap (Overpass)' }).catch(() => {});
      return list;
    });
    op.catch(() => {});
    const nm = nominatim(rLat, rLng, radius + 800, fetchImpl);
    nm.catch(() => {});
    const quick = await Promise.race([op.then((list) => ({ list })), new Promise((r) => setTimeout(() => r(null), 3000))]).catch(() => null);
    if (quick?.list?.length) {
      stores = quick.list;
      source = 'OpenStreetMap (Overpass)';
    } else {
      try {
        stores = await nm;
        source = 'OpenStreetMap (Nominatim)';
      } catch (err) {
        stores = await op; // last chance: wait for Overpass after all
        source = 'OpenStreetMap (Overpass)';
      }
      if (cache && stores.length) await cache.set(key, { stores, source });
    }
  }
  const origin = { lat, lng };
  const withDistance = stores
    .map((s) => ({ ...s, distanceMetres: distanceMetres(origin, s) }))
    .filter((s) => s.distanceMetres <= radius)
    .sort((a, b) => a.distanceMetres - b.distanceMetres);
  return { stores: withDistance, source };
}
