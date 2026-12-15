import test from 'node:test';
import assert from 'node:assert/strict';
import {
  classifyInmetSeverity,
  geometryContainsPoint,
  selectAlertsForPoint
} from '../shared/inmet-core.js';

// Square around the city of São Paulo
const SP_SQUARE = JSON.stringify({
  type: 'Polygon',
  coordinates: [[[-47.0, -24.0], [-46.0, -24.0], [-46.0, -23.0], [-47.0, -23.0], [-47.0, -24.0]]]
});
// Square around Porto Alegre
const POA_SQUARE = JSON.stringify({
  type: 'Polygon',
  coordinates: [[[-51.6, -30.4], [-50.8, -30.4], [-50.8, -29.6], [-51.6, -29.6], [-51.6, -30.4]]]
});

const base = { encerrado: false, inicio: '2026-12-15 00:00', fim: '2099-12-31 23:59', riscos: ['Chuva forte.'] };
const payload = {
  hoje: [
    { ...base, id: 1, descricao: 'Chuvas Intensas', severidade: 'Perigo Potencial', poligono: SP_SQUARE },
    { ...base, id: 2, descricao: 'Tempestade', severidade: 'Grande Perigo', poligono: SP_SQUARE },
    { ...base, id: 3, descricao: 'Baixa Umidade', severidade: 'Perigo', poligono: SP_SQUARE },
    { ...base, id: 4, descricao: 'Tempestade', severidade: 'Perigo', poligono: POA_SQUARE },
    { ...base, id: 5, descricao: 'Tempestade', severidade: 'Perigo', poligono: SP_SQUARE, encerrado: true },
    { ...base, id: 6, descricao: 'Tempestade', severidade: 'Perigo', poligono: SP_SQUARE, fim: '2020-01-01 00:00' }
  ],
  futuro: [{ ...base, id: 1, descricao: 'Chuvas Intensas', severidade: 'Perigo Potencial', poligono: SP_SQUARE }]
};

test('INMET severity: "Perigo Potencial" is not treated as "Perigo"', () => {
  assert.equal(classifyInmetSeverity('Perigo Potencial'), 'atencao');
  assert.equal(classifyInmetSeverity('Perigo'), 'alerta');
  assert.equal(classifyInmetSeverity('Grande Perigo'), 'emergencia');
});

test('Point-in-polygon', () => {
  assert.equal(geometryContainsPoint(SP_SQUARE, -23.55, -46.63), true);
  assert.equal(geometryContainsPoint(SP_SQUARE, -30.03, -51.22), false);
  assert.equal(geometryContainsPoint('not json', -23.55, -46.63), false);
});

test('Selects only open, rain-related alerts covering the point, most severe first, no duplicates', () => {
  const alerts = selectAlertsForPoint(payload, -23.55, -46.63);
  assert.deepEqual(alerts.map((a) => a.id), ['inmet-2', 'inmet-1']);
  assert.equal(alerts[0].severity, 'emergencia');
  assert.equal(alerts[1].severity, 'atencao');
  assert.match(alerts[1].description, /^De 15\/12 00:00 até 31\/12 23:59/);

  const poa = selectAlertsForPoint(payload, -30.03, -51.22);
  assert.deepEqual(poa.map((a) => a.id), ['inmet-4']);
});
