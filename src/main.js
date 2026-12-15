import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import './styles.css';

import { CITIES } from './data/cities.js';
import {
  fetchMonitorBundle,
  fetchRainViewerRadarTileUrl,
  classifyFloodRisk,
  publishReportToBackend,
  voteCommunityReport
} from './services/telemetry.js';
import {
  reverseGeocode,
  resolveLocationContext,
  loadSavedLocation,
  saveUserLocation
} from './services/location.js';
import {
  loadReports,
  saveReports,
  loadWatchedIds,
  saveWatchedIds,
  loadReportDraft,
  saveReportDraft,
  clearReportDraft
} from './services/storage.js';
import {
  initNativeChrome,
  getCurrentPositionSafe,
  requestAlertPermissions,
  sendFloodNotification
} from './services/native.js';

function createInitialLocation() {
  const saved = loadSavedLocation();
  if (saved && typeof saved.lat === 'number' && typeof saved.lon === 'number') {
    const ctx = resolveLocationContext(saved.lat, saved.lon, saved.label);
    return { ...ctx, isUserGps: Boolean(saved.isUserGps) };
  }
  const sp = CITIES.sp;
  return {
    key: 'sp',
    name: sp.name,
    basin: sp.basin,
    lat: sp.lat,
    lon: sp.lon,
    zoom: sp.zoom,
    zones: sp.zones,
    isUserGps: false
  };
}

const state = {
  location: createInitialLocation(),
  filter: 'all',
  selectedId: null,
  loading: true,
  error: null,
  offline: typeof navigator !== 'undefined' ? !navigator.onLine : false,
  backendConnected: false,
  radarVisible: true,
  basemapMode: 'streets',
  pickingLocation: false,
  pendingReportCoords: null,
  busyAction: false,
  currentRain: 0,
  riverDischarge: 0,
  hourlyRain: [],
  prediction: {
    past5DaysRainMm: 0,
    soilSaturationPct: 0,
    next6hRainMm: 0,
    probabilityPct: 0,
    predictedLevel: 'normal',
    summary: 'Carregando análise histórica...',
    predictedHotspots: []
  },
  officialAlerts: [],
  officialAlertsStatus: 'unavailable',
  communityReports: [],
  zones: [],
  localReports: loadReports(),
  watched: loadWatchedIds()
};

let map = null;
let streetLayer = null;
let satelliteLayer = null;
let radarLayer = null;
let zoneLayerGroup = null;
let gpsMarker = null;

// =========================================================
// SAFE DOM UTILITIES (OWASP Anti-XSS: zero innerHTML on user data)
// =========================================================
function el(tag, props = {}, children = []) {
  const node = document.createElement(tag);
  if (props.className) node.className = props.className;
  if (props.text !== undefined) node.textContent = String(props.text);
  if (props.type) node.type = props.type;
  if (props.title) node.title = props.title;
  if (props.style) Object.assign(node.style, props.style);
  if (props.attrs) {
    Object.entries(props.attrs).forEach(([k, v]) => node.setAttribute(k, String(v)));
  }
  if (props.onClick) node.addEventListener('click', props.onClick);
  children.forEach((child) => {
    if (child) node.appendChild(child);
  });
  return node;
}

function clearNode(node) {
  while (node.firstChild) node.removeChild(node.firstChild);
}

function showToast(msg) {
  const toast = document.getElementById('toast');
  toast.textContent = msg;
  toast.classList.remove('hidden');
  clearTimeout(toast._timer);
  toast._timer = setTimeout(() => toast.classList.add('hidden'), 2800);
}

function levelInfo(level) {
  if (level === 'emergencia') return { label: 'Emergência', hex: '#b91c1c', css: 'var(--danger)' };
  if (level === 'alerta') return { label: 'Alerta', hex: '#b45309', css: 'var(--warn)' };
  if (level === 'atencao') return { label: 'Atenção', hex: '#a16207', css: 'var(--warn)' };
  return { label: 'Normal', hex: '#15803d', css: 'var(--ok)' };
}

function updateOfflineUI() {
  document.getElementById('offline-banner').classList.toggle('hidden', !state.offline);
}

function updateLocationHeaderUI() {
  const btn = document.getElementById('header-location-btn');
  const label = document.getElementById('header-location-label');
  const prompt = document.getElementById('location-prompt');

  if (state.location.isUserGps) {
    btn.classList.add('is-located');
    label.textContent = state.location.name;
    prompt.classList.add('hidden');
  } else {
    btn.classList.remove('is-located');
    label.textContent = 'Ativar GPS';
    prompt.classList.remove('hidden');
  }
}

function setLoadingUI(isLoading) {
  state.loading = isLoading;
  document.getElementById('kpi-skeleton').classList.toggle('hidden', !isLoading);
  document.getElementById('kpi-grid').classList.toggle('hidden', isLoading);
  document.getElementById('zone-skeleton').classList.toggle('hidden', !isLoading);
  document.getElementById('zone-list').classList.toggle('hidden', isLoading);
  document.getElementById('hourly-skeleton').classList.toggle('hidden', !isLoading);
  document.getElementById('hourly-chart').classList.toggle('hidden', isLoading);
}

