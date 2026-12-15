/**
 * Lógica pura (sem rede) para os avisos meteorológicos oficiais do INMET.
 * Usada pelo app (busca direta) e pelo servidor.
 *
 * Fonte: https://apiprevmet3.inmet.gov.br/avisos/ativos  ->  { hoje: [...], futuro: [...] }
 * Cada aviso traz `poligono` (GeoJSON), então filtramos pelos avisos que
 * realmente cobrem a coordenada do usuário.
 */

export const INMET_ACTIVE_ALERTS_URL = 'https://apiprevmet3.inmet.gov.br/avisos/ativos';

const HYDRO_EVENTS = ['chuva', 'tempestade', 'alagamento', 'inunda', 'enxurrada', 'acumulado', 'ciclone'];

/** "Grande Perigo" -> emergencia, "Perigo" -> alerta, "Perigo Potencial" -> atencao */
export function classifyInmetSeverity(severidade = '') {
  const s = String(severidade).toLowerCase();
  if (s.includes('grande perigo')) return 'emergencia';
  if (s.includes('potencial')) return 'atencao';
  if (s.includes('perigo')) return 'alerta';
  return 'atencao';
}

export function isHydroRelevantEvent(descricao = '') {
  const d = String(descricao).toLowerCase();
  return HYDRO_EVENTS.some((k) => d.includes(k));
}

/** Ray casting point-in-ring. Ring coordinates are [lon, lat]. */
function pointInRing(lon, lat, ring) {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [xi, yi] = ring[i];
    const [xj, yj] = ring[j];
    const crosses = yi > lat !== yj > lat && lon < ((xj - xi) * (lat - yi)) / (yj - yi) + xi;
    if (crosses) inside = !inside;
  }
  return inside;
}

function pointInPolygonCoords(lon, lat, polygon) {
  if (!Array.isArray(polygon) || !polygon.length) return false;
  if (!pointInRing(lon, lat, polygon[0])) return false;
  // Holes
  for (let h = 1; h < polygon.length; h++) {
    if (pointInRing(lon, lat, polygon[h])) return false;
  }
  return true;
}

export function geometryContainsPoint(geometry, lat, lon) {
  let geo = geometry;
  if (typeof geo === 'string') {
    try {
      geo = JSON.parse(geo);
    } catch {
      return false;
    }
  }
  if (!geo || !geo.type) return false;
  if (geo.type === 'Polygon') return pointInPolygonCoords(lon, lat, geo.coordinates);
  if (geo.type === 'MultiPolygon') {
    return (geo.coordinates || []).some((poly) => pointInPolygonCoords(lon, lat, poly));
  }
  return false;
}

function clean(value, max) {
  return String(value ?? '')
    .replace(/<[^>]*>/g, '')
    .replace(/[\u0000-\u001F\u007F]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, max);
}

function formatPeriod(inicio, fim) {
  const fmt = (v) => {
    const m = /^(\d{4})-(\d{2})-(\d{2}) (\d{2}:\d{2})/.exec(String(v || ''));
    return m ? `${m[3]}/${m[2]} ${m[4]}` : '';
  };
  const a = fmt(inicio);
  const b = fmt(fim);
  return a && b ? `De ${a} até ${b}` : '';
}

const SEVERITY_RANK = { emergencia: 3, alerta: 2, atencao: 1 };

/**
 * Converts the raw INMET payload into the app's alert format, keeping only
 * open, rain-related alerts whose polygon covers (lat, lon). Most severe first.
 */
export function selectAlertsForPoint(payload, lat, lon, { max = 8, nowMs = Date.now() } = {}) {
  const raw = [
    ...(Array.isArray(payload?.hoje) ? payload.hoje : []),
    ...(Array.isArray(payload?.futuro) ? payload.futuro : [])
  ];

  const seen = new Set();
  const alerts = [];
  for (const a of raw) {
    if (!a || a.encerrado) continue;
    const key = String(a.id ?? a.codigo ?? '');
    if (!key || seen.has(key)) continue;
    seen.add(key);
    if (!isHydroRelevantEvent(a.descricao)) continue;
    if (a.fim && Date.parse(String(a.fim).replace(' ', 'T') + ':00-03:00') < nowMs) continue;
    if (!geometryContainsPoint(a.poligono, lat, lon)) continue;

    const severity = classifyInmetSeverity(a.severidade);
    const riscos = Array.isArray(a.riscos) ? a.riscos.join(' ') : '';
    const period = formatPeriod(a.inicio, a.fim);
    alerts.push({
      id: `inmet-${clean(key, 40)}`,
      authority: 'INMET · aviso oficial',
      title: clean(`${a.descricao} · ${a.severidade}`, 120),
      description: clean([period, riscos].filter(Boolean).join('. '), 400),
      severity,
      startsAt: clean(a.inicio, 20),
      endsAt: clean(a.fim, 20),
      link: Number.isFinite(Number(a.id)) ? `https://avisos.inmet.gov.br/${Number(a.id)}` : null
    });
  }

  // Most severe first; same severity: the one starting sooner first
  alerts.sort(
    (x, y) =>
      (SEVERITY_RANK[y.severity] || 0) - (SEVERITY_RANK[x.severity] || 0) ||
      x.startsAt.localeCompare(y.startsAt)
  );
  return alerts.slice(0, max);
}
