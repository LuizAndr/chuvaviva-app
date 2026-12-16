/**
 * Unified Telemetry, Historical Flood Prediction & Community API Client.
 *
 * - If VITE_API_BASE_URL is configured, connects to the Olho na Cheia backend
 *   (shared community reports, voting, INMET official alerts, SQLite historical hotspots).
 * - Otherwise (or if backend is unreachable), transparently falls back to direct
 *   Open-Meteo Weather (past_days=5 + forecast_days=2) + GloFAS Flood API so
 *   5-day antecedent precipitation prediction works standalone out-of-the-box.
 */

import { fetchInmetAlertsDirect } from './inmet.js';

const TELEMETRY_CACHE_KEY = 'olhonacheia_last_telemetry_v2';
const API_BASE = (import.meta.env.VITE_API_BASE_URL || '').replace(/\/+$/, '');
const DECAY_K = 0.78;

/**
 * Index of the current hour in Open-Meteo's hourly series. The series uses the
 * location's local time (timezone=auto), not the device's timezone.
 */
function currentHourIndex(wData, nowMs = Date.now()) {
  const times = Array.isArray(wData?.hourly?.time) ? wData.hourly.time : [];
  const offsetSec = Number(wData?.utc_offset_seconds ?? 0);
  const local = new Date(nowMs + offsetSec * 1000);
  const idx = times.indexOf(local.toISOString().slice(0, 13) + ':00');
  return idx >= 0 ? idx : 5 * 24 + local.getUTCHours();
}

export function hasBackendConfigured() {
  return Boolean(API_BASE);
}

function computeLocalPrediction(past5Days, next6hMm, riverDischarge, baselineFlow) {
  const past5DaysRainMm = +past5Days.reduce((a, b) => a + b, 0).toFixed(1);
  let apiIndex = 0;
  for (let i = 0; i < past5Days.length; i++) {
    apiIndex += past5Days[i] * Math.pow(DECAY_K, past5Days.length - i);
  }
  const soilSaturationPct = Math.min(100, Math.round((apiIndex / 65) * 100));
  const flowRatio = baselineFlow > 1 ? riverDischarge / baselineFlow : 1;

  const rainScore = Math.min(45, (next6hMm / 35) * 45);
  const satScore = Math.min(35, (soilSaturationPct / 100) * 35);
  const flowScore = Math.min(15, Math.max(0, (flowRatio - 1) * 25));
  const probabilityPct = Math.min(98, Math.round(rainScore + satScore + flowScore));

  const predictedLevel =
    probabilityPct >= 75
      ? 'emergencia'
      : probabilityPct >= 50
        ? 'alerta'
        : probabilityPct >= 25
          ? 'atencao'
          : 'normal';

  return {
    past5DaysRainMm,
    past5DaysSeries: past5Days.map((v) => +v.toFixed(1)),
    soilSaturationPct,
    next6hRainMm: +next6hMm.toFixed(1),
    riverAnomalyRatio: +flowRatio.toFixed(2),
    probabilityPct,
    predictedLevel,
    summary: `Acumulado de ${past5DaysRainMm} mm nos últimos 5 dias (solo ~${soilSaturationPct}% saturado) + previsão de ${next6hMm.toFixed(1)} mm nas próximas 6h.`,
    predictedHotspots: []
  };
}