function setErrorUI(message) {
  state.error = message;
  const card = document.getElementById('error-state');
  card.classList.toggle('hidden', !message);
  if (message) {
    document.getElementById('error-message').textContent = message;
  }
}

// =========================================================
// JUST-IN-TIME CONTEXTUAL PERMISSION RATIONALE
// =========================================================
function askPermissionInContext({ title, description }) {
  return new Promise((resolve) => {
    const backdrop = document.getElementById('perm-backdrop');
    const modal = document.getElementById('permission-modal');
    const cancelBtn = document.getElementById('perm-cancel');
    const confirmBtn = document.getElementById('perm-confirm');

    document.getElementById('perm-title').textContent = title;
    document.getElementById('perm-desc').textContent = description;

    const cleanup = (accepted) => {
      backdrop.classList.add('hidden');
      modal.classList.add('hidden');
      cancelBtn.removeEventListener('click', onCancel);
      confirmBtn.removeEventListener('click', onConfirm);
      backdrop.removeEventListener('click', onCancel);
      resolve(accepted);
    };
    const onCancel = () => cleanup(false);
    const onConfirm = () => cleanup(true);

    cancelBtn.addEventListener('click', onCancel);
    confirmBtn.addEventListener('click', onConfirm);
    backdrop.addEventListener('click', onCancel);

    backdrop.classList.remove('hidden');
    modal.classList.remove('hidden');
  });
}

function openLocationSheet() {
  document.getElementById('loc-backdrop').classList.remove('hidden');
  document.getElementById('location-sheet').classList.remove('hidden');
}

function closeLocationSheet() {
  document.getElementById('loc-backdrop').classList.add('hidden');
  document.getElementById('location-sheet').classList.add('hidden');
}

// =========================================================
// LEAFLET REAL MAP
// =========================================================
function initLeafletMap() {
  map = L.map('leaflet-map', {
    center: [state.location.lat, state.location.lon],
    zoom: state.location.zoom || 12,
    zoomControl: false,
    attributionControl: true
  });

  streetLayer = L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
    maxZoom: 19,
    attribution: '&copy; OpenStreetMap'
  }).addTo(map);

  satelliteLayer = L.tileLayer(
    'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}',
    { maxZoom: 18, attribution: '&copy; Esri World Imagery' }
  );

  zoneLayerGroup = L.layerGroup().addTo(map);

  if (state.location.isUserGps) {
    placeGpsMarker(state.location.lat, state.location.lon);
  }

  map.on('click', (e) => {
    if (!state.pickingLocation) return;
    state.pendingReportCoords = {
      lat: +e.latlng.lat.toFixed(5),
      lon: +e.latlng.lng.toFixed(5)
    };
    setPickMode(false);
    persistDraft();
    updateReportCoordsPreview();
    switchTab('report');
    showToast('Local marcado no mapa!');
  });

  loadLiveRadarLayer();
}

function placeGpsMarker(lat, lon) {
  if (!map) return;
  if (gpsMarker) map.removeLayer(gpsMarker);
  gpsMarker = L.marker([lat, lon], {
    icon: L.divIcon({ className: 'gps-pin', iconSize: [18, 18], iconAnchor: [9, 9] })
  }).addTo(map);
}

async function loadLiveRadarLayer() {
  const tileUrl = await fetchRainViewerRadarTileUrl();
  if (!tileUrl || !map) return;
  if (radarLayer) map.removeLayer(radarLayer);
  radarLayer = L.tileLayer(tileUrl, {
    opacity: 0.5,
    maxNativeZoom: 7,
    maxZoom: 19,
    attribution: 'Radar: RainViewer'
  });
  if (state.radarVisible) radarLayer.addTo(map);
}

function setPickMode(active) {
  state.pickingLocation = active;
  document.getElementById('pick-banner').classList.toggle('hidden', !active);
}

// =========================================================
// TELEMETRY, PREDICTION & OFFICIAL ALERTS SYNC
// =========================================================
async function syncTelemetry(showSkeleton = false) {
  const { lat, lon, name } = state.location;

  if (showSkeleton) setLoadingUI(true);
  setErrorUI(null);
  document.getElementById('sync-status').textContent = 'Atualizando...';

  const data = await fetchMonitorBundle(lat, lon, name);
  state.backendConnected = Boolean(data.backendConnected);
  state.currentRain = data.currentRain;
  state.riverDischarge = data.riverDischarge;
  state.hourlyRain = data.hourlyRain;
  state.prediction = data.prediction || state.prediction;
  state.officialAlerts = data.officialAlerts || [];
  state.officialAlertsStatus = data.officialAlertsStatus || 'unavailable';
  state.communityReports = data.communityReports || [];

  const hhmm = data.updatedAt.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });
  const liveDot = document.getElementById('live-dot');

  if (data.status === 'ok') {
    state.offline = false;
    liveDot.style.background = 'var(--ok)';
    document.getElementById('sync-status').textContent = `Ao vivo · ${hhmm}`;
  } else if (data.status === 'offline') {
    state.offline = true;
    liveDot.style.background = 'var(--warn)';
    document.getElementById('sync-status').textContent = `Offline · ${hhmm}`;
  } else {
    liveDot.style.background = 'var(--danger)';
    document.getElementById('sync-status').textContent = `Sem atualização · ${hhmm}`;
    setErrorUI(
      data.hasCache
        ? 'Exibindo os últimos dados salvos enquanto o serviço meteorológico responde.'
        : 'Não foi possível carregar os sensores meteorológicos agora.'
    );
  }

  updateOfflineUI();
  hydrateZones();
  setLoadingUI(false);
  renderAll();
  notifyWatchedCriticalZones();
}

