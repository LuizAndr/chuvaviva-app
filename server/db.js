import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { config } from './config.js';

let dbInstance = null;

/** Distinct confirmations ("still_flooded", author included) needed before a report enters the historical grid */
export const CONFIRMATIONS_FOR_HISTORY = 3;

function distanceKm(lat1, lon1, lat2, lon2) {
  const R = 6371;
  const dLat = ((lat2 - lat1) * Math.PI) / 180;
  const dLon = ((lon2 - lon1) * Math.PI) / 180;
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos((lat1 * Math.PI) / 180) *
      Math.cos((lat2 * Math.PI) / 180) *
      Math.sin(dLon / 2) ** 2;
  return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

export function getDb(customPath = null) {
  if (dbInstance) return dbInstance;
  const targetPath = customPath || config.dbPath;
  if (targetPath !== ':memory:') {
    fs.mkdirSync(path.dirname(targetPath), { recursive: true });
  }

  dbInstance = new DatabaseSync(targetPath);
  dbInstance.exec(`
    PRAGMA journal_mode = WAL;
    PRAGMA foreign_keys = ON;

    CREATE TABLE IF NOT EXISTS flood_reports (
      id TEXT PRIMARY KEY,
      title TEXT NOT NULL,
      neighborhood TEXT NOT NULL,
      notes TEXT NOT NULL DEFAULT '',
      lat REAL NOT NULL,
      lon REAL NOT NULL,
      depth_cm INTEGER NOT NULL,
      level TEXT NOT NULL,
      confirm_count INTEGER NOT NULL DEFAULT 1,
      clear_count INTEGER NOT NULL DEFAULT 0,
      status TEXT NOT NULL DEFAULT 'active',
      created_at INTEGER NOT NULL,
      expires_at INTEGER NOT NULL,
      reporter_hash TEXT NOT NULL,
      promoted_at INTEGER
    );

    CREATE INDEX IF NOT EXISTS idx_reports_status_expires
      ON flood_reports (status, expires_at);

    CREATE TABLE IF NOT EXISTS report_votes (
      report_id TEXT NOT NULL,
      voter_hash TEXT NOT NULL,
      vote TEXT NOT NULL,
      created_at INTEGER NOT NULL,
      PRIMARY KEY (report_id, voter_hash),
      FOREIGN KEY (report_id) REFERENCES flood_reports(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS flood_history_cells (
      cell_key TEXT PRIMARY KEY,
      lat REAL NOT NULL,
      lon REAL NOT NULL,
      region_label TEXT NOT NULL,
      incident_count INTEGER NOT NULL DEFAULT 1,
      max_depth_cm INTEGER NOT NULL DEFAULT 0,
      last_rain_5d_mm REAL NOT NULL DEFAULT 0,
      last_incident_at INTEGER NOT NULL
    );
  `);

  // Migration for databases created before the `promoted_at` column existed
  const columns = dbInstance.prepare(`PRAGMA table_info(flood_reports)`).all();
  if (!columns.some((c) => c.name === 'promoted_at')) {
    dbInstance.exec(`ALTER TABLE flood_reports ADD COLUMN promoted_at INTEGER`);
  }

  return dbInstance;
}

/** Explicit DTO projection — never exposes reporter_hash or internal metadata (LGPD) */
export function toPublicReportDTO(row) {
  return {
    id: row.id,
    name: row.title,
    bairro: row.neighborhood,
    notes: row.notes,
    lat: row.lat,
    lon: row.lon,
    depthCm: row.depth_cm,
    level: row.level,
    confirmCount: row.confirm_count,
    clearCount: row.clear_count,
    status: row.status,
    createdAt: new Date(row.created_at).toISOString(),
    expiresAt: new Date(row.expires_at).toISOString(),
    source: 'community'
  };
}

export function listActiveReportsNear(lat, lon, radiusKm = 25) {
  const db = getDb();
  const now = Date.now();
  const latDelta = radiusKm / 111;
  const lonDelta = radiusKm / (111 * Math.max(0.2, Math.cos((lat * Math.PI) / 180)));

  const stmt = db.prepare(`
    SELECT id, title, neighborhood, notes, lat, lon, depth_cm, level,
           confirm_count, clear_count, status, created_at, expires_at
    FROM flood_reports
    WHERE status = 'active'
      AND expires_at > ?
      AND lat BETWEEN ? AND ?
      AND lon BETWEEN ? AND ?
    ORDER BY created_at DESC
    LIMIT 60
  `);

  const rows = stmt.all(now, lat - latDelta, lat + latDelta, lon - lonDelta, lon + lonDelta);
  return rows
    .filter((row) => distanceKm(lat, lon, row.lat, row.lon) <= radiusKm)
    .map(toPublicReportDTO);
}

export function insertReport({
  id,
  title,
  neighborhood,
  notes,
  lat,
  lon,
  depthCm,
  level,
  reporterHash
}) {
  const db = getDb();
  const now = Date.now();
  const expiresAt = now + 6 * 60 * 60 * 1000; // 6 hours active TTL

  db.prepare(`
    INSERT INTO flood_reports (
      id, title, neighborhood, notes, lat, lon, depth_cm, level,
      confirm_count, clear_count, status, created_at, expires_at, reporter_hash
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 1, 0, 'active', ?, ?, ?)
  `).run(id, title, neighborhood, notes, lat, lon, depthCm, level, now, expiresAt, reporterHash);

  // The author's report counts as their confirmation, so they cannot vote on it again
  db.prepare(
    `INSERT INTO report_votes (report_id, voter_hash, vote, created_at) VALUES (?, ?, 'still_flooded', ?)`
  ).run(id, reporterHash, now);

  const row = db
    .prepare(
      `SELECT id, title, neighborhood, notes, lat, lon, depth_cm, level,
              confirm_count, clear_count, status, created_at, expires_at
       FROM flood_reports WHERE id = ?`
    )
    .get(id);

  return toPublicReportDTO(row);
}

/**
 * Records a community-confirmed incident in the historical grid (~1.1 km cells).
 * Only called once a report reached CONFIRMATIONS_FOR_HISTORY distinct confirmations;
 * `rain5dMm` is computed by the server, never taken from the client.
 */
export function recordHistoricalIncident({ lat, lon, label, depthCm, rain5dMm = 0 }) {
  const db = getDb();
  const now = Date.now();
  const cellLat = +(Math.round(lat * 100) / 100).toFixed(2);
  const cellLon = +(Math.round(lon * 100) / 100).toFixed(2);
  const cellKey = `${cellLat},${cellLon}`;

  db.prepare(`
    INSERT INTO flood_history_cells (
      cell_key, lat, lon, region_label, incident_count, max_depth_cm, last_rain_5d_mm, last_incident_at
    ) VALUES (?, ?, ?, ?, 1, ?, ?, ?)
    ON CONFLICT(cell_key) DO UPDATE SET
      incident_count = incident_count + 1,
      max_depth_cm = MAX(max_depth_cm, excluded.max_depth_cm),
      last_rain_5d_mm = excluded.last_rain_5d_mm,
      last_incident_at = excluded.last_incident_at,
      region_label = excluded.region_label
  `).run(cellKey, cellLat, cellLon, label, depthCm, rain5dMm, now);
}

export function voteOnReport(reportId, voterHash, vote) {
  const db = getDb();
  const existing = db
    .prepare(
      `SELECT id, title, neighborhood, lat, lon, depth_cm, status, confirm_count, clear_count,
              expires_at, promoted_at
       FROM flood_reports WHERE id = ?`
    )
    .get(reportId);

  if (!existing) return { error: 'not_found' };
  if (existing.status !== 'active') return { error: 'already_resolved' };

  const priorVote = db
    .prepare(`SELECT vote FROM report_votes WHERE report_id = ? AND voter_hash = ?`)
    .get(reportId, voterHash);
  if (priorVote) return { error: 'already_voted' };

  const now = Date.now();
  db.prepare(
    `INSERT INTO report_votes (report_id, voter_hash, vote, created_at) VALUES (?, ?, ?, ?)`
  ).run(reportId, voterHash, vote, now);

  let promote = null;
  if (vote === 'still_flooded') {
    const extended = Math.max(existing.expires_at, now + 2 * 60 * 60 * 1000);
    const nextConfirm = existing.confirm_count + 1;
    const shouldPromote = nextConfirm >= CONFIRMATIONS_FOR_HISTORY && !existing.promoted_at;
    db.prepare(
      `UPDATE flood_reports SET confirm_count = ?, expires_at = ?, promoted_at = COALESCE(promoted_at, ?) WHERE id = ?`
    ).run(nextConfirm, extended, shouldPromote ? now : null, reportId);
    if (shouldPromote) {
      promote = {
        lat: existing.lat,
        lon: existing.lon,
        label: `${existing.title} (${existing.neighborhood})`,
        depthCm: existing.depth_cm
      };
    }
  } else {
    const nextClear = existing.clear_count + 1;
    const nextStatus = nextClear >= 3 ? 'cleared' : 'active';
    db.prepare(
      `UPDATE flood_reports SET clear_count = ?, status = ? WHERE id = ?`
    ).run(nextClear, nextStatus, reportId);
  }

  const updated = db
    .prepare(
      `SELECT id, title, neighborhood, notes, lat, lon, depth_cm, level,
              confirm_count, clear_count, status, created_at, expires_at
       FROM flood_reports WHERE id = ?`
    )
    .get(reportId);

  return { report: toPublicReportDTO(updated), promote };
}

export function listHistoricalHotspotsNear(lat, lon, radiusKm = 25) {
  const db = getDb();
  const latDelta = radiusKm / 111;
  const lonDelta = radiusKm / (111 * Math.max(0.2, Math.cos((lat * Math.PI) / 180)));

  const rows = db
    .prepare(`
      SELECT cell_key, lat, lon, region_label, incident_count, max_depth_cm, last_rain_5d_mm, last_incident_at
      FROM flood_history_cells
      WHERE lat BETWEEN ? AND ? AND lon BETWEEN ? AND ?
      ORDER BY incident_count DESC, last_incident_at DESC
      LIMIT 20
    `)
    .all(lat - latDelta, lat + latDelta, lon - lonDelta, lon + lonDelta);

  return rows
    .filter((r) => distanceKm(lat, lon, r.lat, r.lon) <= radiusKm)
    .map((r) => ({
      cellKey: r.cell_key,
      lat: r.lat,
      lon: r.lon,
      regionLabel: r.region_label,
      incidentCount: r.incident_count,
      maxDepthCm: r.max_depth_cm,
      lastRain5dMm: r.last_rain_5d_mm,
      lastIncidentAt: new Date(r.last_incident_at).toISOString()
    }));
}
