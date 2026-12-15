import test from 'node:test';
import assert from 'node:assert/strict';

// Isolated in-memory SQLite, no INMET calls, trusted proxy enabled to test X-Forwarded-For handling
process.env.DB_PATH = ':memory:';
process.env.ENABLE_INMET_SYNC = 'false';
process.env.TRUST_PROXY = 'true';

// Offline mock for Open-Meteo so the suite never depends on the internet
const realFetch = globalThis.fetch;
globalThis.fetch = async (input, init) => {
  const url = String(input);
  if (url.startsWith('https://api.open-meteo.com/')) {
    const now = new Date();
    const time = [];
    for (let h = 0; h < 7 * 24; h++) {
      const d = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() - 5, h));
      time.push(d.toISOString().slice(0, 13) + ':00');
    }
    return Response.json({
      utc_offset_seconds: 0,
      current: { precipitation: 2.4, rain: 2.4 },
      hourly: { time, precipitation: time.map(() => 1), precipitation_probability: time.map(() => 50) },
      daily: { precipitation_sum: [10, 12, 8, 20, 30, 5, 0] }
    });
  }
  if (url.startsWith('https://flood-api.open-meteo.com/')) {
    return Response.json({ daily: { river_discharge: [10, 10, 10, 10, 10, 14, 12] } });
  }
  return realFetch(input, init);
};

const { createAppServer } = await import('./index.js');
const { currentHourIndex } = await import('./services/prediction.js');

const server = createAppServer();
await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
const { port } = server.address();
const baseUrl = `http://127.0.0.1:${port}`;

test.after(() => {
  server.close();
});

function post(path, body, ip) {
  return fetch(`${baseUrl}${path}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'X-Forwarded-For': ip },
    body: JSON.stringify(body)
  });
}

test('GET /api/health returns security headers and 200', async () => {
  const res = await fetch(`${baseUrl}/api/health`);
  assert.equal(res.status, 200);
  assert.equal(res.headers.get('x-content-type-options'), 'nosniff');
  assert.equal(res.headers.get('x-frame-options'), 'DENY');
  assert.ok(res.headers.get('content-security-policy')?.includes("frame-ancestors 'none'"));
  const body = await res.json();
  assert.equal(body.status, 'ok');
});

test('Blocks unauthorized CORS origin with 403', async () => {
  const res = await fetch(`${baseUrl}/api/health`, {
    headers: { Origin: 'https://evil-attacker.example' }
  });
  assert.equal(res.status, 403);
});

let reportId;

test('POST /api/reports sanitizes XSS and hides reporter_hash (LGPD)', async () => {
  const res = await post(
    '/api/reports',
    {
      title: '<script>alert(1)</script>Av. do Estado',
      neighborhood: '<b>Mooca</b>',
      notes: '<img src=x onerror=alert(1)>Pista da direita alagada',
      lat: -23.5468,
      lon: -46.6289,
      depthCm: 45
    },
    '10.0.0.1'
  );
  assert.equal(res.status, 201);
  const { report } = await res.json();
  assert.equal(report.name, 'alert(1)Av. do Estado');
  assert.equal(report.bairro, 'Mooca');
  assert.equal(report.notes, 'Pista da direita alagada');
  assert.equal(report.reporter_hash, undefined);
  assert.equal(report.level, 'alerta');
  reportId = report.id;
});

test('Author cannot confirm their own report again', async () => {
  const res = await post(`/api/reports/${reportId}/vote`, { vote: 'still_flooded' }, '10.0.0.1');
  assert.equal(res.status, 409);
});

test('Forged leftmost X-Forwarded-For entry does not change the client identity', async () => {
  // The proxy appends the real IP (10.0.0.1, the author) at the end; the forged first hop is ignored
  const res = await post(`/api/reports/${reportId}/vote`, { vote: 'still_flooded' }, '6.6.6.6, 10.0.0.1');
  assert.equal(res.status, 409);
});

test('Unconfirmed report does not enter the historical grid', async () => {
  const res = await fetch(`${baseUrl}/api/monitor?lat=-23.5505&lon=-46.6333&radiusKm=20`);
  const data = await res.json();
  assert.equal(data.prediction.predictedHotspots.length, 0);
  assert.equal(data.communityReports.length, 1);
});

test('Report enters the historical grid after 3 distinct confirmations', async () => {
  const v1 = await post(`/api/reports/${reportId}/vote`, { vote: 'still_flooded' }, '10.0.0.2');
  assert.equal(v1.status, 200);
  assert.equal((await v1.json()).report.confirmCount, 2);

  const dup = await post(`/api/reports/${reportId}/vote`, { vote: 'cleared' }, '10.0.0.2');
  assert.equal(dup.status, 409);

  const v2 = await post(`/api/reports/${reportId}/vote`, { vote: 'still_flooded' }, '10.0.0.3');
  assert.equal(v2.status, 200);
  assert.equal((await v2.json()).report.confirmCount, 3);

  const res = await fetch(`${baseUrl}/api/monitor?lat=-23.5505&lon=-46.6333&radiusKm=20`);
  const data = await res.json();
  assert.equal(data.status, 'ok');
  assert.equal(typeof data.prediction.past5DaysRainMm, 'number');
  assert.equal(data.prediction.past5DaysRainMm, 80);
  assert.equal(data.prediction.predictedHotspots.length, 1);
  assert.equal(data.prediction.predictedHotspots[0].incidentCount, 1);
  assert.equal(data.prediction.predictedHotspots[0].lastRain5dMm, 80);
});

test('Invalid radiusKm falls back to default instead of NaN', async () => {
  const res = await fetch(`${baseUrl}/api/reports?lat=-23.5505&lon=-46.6333&radiusKm=abc`);
  assert.equal(res.status, 200);
  const data = await res.json();
  assert.equal(data.reports.length, 1);
});

test('currentHourIndex uses the location timezone, not the server clock', () => {
  const time = [];
  for (let h = 0; h < 48; h++) {
    time.push(new Date(Date.UTC(2026, 0, 1, h)).toISOString().slice(0, 13) + ':00');
  }
  // 15:00 UTC is 12:00 in Brasília (UTC-3)
  const now = Date.UTC(2026, 0, 1, 15, 30);
  assert.equal(currentHourIndex({ utc_offset_seconds: -3 * 3600, hourly: { time } }, now), 12);
});