function hydrateZones() {
  const satPct = state.prediction?.soilSaturationPct || 0;
  // Reference points: water depth is a rain-based ESTIMATE, not a measurement
  const baseZones = state.location.zones.map((z) => ({
    ...z,
    source: 'estimate',
    isEstimate: true,
    ...classifyFloodRisk(state.currentRain, state.riverDischarge, z.bias, satPct)
  }));

  const sharedReports = state.communityReports.map((r) => ({
    ...r,
    radiusM: r.depthCm >= 60 ? 450 : 320,
    rainMm: state.currentRain,
    flow: state.riverDischarge,
    road: r.depthCm >= 60 ? 'Intransitável · relato comunitário' : 'Alagamento reportado pela comunidade',
    route: r.notes || 'Evite a região até confirmação de escoamento.'
  }));

  const sharedIds = new Set(sharedReports.map((r) => r.id));
  const localOnly = state.localReports
    .filter((r) => !sharedIds.has(r.id) && (r.locationKey === state.location.key || r.cityKey === state.location.key))
    .map((r) => ({ ...r, source: 'local', flow: state.riverDischarge }));

  state.zones = [...sharedReports, ...localOnly, ...baseZones];
}

// Last level notified per watched zone, so a zone that stays in alert does not
// trigger a new notification on every 3-minute sync.
const LEVEL_RANK = { normal: 0, atencao: 1, alerta: 2, emergencia: 3 };
const lastNotifiedLevel = new Map();

function notifyWatchedCriticalZones() {
  state.zones.forEach((z) => {
    if (!state.watched.has(z.id)) return;
    const rank = LEVEL_RANK[z.level] ?? 0;
    const previous = lastNotifiedLevel.get(z.id) ?? 0;
    if (rank >= LEVEL_RANK.alerta && rank > previous) {
      sendFloodNotification(
        `ChuvaViva · ${levelInfo(z.level).label} em ${z.name}`,
        `${z.isEstimate ? 'Estimativa: lâmina' : 'Lâmina relatada'} de ${z.depthCm} cm. ${z.road}`
      );
    }
    lastNotifiedLevel.set(z.id, rank);
  });
}

function getVisibleZones() {
  if (state.filter === 'all') return state.zones;
  return state.zones.filter((z) => z.level === state.filter);
}

// =========================================================
// SAFE DOM RENDERING (ZERO innerHTML ON USER DATA)
// =========================================================
function renderMapMarkers() {
  if (!zoneLayerGroup) return;
  zoneLayerGroup.clearLayers();

  getVisibleZones().forEach((z) => {
    const info = levelInfo(z.level);
    const isSel = z.id === state.selectedId;
    const safeDepth = Math.max(0, Math.min(500, Math.round(Number(z.depthCm) || 0)));

    const circle = L.circle([z.lat, z.lon], {
      radius: z.radiusM || 360,
      color: info.hex,
      weight: isSel ? 2.8 : 1.5,
      fillColor: info.hex,
      fillOpacity: z.level === 'emergencia' ? 0.34 : z.level === 'alerta' ? 0.25 : 0.16
    });
    circle.on('click', () => openZoneSheet(z.id, true));
    circle.addTo(zoneLayerGroup);

    const pinNode = el('div', {
      className: 'flood-pin',
      text: z.isEstimate ? `~${safeDepth} cm` : `${safeDepth} cm`,
      style: { backgroundColor: info.hex }
    });
    const marker = L.marker([z.lat, z.lon], {
      icon: L.divIcon({ className: '', html: pinNode, iconSize: [60, 26], iconAnchor: [30, 13] })
    });
    marker.on('click', () => openZoneSheet(z.id, true));
    marker.addTo(zoneLayerGroup);
  });
}

function openZoneSheet(id, fly = false) {
  state.selectedId = id;
  const z = state.zones.find((item) => item.id === id);
  if (!z) return;
  if (fly && map) {
    map.flyTo([z.lat, z.lon], 14, { duration: 0.45 });
  }
  renderDetailSheet();
  renderZoneList();
  renderMapMarkers();
}

