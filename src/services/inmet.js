/**
 * Avisos oficiais do INMET buscados direto pelo app (sem servidor do ChuvaViva).
 * No Android usa o HTTP nativo do Capacitor, que não sofre bloqueio de CORS
 * e sai pela conexão do próprio aparelho (no Brasil, aceita pelo INMET).
 */
import { Capacitor, CapacitorHttp } from '@capacitor/core';
import { INMET_ACTIVE_ALERTS_URL, selectAlertsForPoint } from '../../shared/inmet-core.js';

const CACHE_TTL_MS = 10 * 60 * 1000;
let cache = { fetchedAt: 0, payload: null };

async function fetchPayload() {
  if (Capacitor.isNativePlatform()) {
    const res = await CapacitorHttp.get({
      url: INMET_ACTIVE_ALERTS_URL,
      headers: { Accept: 'application/json' },
      connectTimeout: 8000,
      readTimeout: 12000
    });
    if (res.status < 200 || res.status >= 300) throw new Error(`INMET HTTP ${res.status}`);
    return typeof res.data === 'string' ? JSON.parse(res.data) : res.data;
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 12000);
  try {
    const res = await fetch(INMET_ACTIVE_ALERTS_URL, { signal: controller.signal });
    if (!res.ok) throw new Error(`INMET HTTP ${res.status}`);
    return await res.json();
  } finally {
    clearTimeout(timer);
  }
}

/** Returns { status: 'live' | 'unavailable', alerts } for the given coordinate */
export async function fetchInmetAlertsDirect(lat, lon) {
  try {
    if (!cache.payload || Date.now() - cache.fetchedAt >= CACHE_TTL_MS) {
      cache = { fetchedAt: Date.now(), payload: await fetchPayload() };
    }
    return { status: 'live', alerts: selectAlertsForPoint(cache.payload, lat, lon) };
  } catch {
    return { status: 'unavailable', alerts: [] };
  }
}
