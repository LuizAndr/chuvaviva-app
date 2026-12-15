import { config } from '../config.js';
import { INMET_ACTIVE_ALERTS_URL, selectAlertsForPoint } from '../../shared/inmet-core.js';

// Fixed official INMET endpoint (anti-SSRF: never user-controlled)
const CACHE_TTL_MS = 10 * 60 * 1000;

let cached = { fetchedAt: 0, status: 'unavailable', payload: null };

/**
 * Official INMET warnings whose polygon covers (lat, lon), with a 10-minute
 * cache of the national feed. INMET often blocks requests from outside Brazil;
 * in that case the status is 'unavailable' and the list is empty.
 */
export async function fetchOfficialInmetAlerts(lat, lon) {
  if (!config.enableInmetSync) {
    return { status: 'disabled', alerts: [] };
  }

  const now = Date.now();
  if (now - cached.fetchedAt >= CACHE_TTL_MS) {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 8000);
    try {
      const res = await fetch(INMET_ACTIVE_ALERTS_URL, {
        signal: controller.signal,
        headers: { Accept: 'application/json' }
      });
      if (!res.ok) throw new Error(`INMET HTTP ${res.status}`);
      const payload = await res.json();
      cached = { fetchedAt: now, status: 'live', payload };
    } catch {
      cached = { fetchedAt: now, status: 'unavailable', payload: null };
    } finally {
      clearTimeout(timeout);
    }
  }

  return {
    status: cached.status,
    alerts: cached.payload ? selectAlertsForPoint(cached.payload, lat, lon) : []
  };
}
