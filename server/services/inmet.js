import { config } from '../config.js';
import { sanitizeText } from '../security.js';

// Fixed allowlisted official INMET Alert-AS RSS feed (anti-SSRF: never user-controlled)
const INMET_RSS_URL = 'https://apiprevmet3.inmet.gov.br/avisos/rss';
const CACHE_TTL_MS = 10 * 60 * 1000;

let cached = { fetchedAt: 0, status: 'unavailable', alerts: [] };

function extractTag(block, tag) {
  const match = block.match(new RegExp(`<${tag}[^>]*>([\\s\\S]*?)<\\/${tag}>`, 'i'));
  if (!match) return '';
  return sanitizeText(
    match[1].replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1'),
    320
  );
}

function classifySeverity(title, desc) {
  const text = `${title} ${desc}`.toLowerCase();
  if (text.includes('grande perigo') || text.includes('vermelho')) return 'emergencia';
  if (text.includes('perigo') || text.includes('laranja')) return 'alerta';
  return 'atencao';
}

function isHydroRelevant(title, desc) {
  const text = `${title} ${desc}`.toLowerCase();
  return (
    text.includes('chuva') ||
    text.includes('alagamento') ||
    text.includes('tempestade') ||
    text.includes('inunda') ||
    text.includes('enxurrada') ||
    text.includes('acumulado')
  );
}

/**
 * Fetches official INMET meteorological warnings safely with timeout and 10-minute cache.
 * Returns empty array + honest status if the government WAF blocks non-BR datacenters.
 */
export async function fetchOfficialInmetAlerts(stateHint = '') {
  if (!config.enableInmetSync) {
    return { status: 'disabled', alerts: [] };
  }

  const now = Date.now();
  if (now - cached.fetchedAt < CACHE_TTL_MS) {
    return {
      status: cached.status,
      alerts: filterByState(cached.alerts, stateHint)
    };
  }

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 5000);

  try {
    const res = await fetch(INMET_RSS_URL, {
      signal: controller.signal,
      headers: { Accept: 'application/rss+xml, application/xml, text/xml' }
    });
    clearTimeout(timeout);
    if (!res.ok) throw new Error(`INMET HTTP ${res.status}`);

    const xml = await res.text();
    const items = xml.match(/<item>[\s\S]*?<\/item>/gi) || [];
    const parsed = items
      .slice(0, 40)
      .map((block, idx) => {
        const title = extractTag(block, 'title');
        const description = extractTag(block, 'description');
        const pubDate = extractTag(block, 'pubDate');
        if (!title || !isHydroRelevant(title, description)) return null;
        return {
          id: `inmet-${idx}-${pubDate.slice(0, 16)}`,
          authority: 'INMET · Defesa Civil Nacional',
          title,
          description,
          severity: classifySeverity(title, description),
          publishedAt: pubDate || new Date().toISOString()
        };
      })
      .filter(Boolean);

    cached = { fetchedAt: now, status: 'live', alerts: parsed };
  } catch {
    clearTimeout(timeout);
    cached = { fetchedAt: now, status: 'unavailable', alerts: [] };
  }

  return {
    status: cached.status,
    alerts: filterByState(cached.alerts, stateHint)
  };
}

function filterByState(alerts, stateHint) {
  if (!stateHint || !alerts.length) return alerts.slice(0, 8);
  const needle = stateHint.toLowerCase();
  const matched = alerts.filter(
    (a) =>
      a.title.toLowerCase().includes(needle) ||
      a.description.toLowerCase().includes(needle)
  );
  return (matched.length ? matched : alerts).slice(0, 8);
}
