/**
 * Hydrological Flood Risk Prediction Engine based on:
 * 1. Antecedent Precipitation Index (API) from the previous 5 days (soil/drainage saturation)
 * 2. Current & next 6-hour rainfall forecast (Open-Meteo Weather API)
 * 3. River discharge anomaly vs 5-day baseline (Open-Meteo GloFAS Flood API)
 * 4. Learned historical community flood hotspots from SQLite
 */

const DECAY_K = 0.78;
const RAW_CACHE_TTL_MS = 10 * 60 * 1000;
const RAW_CACHE_MAX_ENTRIES = 500;

// Cache of raw Open-Meteo responses per ~1.1 km cell, so repeated /api/monitor
// calls do not hit the free (non-commercial, rate-limited) API every time.
const rawCache = new Map();

function cacheKey(lat, lon) {
  return `${lat.toFixed(2)},${lon.toFixed(2)}`;
}

/**
 * Finds the index of the current hour inside Open-Meteo's hourly series.
 * The series is in the location's local time (timezone=auto), so the server
 * clock/timezone must not be used directly.
 */
export function currentHourIndex(wData, nowMs = Date.now()) {
  const times = Array.isArray(wData?.hourly?.time) ? wData.hourly.time : [];
  const offsetSec = Number(wData?.utc_offset_seconds ?? 0);
  const localHour = new Date(nowMs + offsetSec * 1000).toISOString().slice(0, 13) + ':00';
  const idx = times.indexOf(localHour);
  if (idx >= 0) return idx;
  // Fallback: 5 past days of 24h + current local hour at the location
  return 5 * 24 + new Date(nowMs + offsetSec * 1000).getUTCHours();
}

async function fetchRawTelemetry(lat, lon) {
  const key = cacheKey(lat, lon);
  const hit = rawCache.get(key);
  if (hit && Date.now() - hit.fetchedAt < RAW_CACHE_TTL_MS) return hit;

  const weatherUrl =
    `https://api.open-meteo.com/v1/forecast?latitude=${lat}&longitude=${lon}` +
    `&current=precipitation,rain&hourly=precipitation,precipitation_probability` +
    `&daily=precipitation_sum&past_days=5&forecast_days=2&timezone=auto`;
  const floodUrl =
    `https://flood-api.open-meteo.com/v1/flood?latitude=${lat}&longitude=${lon}` +
    `&daily=river_discharge&past_days=5&forecast_days=2`;

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 8000);
  try {
    const [wRes, fRes] = await Promise.all([
      fetch(weatherUrl, { signal: controller.signal }),
      fetch(floodUrl, { signal: controller.signal }).catch(() => null)
    ]);
    if (!wRes.ok) throw new Error('open_meteo_unavailable');
    const wData = await wRes.json();
    const fData = fRes && fRes.ok ? await fRes.json() : null;

    const entry = { fetchedAt: Date.now(), wData, fData };
    if (rawCache.size >= RAW_CACHE_MAX_ENTRIES) {
      rawCache.delete(rawCache.keys().next().value);
    }
    rawCache.set(key, entry);
    return entry;
  } finally {
    clearTimeout(timer);
  }
}

export function clearTelemetryCache() {
  rawCache.clear();
}

