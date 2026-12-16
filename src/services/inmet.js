/**
 * Avisos oficiais do INMET buscados direto pelo navegador (sem servidor do Olho na Cheia).
 * O INMET costuma recusar acessos de fora do Brasil; aqui a consulta sai do aparelho da pessoa.
 */
import { INMET_ACTIVE_ALERTS_URL, selectAlertsForPoint } from '../../shared/inmet-core.js';

const CACHE_TTL_MS = 10 * 60 * 1000;
let cache = { fetchedAt: 0, payload: null };

async function fetchPayload() {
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