function closeZoneSheet() {
  state.selectedId = null;
  document.getElementById('sheet-backdrop').classList.add('hidden');
  document.getElementById('zone-sheet').classList.add('hidden');
  renderZoneList();
  renderMapMarkers();
}

function renderPredictionCard() {
  const p = state.prediction;
  const info = levelInfo(p.predictedLevel);

  const badge = document.getElementById('pred-badge');
  badge.textContent = `${p.probabilityPct}% risco · ${info.label}`;
  badge.style.color = info.css;

  document.getElementById('pred-5d').textContent = `${p.past5DaysRainMm} mm`;
  document.getElementById('pred-sat').textContent = `${p.soilSaturationPct}%`;
  document.getElementById('pred-6h').textContent = `${p.next6hRainMm} mm`;
  document.getElementById('pred-summary').textContent = p.summary;

  const bar = document.getElementById('sat-progressbar');
  const fill = document.getElementById('sat-fill');
  bar.setAttribute('aria-valuenow', String(p.soilSaturationPct));
  fill.style.width = `${p.soilSaturationPct}%`;
  fill.style.backgroundColor = info.css;
}

function renderAll() {
  updateLocationHeaderUI();
  renderPredictionCard();

  document.getElementById('kpi-rain').textContent = `${state.currentRain.toFixed(1)} mm/h`;
  document.getElementById('kpi-discharge').textContent = `${state.riverDischarge.toFixed(1)} m³/s`;

  const worst = state.zones.some((z) => z.level === 'emergencia')
    ? 'emergencia'
    : state.zones.some((z) => z.level === 'alerta')
      ? 'alerta'
      : state.zones.some((z) => z.level === 'atencao')
        ? 'atencao'
        : 'normal';

  const info = levelInfo(worst);
  const riskEl = document.getElementById('kpi-risk');
  riskEl.textContent = info.label;
  riskEl.style.color = info.css;

  renderMapMarkers();
  renderZoneList();
  if (state.selectedId) renderDetailSheet();
  renderAlerts();
  updateReportCoordsPreview();
}

function renderZoneList() {
  const visible = getVisibleZones().slice().sort((a, b) => b.depthCm - a.depthCm);
  document.getElementById('zone-count').textContent = `${visible.length} ${visible.length === 1 ? 'ponto' : 'pontos'}`;
  const container = document.getElementById('zone-list');
  clearNode(container);

  if (!visible.length) {
    container.appendChild(
      el('div', { className: 'empty-state' }, [
        el('strong', { text: 'Nenhuma região neste nível de risco' }),
        el('p', {
          text: `Nenhum ponto monitorado está classificado como "${levelInfo(state.filter).label}" neste momento.`
        }),
        el('button', {
          className: 'btn-secondary touch-target',
          type: 'button',
          text: 'Ver todos os pontos',
          onClick: () => {
            state.filter = 'all';
            document.querySelectorAll('.chip').forEach((c) =>
              c.classList.toggle('is-active', c.dataset.filter === 'all')
            );
            renderAll();
          }
        })
      ])
    );
    return;
  }

  visible.forEach((z) => {
    const info = levelInfo(z.level);
    const btn = el(
      'button',
      {
        className: `zone-item ${z.id === state.selectedId ? 'is-selected' : ''}`,
        type: 'button',
        onClick: () => openZoneSheet(z.id, true)
      },
      [
        el('div', {}, [
          el('div', { className: 'zone-title' }, [
            el('span', { className: 'dot', style: { background: info.css }, attrs: { 'aria-hidden': 'true' } }),
            el('span', { text: z.name })
          ]),
          el('div', {
            className: 'zone-meta',
            text: `${z.bairro} · ${z.road}${z.isEstimate ? ' · estimativa' : ''}`
          })
        ]),
        el('div', { className: 'zone-stats' }, [
          el('div', { text: z.isEstimate ? `~${z.depthCm} cm` : `${z.depthCm} cm` }),
          el('div', { className: 'muted', text: `${z.rainMm} mm/h` })
        ])
      ]
    );
    container.appendChild(btn);
  });
}