export async function fetchHydroPrediction(lat, lon, historicalHotspots = []) {
  try {
    const { wData, fData } = await fetchRawTelemetry(lat, lon);

    // Daily sums: indices 0..4 are the previous 5 days, index 5 is today, index 6 is tomorrow
    const dailySums = Array.isArray(wData.daily?.precipitation_sum)
      ? wData.daily.precipitation_sum.map((v) => Number(v || 0))
      : [];
    const past5Days = dailySums.slice(0, 5);
    const past5DaysTotalMm = +past5Days.reduce((acc, v) => acc + v, 0).toFixed(1);

    // Antecedent Precipitation Index (most recent day has highest weight)
    let apiIndex = 0;
    for (let i = 0; i < past5Days.length; i++) {
      const daysAgo = past5Days.length - i;
      apiIndex += past5Days[i] * Math.pow(DECAY_K, daysAgo);
    }

    // Current + next 12h hourly rain
    const allHourly = Array.isArray(wData.hourly?.precipitation)
      ? wData.hourly.precipitation.map((v) => Number(v || 0))
      : [];
    const todayOffset = currentHourIndex(wData);
    const hourlyRain = allHourly.slice(todayOffset, todayOffset + 12);
    const next6hMm = +hourlyRain.slice(0, 6).reduce((a, b) => a + b, 0).toFixed(1);
    const currentRain = +Number(wData.current?.precipitation ?? 0).toFixed(1);

    // River discharge anomaly vs 5-day baseline
    const discharges = Array.isArray(fData?.daily?.river_discharge)
      ? fData.daily.river_discharge.map((v) => Number(v || 0))
      : [];
    const baselineFlow =
      discharges.slice(0, 5).reduce((a, b) => a + b, 0) / Math.max(1, discharges.slice(0, 5).length);
    const riverDischarge = +Number(discharges[5] ?? discharges[discharges.length - 1] ?? 0).toFixed(1);
    const flowRatio = baselineFlow > 1 ? riverDischarge / baselineFlow : 1;

    // Soil & urban drainage saturation (0-100%)
    const soilSaturationPct = Math.min(100, Math.round((apiIndex / 65) * 100));

    // Historical incident boost (if area has recurring confirmed floods)
    const totalHistoricalIncidents = historicalHotspots.reduce((acc, h) => acc + h.incidentCount, 0);
    const historyScore = Math.min(20, totalHistoricalIncidents * 5);

    // Composite 6-hour Flood Probability (0-100%)
    const rainScore = Math.min(45, (next6hMm / 35) * 45);
    const saturationScore = Math.min(35, (soilSaturationPct / 100) * 35);
    const flowScore = Math.min(15, Math.max(0, (flowRatio - 1) * 25));
    const probabilityPct = Math.min(
      98,
      Math.round(rainScore + saturationScore + flowScore + historyScore)
    );

    const predictedLevel =
      probabilityPct >= 75
        ? 'emergencia'
        : probabilityPct >= 50
          ? 'alerta'
          : probabilityPct >= 25
            ? 'atencao'
            : 'normal';

    const summary = buildSummary({
      past5DaysTotalMm,
      soilSaturationPct,
      next6hMm,
      totalHistoricalIncidents
    });

    // Score each historical hotspot individually with current antecedent rain
    const predictedHotspots = historicalHotspots.map((h) => {
      const localProb = Math.min(
        99,
        Math.round(probabilityPct + Math.min(18, h.incidentCount * 6))
      );
      return {
        ...h,
        predictedProbabilityPct: localProb,
        predictedLevel:
          localProb >= 75 ? 'emergencia' : localProb >= 50 ? 'alerta' : localProb >= 25 ? 'atencao' : 'normal'
      };
    });

    return {
      status: 'ok',
      currentRain,
      riverDischarge,
      hourlyRain: hourlyRain.length ? hourlyRain : Array(12).fill(currentRain),
      prediction: {
        past5DaysRainMm: past5DaysTotalMm,
        past5DaysSeries: past5Days.map((v) => +v.toFixed(1)),
        soilSaturationPct,
        next6hRainMm: next6hMm,
        riverAnomalyRatio: +flowRatio.toFixed(2),
        probabilityPct,
        predictedLevel,
        summary,
        predictedHotspots
      },
      updatedAt: new Date().toISOString()
    };
  } catch {
    // Weather unavailable: still surface confirmed local history
    const fallbackHotspots = historicalHotspots.map((h) => {
      const localProb = Math.min(99, Math.round(Math.min(35, h.incidentCount * 10)));
      return {
        ...h,
        predictedProbabilityPct: localProb,
        predictedLevel:
          localProb >= 75 ? 'emergencia' : localProb >= 50 ? 'alerta' : localProb >= 25 ? 'atencao' : 'normal'
      };
    });
    return {
      status: 'error',
      currentRain: 0,
      riverDischarge: 0,
      hourlyRain: Array(12).fill(0),
      prediction: {
        past5DaysRainMm: 0,
        past5DaysSeries: [0, 0, 0, 0, 0],
        soilSaturationPct: 0,
        next6hRainMm: 0,
        riverAnomalyRatio: 1,
        probabilityPct: 0,
        predictedLevel: 'normal',
        summary: 'Previsão meteorológica indisponível temporariamente; exibindo histórico local.',
        predictedHotspots: fallbackHotspots
      },
      updatedAt: new Date().toISOString()
    };
  }
}

function buildSummary({ past5DaysTotalMm, soilSaturationPct, next6hMm, totalHistoricalIncidents }) {
  const parts = [
    `Acumulado de ${past5DaysTotalMm} mm nos últimos 5 dias (solo ~${soilSaturationPct}% saturado)`,
    `previsão de ${next6hMm} mm nas próximas 6h`
  ];
  if (totalHistoricalIncidents > 0) {
    parts.push(`${totalHistoricalIncidents} registro(s) históricos de alagamento na região`);
  }
  return parts.join(' + ') + '.';
}
