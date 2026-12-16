/**
 * Local persistence layer for reports, watched points, and form drafts.
 * Keeps storage concerns decoupled from UI rendering and supports optimistic rollback.
 */

const REPORTS_KEY = 'olhonacheia_reports_v2';
const WATCHED_KEY = 'olhonacheia_watched_v2';
const DRAFT_KEY = 'olhonacheia_report_draft_v1';

// The app used to be called "ChuvaViva": carry existing saved data over to the new keys
// (same origin on GitHub Pages, so the old data is still in this browser).
const LEGACY_KEYS = {
  chuvaviva_reports_v2: REPORTS_KEY,
  chuvaviva_watched_v2: WATCHED_KEY,
  chuvaviva_report_draft_v1: DRAFT_KEY,
  chuvaviva_user_location_v1: 'olhonacheia_user_location_v1',
  chuvaviva_last_telemetry_v2: 'olhonacheia_last_telemetry_v2'
};

function migrateLegacyKeys() {
  try {
    Object.entries(LEGACY_KEYS).forEach(([oldKey, newKey]) => {
      const value = localStorage.getItem(oldKey);
      if (value !== null && localStorage.getItem(newKey) === null) {
        localStorage.setItem(newKey, value);
      }
      if (value !== null) localStorage.removeItem(oldKey);
    });
  } catch {
    // Storage unavailable (private mode): nothing to migrate
  }
}

migrateLegacyKeys();

function safeRead(key, fallback) {
  try {
    const raw = localStorage.getItem(key);
    return raw ? JSON.parse(raw) : fallback;
  } catch {
    return fallback;
  }
}

function safeWrite(key, value) {
  localStorage.setItem(key, JSON.stringify(value));
}

export function loadReports() {
  return safeRead(REPORTS_KEY, []);
}

export function saveReports(reports) {
  safeWrite(REPORTS_KEY, reports.slice(0, 30));
}

export function loadWatchedIds() {
  return new Set(safeRead(WATCHED_KEY, []));
}

export function saveWatchedIds(set) {
  safeWrite(WATCHED_KEY, [...set]);
}

export function loadReportDraft() {
  return safeRead(DRAFT_KEY, null);
}

export function saveReportDraft(draft) {
  try {
    safeWrite(DRAFT_KEY, draft);
  } catch {
    // Non-critical if storage quota exceeded
  }
}

export function clearReportDraft() {
  try {
    localStorage.removeItem(DRAFT_KEY);
  } catch {
    // Ignore
  }
}