function renderDetailSheet() {
  const backdrop = document.getElementById('sheet-backdrop');
  const sheet = document.getElementById('zone-sheet');
  const z = state.zones.find((item) => item.id === state.selectedId);
  if (!z) {
    backdrop.classList.add('hidden');
    sheet.classList.add('hidden');
    return;
  }

  backdrop.classList.remove('hidden');
  sheet.classList.remove('hidden');

  const info = levelInfo(z.level);
  const badge = document.getElementById('detail-badge');
  badge.textContent = info.label;
  badge.style.color = info.css;

  document.getElementById('detail-title').textContent = z.name;
  document.getElementById('detail-sub').textContent = z.isEstimate
    ? `${z.bairro} · ${z.road} · Estimativa pela chuva, não é medição`
    : `${z.bairro} · ${z.road}`;
  document.getElementById('detail-depth').textContent = z.isEstimate ? `~${z.depthCm} cm` : `${z.depthCm} cm`;
  document.getElementById('detail-rain').textContent = `${z.rainMm} mm`;
  document.getElementById('detail-flow').textContent = `${z.flow} m³/s`;
  document.getElementById('detail-coords').textContent = `GPS: ${z.lat.toFixed(4)}, ${z.lon.toFixed(4)}`;
  document.getElementById('detail-route').textContent = `Rota segura: ${z.route}`;
  document.getElementById('watch-btn').textContent = state.watched.has(z.id)
    ? 'Monitorando ✓'
    : 'Monitorar ponto';

  // Community validation row (only for shared community reports)
  const voteRow = document.getElementById('community-vote-row');
  const isCommunity = z.source === 'community' && state.backendConnected;
  voteRow.classList.toggle('hidden', !isCommunity);
  if (isCommunity) {
    document.getElementById('vote-confirm-btn').textContent = `Ainda alagado (${z.confirmCount || 1})`;
    document.getElementById('vote-clear-btn').textContent = `Já secou (${z.clearCount || 0})`;
  }
}

function renderAlerts() {
  const vals = state.hourlyRain.map((v) => +Number(v).toFixed(1));
  const peak = Math.max(0, ...vals);
  document.getElementById('peak-rain').textContent = `Pico: ${peak.toFixed(1)} mm/h`;

  const chart = document.getElementById('hourly-chart');
  clearNode(chart);
  const nowHour = new Date().getHours();
  vals.forEach((val, i) => {
    const pct = Math.max(8, Math.round((val / Math.max(20, peak)) * 100));
    const col = val >= 25 ? 'var(--danger)' : val >= 10 ? 'var(--warn)' : 'var(--river)';
    const hourLabel = `${String((nowHour + i) % 24).padStart(2, '0')}h`;
    chart.appendChild(
      el('div', { className: 'bar-col', title: `${hourLabel}: ${val.toFixed(1)} mm/h` }, [
        el('div', { className: 'bar-fill', style: { height: `${pct}%`, background: col } }),
        el('span', { className: 'bar-label', text: hourLabel })
      ])
    );
  });

  // Official INMET / Civil Defense Alerts
  const officialContainer = document.getElementById('official-alerts-list');
  clearNode(officialContainer);
  document.getElementById('official-count').textContent = String(state.officialAlerts.length);

  if (!state.officialAlerts.length) {
    const reason = officialAlertsMessage();
    officialContainer.appendChild(
      el('div', { className: 'card' }, [el('p', { className: 'muted', text: reason })])
    );
  } else {
    state.officialAlerts.forEach((alert) => {
      const info = levelInfo(alert.severity);
      officialContainer.appendChild(
        el('article', { className: 'card' }, [
          el('span', { className: 'badge', text: alert.authority, style: { color: info.css } }),
          el('h3', { text: alert.title, style: { marginTop: '8px', fontSize: '15px' } }),
          el('p', { className: 'muted', text: alert.description, style: { marginTop: '4px' } })
        ])
      );
    });
  }

  // Active monitored zones & community reports
  const active = state.zones.filter((z) => z.level !== 'normal');
  document.getElementById('alert-count').textContent = String(active.length);
  const list = document.getElementById('alerts-list');
  clearNode(list);

  if (!active.length) {
    list.appendChild(
      el('div', { className: 'empty-state' }, [
        el('strong', { text: 'Tudo tranquilo por aqui' }),
        el('p', {
          text: `Não há pontos em alerta ativos em ${state.location.name}. Viu algum ponto alagado?`
        }),
        el('button', {
          className: 'btn-primary touch-target',
          type: 'button',
          text: 'Reportar alagamento',
          onClick: () => switchTab('report')
        })
      ])
    );
    return;
  }

  active.forEach((z) => {
    const info = levelInfo(z.level);
    list.appendChild(
      el('article', { className: 'card' }, [
        el('span', { className: 'badge', text: info.label, style: { color: info.css } }),
        el('h3', { text: z.name, style: { marginTop: '8px', fontSize: '15px' } }),
        el('p', {
          className: 'muted',
          text: z.isEstimate
            ? `${z.road} · Lâmina estimada pela chuva (não é medição): ~${z.depthCm} cm. ${z.route}`
            : `${z.road} · Lâmina relatada: ${z.depthCm} cm. ${z.route}`,
          style: { marginTop: '4px' }
        })
      ])
    );
  });
}

const OFFICIAL_ALERTS_FALLBACK =
  'Consulte os avisos em alertas2.inmet.gov.br ou receba alertas da Defesa Civil por SMS enviando seu CEP para 40199.';

/** User-facing explanation for an empty official alerts list (no technical jargon) */
function officialAlertsMessage() {
  switch (state.officialAlertsStatus) {
    case 'live':
      return 'Nenhum aviso oficial de chuva ou tempestade do INMET para a sua localização agora.';
    case 'disabled':
      return `Os avisos oficiais estão desativados neste servidor. ${OFFICIAL_ALERTS_FALLBACK}`;
    default:
      return `Não conseguimos consultar os avisos do INMET agora; tentaremos de novo em instantes. ${OFFICIAL_ALERTS_FALLBACK}`;
  }
}

