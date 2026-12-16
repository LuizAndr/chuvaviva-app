import crypto from 'node:crypto';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { config } from './config.js';
import {
  getDb,
  insertReport,
  listActiveReportsNear,
  listHistoricalHotspotsNear,
  recordHistoricalIncident,
  voteOnReport
} from './db.js';
import {
  applyCors,
  checkRateLimit,
  getClientIp,
  hashClientIp,
  parseCoordinate,
  readJsonBody,
  sanitizeText,
  setSecurityHeaders
} from './security.js';
import { fetchOfficialInmetAlerts } from './services/inmet.js';
import { fetchHydroPrediction } from './services/prediction.js';

function sendJson(res, statusCode, payload) {
  const body = JSON.stringify(payload);
  res.writeHead(statusCode, {
    'Content-Type': 'application/json; charset=utf-8',
    'Content-Length': Buffer.byteLength(body)
  });
  res.end(body);
}

function parseRadiusKm(raw, fallback) {
  const value = Number(raw);
  if (!Number.isFinite(value) || value <= 0) return fallback;
  return Math.min(50, Math.max(1, value));
}

export function createAppServer() {
  getDb();

  return http.createServer(async (req, res) => {
    setSecurityHeaders(res);
    const corsAllowed = applyCors(req, res);

    if (req.method === 'OPTIONS') {
      res.writeHead(corsAllowed ? 204 : 403);
      res.end();
      return;
    }

    if (req.headers.origin && !corsAllowed) {
      sendJson(res, 403, { error: 'Origem não autorizada.' });
      return;
    }

    const clientIp = getClientIp(req);
    const ipHash = hashClientIp(clientIp);
    const globalLimit = checkRateLimit(`global:${ipHash}`, 90, 60 * 1000);
    if (!globalLimit.allowed) {
      res.setHeader('Retry-After', String(globalLimit.retryAfterSec));
      sendJson(res, 429, { error: 'Muitas requisições. Aguarde alguns instantes.' });
      return;
    }

    const url = new URL(req.url || '/', `http://${req.headers.host || 'localhost'}`);
    const pathname = url.pathname;

    try {
      // GET /api/health
      if (req.method === 'GET' && pathname === '/api/health') {
        sendJson(res, 200, { status: 'ok', service: 'olho-na-cheia-api', version: '1.0.0' });
        return;
      }

      // GET /api/monitor?lat=...&lon=...&radiusKm=...&state=...
      if (req.method === 'GET' && pathname === '/api/monitor') {
        const lat = parseCoordinate(url.searchParams.get('lat'), -90, 90);
        const lon = parseCoordinate(url.searchParams.get('lon'), -180, 180);
        if (lat === null || lon === null) {
          sendJson(res, 400, { error: 'Parâmetros lat e lon válidos são obrigatórios.' });
          return;
        }
        const radiusKm = parseRadiusKm(url.searchParams.get('radiusKm'), 20);

        const historicalHotspots = listHistoricalHotspotsNear(lat, lon, radiusKm);
        const reports = listActiveReportsNear(lat, lon, radiusKm);
        const [hydro, inmet] = await Promise.all([
          fetchHydroPrediction(lat, lon, historicalHotspots),
          fetchOfficialInmetAlerts(lat, lon)
        ]);

        sendJson(res, 200, {
          ...hydro,
          officialAlerts: inmet.alerts,
          officialAlertsStatus: inmet.status,
          communityReports: reports
        });
        return;
      }

      // GET /api/reports?lat=...&lon=...
      if (req.method === 'GET' && pathname === '/api/reports') {
        const lat = parseCoordinate(url.searchParams.get('lat'), -90, 90);
        const lon = parseCoordinate(url.searchParams.get('lon'), -180, 180);
        if (lat === null || lon === null) {
          sendJson(res, 400, { error: 'Parâmetros lat e lon válidos são obrigatórios.' });
          return;
        }
        const radiusKm = parseRadiusKm(url.searchParams.get('radiusKm'), 25);
        sendJson(res, 200, { reports: listActiveReportsNear(lat, lon, radiusKm) });
        return;
      }

      // POST /api/reports (rate-limited community publication)
      if (req.method === 'POST' && pathname === '/api/reports') {
        const writeLimit = checkRateLimit(`report:${ipHash}`, 8, 15 * 60 * 1000);
        if (!writeLimit.allowed) {
          res.setHeader('Retry-After', String(writeLimit.retryAfterSec));
          sendJson(res, 429, { error: 'Limite de relatos temporário atingido. Tente novamente em alguns minutos.' });
          return;
        }

        const body = await readJsonBody(req);
        const title = sanitizeText(body.title, 100);
        const neighborhood = sanitizeText(body.neighborhood, 80);
        const notes = sanitizeText(body.notes || '', 240);
        const lat = parseCoordinate(body.lat, -90, 90);
        const lon = parseCoordinate(body.lon, -180, 180);
        const depthCm = Math.round(Number(body.depthCm));

        if (title.length < 3 || neighborhood.length < 2) {
          sendJson(res, 400, { error: 'Informe via/referência (mín. 3 caracteres) e bairro (mín. 2 caracteres).' });
          return;
        }
        if (lat === null || lon === null) {
          sendJson(res, 400, { error: 'Coordenadas geográficas inválidas.' });
          return;
        }
        if (!Number.isFinite(depthCm) || depthCm < 5 || depthCm > 300) {
          sendJson(res, 400, { error: 'Altura estimada da água inválida.' });
          return;
        }

        const level = depthCm >= 60 ? 'emergencia' : depthCm >= 30 ? 'alerta' : 'atencao';
        const report = insertReport({
          id: `rep-${crypto.randomUUID()}`,
          title,
          neighborhood,
          notes,
          lat,
          lon,
          depthCm,
          level,
          reporterHash: ipHash
        });

        sendJson(res, 201, { report });
        return;
      }

      // POST /api/reports/:id/vote (community validation: still_flooded | cleared)
      const voteMatch = pathname.match(/^\/api\/reports\/([a-zA-Z0-9-]+)\/vote$/);
      if (req.method === 'POST' && voteMatch) {
        const voteLimit = checkRateLimit(`vote:${ipHash}`, 25, 10 * 60 * 1000);
        if (!voteLimit.allowed) {
          res.setHeader('Retry-After', String(voteLimit.retryAfterSec));
          sendJson(res, 429, { error: 'Muitas validações em sequência. Aguarde um momento.' });
          return;
        }

        const body = await readJsonBody(req);
        const vote = body.vote;
        if (vote !== 'still_flooded' && vote !== 'cleared') {
          sendJson(res, 400, { error: 'Voto deve ser "still_flooded" ou "cleared".' });
          return;
        }

        const result = voteOnReport(voteMatch[1], ipHash, vote);
        if (result.error === 'not_found') {
          sendJson(res, 404, { error: 'Relato não encontrado.' });
          return;
        }
        if (result.error === 'already_voted') {
          sendJson(res, 409, { error: 'Você já validou este relato.' });
          return;
        }
        if (result.error === 'already_resolved') {
          sendJson(res, 409, { error: 'Este relato já foi marcado como resolvido.' });
          return;
        }

        if (result.promote) {
          // Community-confirmed: add to the historical grid with server-computed 5-day rain
          const hydro = await fetchHydroPrediction(result.promote.lat, result.promote.lon);
          recordHistoricalIncident({
            ...result.promote,
            rain5dMm: hydro.status === 'ok' ? hydro.prediction.past5DaysRainMm : 0
          });
        }

        sendJson(res, 200, { report: result.report });
        return;
      }

      sendJson(res, 404, { error: 'Rota não encontrada.' });
    } catch (err) {
      const code = err?.statusCode || 500;
      sendJson(res, code, {
        error: code === 500 ? 'Erro interno ao processar a solicitação.' : err.message
      });
    }
  });
}

const isDirectRun =
  process.argv[1] && path.resolve(fileURLToPath(import.meta.url)) === path.resolve(process.argv[1]);

if (isDirectRun) {
  const server = createAppServer();
  server.listen(config.port, config.host, () => {
    console.log(`Olho na Cheia API rodando em http://${config.host}:${config.port}`);
  });
}