export async function fetchMonitorBundle(lat, lon, stateHint = '') {
  // 1. Try Olho na Cheia Backend if configured
  if (API_BASE) {
    try {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 7000);
      const qs = new URLSearchParams({
        lat: String(lat),
        lon: String(lon),
        radiusKm: '25',
        state: stateHint
      });
      const res = await fetch(`${API_BASE}/api/monitor?${qs}`, { signal: controller.signal });
      clearTimeout(timer);
      if (res.ok) {
        const data = await res.json();
        // Server outside Brazil is often blocked by INMET: fall back to a direct query
        if (data.officialAlertsStatus !== 'live' && data.officialAlertsStatus !== 'disabled') {
          const direct = await fetchInmetAlertsDirect(lat, lon);
          data.officialAlerts = direct.alerts;
          data.officialAlertsStatus = direct.status;
        }
        const bundle = {
          status: 'ok',
          backendConnected: true,
          currentRain: Number(data.currentRain ?? 0),
          riverDischarge: Number(data.riverDischarge ?? 0),
          hourlyRain: Array.isArray(data.hourlyRain) ? data.hourlyRain : Array(12).fill(0),
          prediction: data.prediction,
          officialAlerts: Array.isArray(data.officialAlerts) ? data.officialAlerts : [],
          officialAlertsStatus: data.officialAlertsStatus || 'unavailable',
          communityReports: Array.isArray(data.communityReports) ? data.communityReports : [],
          updatedAt: new Date(data.updatedAt || Date.now())
        };
        try {
          localStorage.setItem(TELEMETRY_CACHE_KEY, JSON.stringify(bundle));
        } catch {
          // Ignore quota error
        }
        return bundle;
      }
    } catch {
      // Fall through to direct Open-Meteo telemetry
    }
  }

  // 2. Direct Open-Meteo (past_days=5 + forecast_days=2) + GloFAS Flood API
  const weatherUrl =
    `https://api.open-meteo.com/v1/forecast?latitude=${lat}&longitude=${lon}` +
    `&current=precipitation,rain&hourly=precipitation&daily=precipitation_sum` +
    `&past_days=5&forecast_days=2&timezone=auto`;
  const floodUrl =
    `https://flood-api.open-meteo.com/v1/flood?latitude=${lat}&longitude=${lon}` +
    `&daily=river_discharge&past_days=5&forecast_days=2`;

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 8000);

  try {
    // Official INMET alerts fetched directly in parallel (no Olho na Cheia server needed)
    const inmetPromise = fetchInmetAlertsDirect(lat, lon);
    const [wRes, fRes] = await Promise.all([
      fetch(weatherUrl, { signal: controller.signal }),
      fetch(floodUrl, { signal: controller.signal }).catch(() => null)
    ]);
    clearTimeout(timeout);
    if (!wRes.ok) throw new Error('telemetry_unavailable');
    const inmet = await inmetPromise;

    const wData = await wRes.json();
    const fData = fRes && fRes.ok ? await fRes.json() : null;

    const dailySums = Array.isArray(wData.daily?.precipitation_sum)
      ? wData.daily.precipitation_sum.map((v) => Number(v || 0))
      : [0, 0, 0, 0, 0];
    const past5Days = dailySums.slice(0, 5);

    const allHourly = Array.isArray(wData.hourly?.precipitation)
      ? wData.hourly.precipitation.map((v) => Number(v || 0))
      : [];
    const todayOffset = currentHourIndex(wData);
    const hourlyRain = allHourly.slice(todayOffset, todayOffset + 12);
    const next6hMm = hourlyRain.slice(0, 6).reduce((a, b) => a + b, 0);
    const currentRain = +Number(wData.current?.precipitation ?? 0).toFixed(1);

    const discharges = Array.isArray(fData?.daily?.river_discharge)
      ? fData.daily.river_discharge.map((v) => Number(v || 0))
      : [];
    const baselineFlow =
      discharges.slice(0, 5).reduce((a, b) => a + b, 0) / Math.max(1, discharges.slice(0, 5).length);
    const riverDischarge = +Number(discharges[5] ?? discharges[discharges.length - 1] ?? 0).toFixed(1);

    const prediction = computeLocalPrediction(past5Days, next6hMm, riverDischarge, baselineFlow);

    const bundle = {
      status: 'ok',
      backendConnected: false,
      currentRain,
      riverDischarge,
      hourlyRain: hourlyRain.length ? hourlyRain : Array(12).fill(currentRain),
      prediction,
      officialAlerts: inmet.alerts,
      officialAlertsStatus: inmet.status,
      communityReports: [],
      updatedAt: new Date()
    };

    try {
      localStorage.setItem(TELEMETRY_CACHE_KEY, JSON.stringify(bundle));
    } catch {
      // Ignore quota error
    }
    return bundle;
  } catch {
    clearTimeout(timeout);
    const isOffline = typeof navigator !== 'undefined' && navigator.onLine === false;
    try {
      const cached = JSON.parse(localStorage.getItem(TELEMETRY_CACHE_KEY));
      if (cached) {
        return {
          ...cached,
          status: isOffline ? 'offline' : 'error',
          hasCache: true,
          updatedAt: new Date(cached.updatedAt || Date.now())
        };
      }
    } catch {
      // Ignore parse error
    }
    return {
      status: isOffline ? 'offline' : 'error',
      hasCache: false,
      backendConnected: false,
      currentRain: 0,
      riverDischarge: 0,
      hourlyRain: Array(12).fill(0),
      prediction: computeLocalPrediction([0, 0, 0, 0, 0], 0, 0, 0),
      officialAlerts: [],
      officialAlertsStatus: 'unavailable',
      communityReports: [],
      updatedAt: new Date()
    };
  }
}

export async function publishReportToBackend(payload) {
  if (!API_BASE) return null;
  const res = await fetch(`${API_BASE}/api/reports`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload)
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || 'Erro ao publicar relato.');
  return data.report;
}

export async function voteCommunityReport(reportId, vote) {
  if (!API_BASE) return null;
  const res = await fetch(`${API_BASE}/api/reports/${encodeURIComponent(reportId)}/vote`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ vote })
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || 'Não foi possível registrar sua validação.');
  return data.report;
}

export async function fetchRainViewerRadarTileUrl() {
  try {
    const res = await fetch('https://api.rainviewer.com/public/weather-maps.json');
    if (!res.ok) return null;
    const data = await res.json();
    const past = data?.radar?.past;
    if (!Array.isArray(past) || !past.length) return null;
    const latest = past[past.length - 1];
    const host = data.host || 'https://tilecache.rainviewer.com';
    return `${host}${latest.path}/256/{z}/{x}/{y}/2/1_1.png`;
  } catch {
    return null;
  }
}

/**
 * Classifies zone flood risk incorporating both current weather and
 * 5-day antecedent soil saturation multiplier.
 */
export function classifyFloodRisk(rainMm, discharge, bias, soilSaturationPct = 0) {
  const saturationMultiplier = 1 + (Math.min(100, soilSaturationPct) / 100) * 0.45;
  const weightedRain = +(rainMm * bias).toFixed(1);
  const depthCm = Math.round(
    (weightedRain * 1.45 + Math.max(0, discharge - 25) * 0.22 * bias) * saturationMultiplier
  );

  let level = 'normal';
  let road = 'Transitável';
  if (depthCm >= 50 || weightedRain >= 35) {
    level = 'emergencia';
    road = 'Intransitável · risco de arraste';
  } else if (depthCm >= 28 || weightedRain >= 18) {
    level = 'alerta';
    road = 'Lâmina d’água · tráfego lento';
  } else if (depthCm >= 12 || weightedRain >= 6) {
    level = 'atencao';
    road = 'Transitável com cautela';
  }

  return {
    rainMm: weightedRain,
    depthCm,
    flow: +(discharge * bias).toFixed(1),
    level,
    road
  };
}