function switchTab(tabName) {
  document.querySelectorAll('.nav-item').forEach((b) => {
    const active = b.dataset.tab === tabName;
    b.classList.toggle('is-active', active);
    if (active) b.setAttribute('aria-current', 'page');
    else b.removeAttribute('aria-current');
  });
  document.querySelectorAll('.panel').forEach((p) =>
    p.classList.toggle('is-active', p.id === `panel-${tabName}`)
  );
  if (tabName === 'map' && map) {
    setTimeout(() => map.invalidateSize(), 60);
  }
}

// =========================================================
// REPORT FORM: DRAFT PERSISTENCE & INLINE VALIDATION
// =========================================================
function updateReportCoordsPreview() {
  const preview = document.getElementById('report-coords-preview');
  if (state.pendingReportCoords) {
    preview.textContent = `Local marcado: ${state.pendingReportCoords.lat}, ${state.pendingReportCoords.lon}`;
  } else {
    preview.textContent = `Local padrão: ${state.location.name} (${state.location.lat.toFixed(3)}, ${state.location.lon.toFixed(3)})`;
  }
}

function persistDraft() {
  const local = document.getElementById('inp-local').value;
  const bairro = document.getElementById('inp-bairro').value;
  const notes = document.getElementById('inp-notes').value;
  const depth = document.querySelector('input[name="depth"]:checked')?.value || '40';
  const hasContent = Boolean(local.trim() || bairro.trim() || notes.trim() || state.pendingReportCoords);

  document.getElementById('draft-badge').classList.toggle('hidden', !hasContent);
  if (hasContent) {
    saveReportDraft({ local, bairro, notes, depth, coords: state.pendingReportCoords });
  } else {
    clearReportDraft();
  }
}

function restoreDraft() {
  const draft = loadReportDraft();
  if (!draft) return;
  if (draft.local) document.getElementById('inp-local').value = draft.local;
  if (draft.bairro) document.getElementById('inp-bairro').value = draft.bairro;
  if (draft.notes) document.getElementById('inp-notes').value = draft.notes;
  if (draft.depth) {
    const radio = document.querySelector(`input[name="depth"][value="${draft.depth}"]`);
    if (radio) radio.checked = true;
  }
  if (draft.coords) state.pendingReportCoords = draft.coords;
  document.getElementById('draft-badge').classList.remove('hidden');
  updateReportCoordsPreview();
}

function validateField(inputId, errorId, minLen, label) {
  const input = document.getElementById(inputId);
  const errEl = document.getElementById(errorId);
  const val = input.value.trim();
  if (val.length < minLen) {
    input.setAttribute('aria-invalid', 'true');
    errEl.textContent = `Informe ${label} (mínimo de ${minLen} caracteres).`;
    return false;
  }
  input.setAttribute('aria-invalid', 'false');
  errEl.textContent = '';
  return true;
}

// =========================================================
// USER LOCATION ACTIVATION & FALLBACK CITY SELECTION
// =========================================================
async function locateUser(forReport = false) {
  if (state.busyAction) return;
  closeLocationSheet();

  const accepted = await askPermissionInContext({
    title: 'Usar sua localização?',
    description:
      'O ChuvaViva usa o GPS para identificar sua região, centralizar o mapa e buscar a chuva, saturação do solo e vazão de rios exatamente onde você está.'
  });
  if (!accepted) return;

  state.busyAction = true;
  try {
    const coords = await getCurrentPositionSafe();
    if (forReport) {
      state.pendingReportCoords = {
        lat: +coords.lat.toFixed(5),
        lon: +coords.lon.toFixed(5)
      };
      persistDraft();
      updateReportCoordsPreview();
      showToast('Coordenadas GPS preenchidas no relato!');
      return;
    }

    const label = await reverseGeocode(coords.lat, coords.lon);
    const resolved = resolveLocationContext(coords.lat, coords.lon, label);
    state.location = { ...resolved, isUserGps: true };
    saveUserLocation({ lat: coords.lat, lon: coords.lon, label, isUserGps: true });

    closeZoneSheet();
    placeGpsMarker(coords.lat, coords.lon);
    if (map) map.flyTo([coords.lat, coords.lon], resolved.zoom, { duration: 0.7 });

    await syncTelemetry(true);
    showToast(`Monitorando sua região: ${label}`);
  } catch (err) {
    showToast(err.message || 'Não foi possível obter sua localização agora.');
  } finally {
    state.busyAction = false;
  }
}

