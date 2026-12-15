import test from 'node:test';
import assert from 'node:assert/strict';

// Use isolated in-memory SQLite and disable external INMET wait during unit test
process.env.DB_PATH = ':memory:';
process.env.ENABLE_INMET_SYNC = 'false';

const { createAppServer } = await import('./index.js');

const server = createAppServer();
await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
const { port } = server.address();
const baseUrl = `http://127.0.0.1:${port}`;

test.after(() => {
  server.close();
});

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

test('POST /api/reports sanitizes XSS, hides reporter_hash (LGPD), and persists history', async () => {
  const res = await fetch(`${baseUrl}/api/reports`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      title: '<script>alert(1)</script>Av. do Estado',
      neighborhood: '<b>Mooca</b>',
      notes: '<img src=x onerror=alert(1)>Pista da direita alagada',
      lat: -23.5468,
      lon: -46.6289,
      depthCm: 45,
      rain5dMm: 32.5
    })
  });
  assert.equal(res.status, 201);
  const { report } = await res.json();
  assert.equal(report.name, 'alert(1)Av. do Estado');
  assert.equal(report.bairro, 'Mooca');
  assert.equal(report.notes, 'Pista da direita alagada');
  assert.equal(report.reporter_hash, undefined);
  assert.equal(report.level, 'alerta');

  // Vote once succeeds; duplicate vote from same IP returns 409
  const v1 = await fetch(`${baseUrl}/api/reports/${report.id}/vote`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ vote: 'still_flooded' })
  });
  assert.equal(v1.status, 200);
  const v1Body = await v1.json();
  assert.equal(v1Body.report.confirmCount, 2);

  const v2 = await fetch(`${baseUrl}/api/reports/${report.id}/vote`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ vote: 'cleared' })
  });
  assert.equal(v2.status, 409);
});

test('GET /api/monitor returns 5-day antecedent rainfall prediction and community reports', async () => {
  const res = await fetch(`${baseUrl}/api/monitor?lat=-23.5505&lon=-46.6333&radiusKm=20`);
  assert.equal(res.status, 200);
  const data = await res.json();
  assert.ok(data.prediction);
  assert.equal(typeof data.prediction.past5DaysRainMm, 'number');
  assert.equal(typeof data.prediction.soilSaturationPct, 'number');
  assert.equal(typeof data.prediction.probabilityPct, 'number');
  assert.ok(Array.isArray(data.communityReports));
  assert.ok(data.communityReports.length >= 1);
  assert.ok(data.prediction.predictedHotspots.length >= 1);
});
