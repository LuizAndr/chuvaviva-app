import { CITIES } from '../data/cities.js';

const LAST_LOCATION_KEY = 'olhonacheia_user_location_v1';

/** Haversine distance in kilometers between two GPS coordinates */
function distanceKm(lat1, lon1, lat2, lon2) {
  const R = 6371;
  const dLat = ((lat2 - lat1) * Math.PI) / 180;
  const dLon = ((lon2 - lon1) * Math.PI) / 180;
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos((lat1 * Math.PI) / 180) *
      Math.cos((lat2 * Math.PI) / 180) *
      Math.sin(dLon / 2) ** 2;
  return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

/**
 * Reverse geocodes coordinates into a human-friendly Brazilian neighborhood/city label.
 * Falls back gracefully to formatted coordinates if offline.
 */
export async function reverseGeocode(lat, lon) {
  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 5000);
    const url = `https://api.bigdatacloud.net/data/reverse-geocode-client?latitude=${lat}&longitude=${lon}&localityLanguage=pt`;
    const res = await fetch(url, { signal: controller.signal });
    clearTimeout(timer);
    if (!res.ok) throw new Error('geocode_failed');
    const data = await res.json();

    const locality = data.locality || '';
    const city = data.city || data.principalSubdivision || '';
    if (locality && city && locality !== city) return `${locality}, ${city}`;
    if (city) return city;
    if (locality) return locality;
  } catch {
    // Fallback below
  }
  return `${lat.toFixed(3)}, ${lon.toFixed(3)}`;
}

/**
 * Finds the nearest reference city within 55 km. Elsewhere, returns a single
 * estimate point at the user's GPS position.
 */
export function resolveLocationContext(lat, lon, label) {
  let nearestKey = null;
  let minDist = Infinity;

  Object.entries(CITIES).forEach(([key, city]) => {
    const d = distanceKm(lat, lon, city.lat, city.lon);
    if (d < minDist) {
      minDist = d;
      nearestKey = key;
    }
  });

  if (nearestKey && minDist <= 55) {
    const city = CITIES[nearestKey];
    return {
      key: nearestKey,
      name: label || city.name,
      basin: city.basin,
      lat,
      lon,
      zoom: 13,
      zones: city.zones
    };
  }

  // Outside the reference cities there are no known flood points: show a single
  // estimate for the user's own position instead of inventing nearby sectors.
  return {
    key: `gps-${lat.toFixed(2)}-${lon.toFixed(2)}`,
    name: label || 'Sua localização',
    basin: `Região de ${label || 'sua localização'}`,
    lat,
    lon,
    zoom: 13,
    zones: [
      {
        id: 'local-center',
        name: `Sua região · ${label || 'estimativa'}`,
        bairro: 'Estimativa para um raio de ~500 m',
        lat,
        lon,
        radiusM: 450,
        bias: 1.0,
        route: 'Evite vias rebaixadas e córregos próximos durante chuva forte.'
      }
    ]
  };
}

export function loadSavedLocation() {
  try {
    const raw = localStorage.getItem(LAST_LOCATION_KEY);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

export function saveUserLocation(loc) {
  try {
    localStorage.setItem(LAST_LOCATION_KEY, JSON.stringify(loc));
  } catch {
    // Ignore storage quota errors
  }
}