function selectFallbackCity(cityKey) {
  const city = CITIES[cityKey];
  if (!city) return;
  closeLocationSheet();
  closeZoneSheet();

  state.location = {
    key: cityKey,
    name: city.name,
    basin: city.basin,
    lat: city.lat,
    lon: city.lon,
    zoom: city.zoom,
    zones: city.zones,
    isUserGps: false
  };
  saveUserLocation({ lat: city.lat, lon: city.lon, label: city.name, isUserGps: false });

  if (gpsMarker && map) {
    map.removeLayer(gpsMarker);
    gpsMarker = null;
  }
  if (map) map.flyTo([city.lat, city.lon], city.zoom, { duration: 0.65 });

  syncTelemetry(true);
  showToast(`Exibindo ${city.name}`);
}

// =========================================================
// EVENTS & RESILIENCE
// =========================================================
document.querySelectorAll('.nav-item').forEach((btn) => {
  btn.addEventListener('click', () => switchTab(btn.dataset.tab));
});

document.querySelectorAll('.chip').forEach((chip) => {
  chip.addEventListener('click', () => {
    state.filter = chip.dataset.filter;
    document.querySelectorAll('.chip').forEach((c) => c.classList.toggle('is-active', c === chip));
    renderAll();
  });
});

document.getElementById('header-location-btn').addEventListener('click', () => {
  if (state.location.isUserGps) openLocationSheet();
  else locateUser(false);
});
document.getElementById('prompt-gps-btn').addEventListener('click', () => locateUser(false));
document.getElementById('prompt-manual-btn').addEventListener('click', openLocationSheet);
document.getElementById('sheet-gps-btn').addEventListener('click', () => locateUser(false));
document.getElementById('close-loc-sheet').addEventListener('click', closeLocationSheet);
document.getElementById('loc-backdrop').addEventListener('click', closeLocationSheet);
document.querySelectorAll('.loc-city-btn').forEach((btn) => {
  btn.addEventListener('click', () => selectFallbackCity(btn.dataset.city));
});

async function handleManualRefresh() {
  if (state.busyAction) return;
  state.busyAction = true;
  const btn = document.getElementById('refresh-btn');
  btn.disabled = true;
  try {
    await Promise.all([syncTelemetry(false), loadLiveRadarLayer()]);
    if (!state.error && !state.offline) showToast('Dados de chuva, previsão e radar atualizados');
  } finally {
    btn.disabled = false;
    state.busyAction = false;
  }
}

document.getElementById('refresh-btn').addEventListener('click', handleManualRefresh);
document.getElementById('retry-btn').addEventListener('click', () => syncTelemetry(true));

document.getElementById('radar-toggle').addEventListener('click', (e) => {
  state.radarVisible = !state.radarVisible;
  e.currentTarget.classList.toggle('is-active', state.radarVisible);
  e.currentTarget.setAttribute('aria-pressed', String(state.radarVisible));
  if (radarLayer && map) {
    if (state.radarVisible) radarLayer.addTo(map);
    else map.removeLayer(radarLayer);
  }
  showToast(state.radarVisible ? 'Camada de radar ativada' : 'Camada de radar ocultada');
});

document.getElementById('basemap-toggle').addEventListener('click', () => {
  if (!map) return;
  if (state.basemapMode === 'streets') {
    map.removeLayer(streetLayer);
    satelliteLayer.addTo(map);
    state.basemapMode = 'satellite';
    showToast('Camada de satélite ativada');
  } else {
    map.removeLayer(satelliteLayer);
    streetLayer.addTo(map);
    state.basemapMode = 'streets';
    showToast('Mapa de ruas OpenStreetMap ativado');
  }
});

document.getElementById('gps-btn').addEventListener('click', () => locateUser(false));
document.getElementById('use-gps-report-btn').addEventListener('click', () => locateUser(true));

document.getElementById('pick-on-map-btn').addEventListener('click', () => {
  switchTab('map');
  setPickMode(true);
});

document.getElementById('cancel-pick').addEventListener('click', () => {
  setPickMode(false);
  switchTab('report');
});

document.getElementById('close-sheet').addEventListener('click', closeZoneSheet);
document.getElementById('sheet-backdrop').addEventListener('click', closeZoneSheet);

async function handleCommunityVote(vote) {
  if (!state.selectedId || state.busyAction) return;
  state.busyAction = true;
  try {
    const updated = await voteCommunityReport(state.selectedId, vote);
    if (updated) {
      if (updated.status === 'cleared') {
        state.communityReports = state.communityReports.filter((r) => r.id !== updated.id);
        closeZoneSheet();
        showToast('Obrigado! Ponto marcado como escoado pela comunidade.');
      } else {
        state.communityReports = state.communityReports.map((r) => (r.id === updated.id ? updated : r));
        showToast(vote === 'still_flooded' ? 'Confirmação registrada!' : 'Voto de escoamento registrado!');
      }
      hydrateZones();
      renderAll();
    }
  } catch (err) {
    showToast(err.message || 'Não foi possível validar este relato.');
  } finally {
    state.busyAction = false;
  }
}

document.getElementById('vote-confirm-btn').addEventListener('click', () => handleCommunityVote('still_flooded'));
document.getElementById('vote-clear-btn').addEventListener('click', () => handleCommunityVote('cleared'));

document.getElementById('watch-btn').addEventListener('click', () => {
  if (!state.selectedId) return;
  const id = state.selectedId;
  const wasWatched = state.watched.has(id);

  if (wasWatched) state.watched.delete(id);
  else state.watched.add(id);
  renderDetailSheet();

  try {
    saveWatchedIds(state.watched);
    showToast(wasWatched ? 'Monitoramento removido' : 'Ponto adicionado ao monitoramento');
  } catch {
    if (wasWatched) state.watched.add(id);
    else state.watched.delete(id);
    renderDetailSheet();
    showToast('Não foi possível salvar sua preferência.');
  }
});

document.getElementById('notify-btn').addEventListener('click', async () => {
  const accepted = await askPermissionInContext({
    title: 'Receber alertas de alagamento?',
    description:
      'Enviaremos notificações locais apenas quando um ponto monitorado por você atingir estado de Alerta ou Emergência.'
  });
  if (!accepted) return;

  const granted = await requestAlertPermissions();
  showToast(granted ? 'Alertas ativados com sucesso!' : 'Permissão de notificação não concedida.');
});

['inp-local', 'inp-bairro', 'inp-notes'].forEach((id) => {
  document.getElementById(id).addEventListener('input', () => {
    persistDraft();
    if (id === 'inp-local') validateField('inp-local', 'err-local', 3, 'a via ou referência');
    if (id === 'inp-bairro') validateField('inp-bairro', 'err-bairro', 2, 'o bairro');
  });
});

document.querySelectorAll('input[name="depth"]').forEach((r) => {
  r.addEventListener('change', persistDraft);
});

document.getElementById('report-form').addEventListener('submit', async (e) => {
  e.preventDefault();
  const okLocal = validateField('inp-local', 'err-local', 3, 'a via ou referência');
  const okBairro = validateField('inp-bairro', 'err-bairro', 2, 'o bairro');
  if (!okLocal || !okBairro) return;

  // A report must point to a real place: the user marks it on the map or uses GPS.
  if (!state.pendingReportCoords) {
    showToast('Marque o local no mapa ou use o GPS antes de publicar.');
    return;
  }

  const submitBtn = document.getElementById('submit-report-btn');
  if (submitBtn.disabled) return;
  submitBtn.disabled = true;
  submitBtn.textContent = 'Publicando...';

  try {
    const local = document.getElementById('inp-local').value.trim();
    const bairro = document.getElementById('inp-bairro').value.trim();
    const notes = document.getElementById('inp-notes').value.trim();
    const depth = Number(document.querySelector('input[name="depth"]:checked').value);
    const level = depth >= 60 ? 'emergencia' : depth >= 30 ? 'alerta' : 'atencao';
    const coords = state.pendingReportCoords;

    let publishedId = null;
    try {
      const serverReport = await publishReportToBackend({
        title: local,
        neighborhood: bairro,
        notes,
        lat: coords.lat,
        lon: coords.lon,
        depthCm: depth
      });
      if (serverReport) {
        state.communityReports.unshift(serverReport);
        publishedId = serverReport.id;
      }
    } catch {
      // Fallback to local storage if backend is unreachable
    }

    if (!publishedId) {
      publishedId = `rep-${Date.now()}`;
      const localReport = {
        id: publishedId,
        locationKey: state.location.key,
        name: local,
        bairro: `${bairro} (Relato local)`,
        lat: coords.lat,
        lon: coords.lon,
        radiusM: depth >= 60 ? 450 : 320,
        rainMm: state.currentRain,
        depthCm: depth,
        level,
        road: depth >= 60 ? 'Intransitável (relato cidadão)' : 'Alagamento reportado',
        route: notes || 'Evite a região até confirmação de escoamento.'
      };
      state.localReports.unshift(localReport);
      saveReports(state.localReports);
    }

    clearReportDraft();
    state.pendingReportCoords = null;
    document.getElementById('draft-badge').classList.add('hidden');
    e.target.reset();
    hydrateZones();
    switchTab('map');
    openZoneSheet(publishedId, true);
    renderAll();
    showToast(
      state.backendConnected
        ? 'Alagamento publicado para toda a comunidade!'
        : 'Alagamento salvo no mapa!'
    );
  } catch {
    showToast('Não foi possível salvar o relato. Tente novamente.');
  } finally {
    submitBtn.disabled = false;
    submitBtn.textContent = 'Publicar no mapa';
  }
});

window.addEventListener('online', () => {
  state.offline = false;
  updateOfflineUI();
  syncTelemetry(false);
});

window.addEventListener('offline', () => {
  state.offline = true;
  updateOfflineUI();
});

if ('serviceWorker' in navigator && location.protocol.startsWith('http')) {
  navigator.serviceWorker.register('./sw.js').catch(() => {});
}

// Boot
initNativeChrome();
restoreDraft();
updateOfflineUI();
updateLocationHeaderUI();
initLeafletMap();
syncTelemetry(true);
setInterval(() => syncTelemetry(false), 180000);
