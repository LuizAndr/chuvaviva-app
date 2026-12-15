import crypto from 'node:crypto';
import { config } from './config.js';

const rateBuckets = new Map();

export function setSecurityHeaders(res) {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Frame-Options', 'DENY');
  res.setHeader('Referrer-Policy', 'no-referrer');
  res.setHeader('Permissions-Policy', 'geolocation=(), camera=(), microphone=()');
  res.setHeader('Content-Security-Policy', "default-src 'none'; frame-ancestors 'none'");
  if (config.isProduction) {
    res.setHeader('Strict-Transport-Security', 'max-age=31536000; includeSubDomains');
  }
}

export function applyCors(req, res) {
  const origin = req.headers.origin;
  if (!origin) return true;

  if (config.allowedOrigins.includes(origin)) {
    res.setHeader('Access-Control-Allow-Origin', origin);
    res.setHeader('Vary', 'Origin');
    res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
    res.setHeader('Access-Control-Max-Age', '600');
    return true;
  }
  return false;
}

/**
 * Resolves the client IP.
 * Behind a trusted reverse proxy, uses the RIGHTMOST X-Forwarded-For entry
 * (the one appended by the proxy itself). The leftmost entries are supplied by
 * the client and can be forged to bypass rate limits and vote deduplication.
 */
export function getClientIp(req) {
  if (config.trustProxy && req.headers['x-forwarded-for']) {
    const hops = String(req.headers['x-forwarded-for'])
      .split(',')
      .map((h) => h.trim())
      .filter(Boolean);
    if (hops.length) return hops[hops.length - 1];
  }
  return req.socket?.remoteAddress || 'unknown';
}

/** Anonymizes client IP using keyed HMAC-SHA256 (LGPD minimization — raw IP is never persisted) */
export function hashClientIp(ip) {
  return crypto.createHmac('sha256', config.ipHashSalt).update(String(ip)).digest('hex').slice(0, 32);
}

const RATE_BUCKET_MAX_AGE_MS = 60 * 60 * 1000;

/** Drops rate-limit buckets with no recent activity so memory does not grow forever */
export function pruneRateBuckets(now = Date.now()) {
  for (const [key, timestamps] of rateBuckets) {
    const last = timestamps[timestamps.length - 1] || 0;
    if (now - last > RATE_BUCKET_MAX_AGE_MS) rateBuckets.delete(key);
  }
}

const pruneTimer = setInterval(pruneRateBuckets, 5 * 60 * 1000);
pruneTimer.unref?.();

/** Sliding-window per-IP rate limiter */
export function checkRateLimit(bucketKey, maxRequests, windowMs) {
  const now = Date.now();
  const timestamps = (rateBuckets.get(bucketKey) || []).filter((t) => now - t < windowMs);
  if (timestamps.length >= maxRequests) {
    const retryAfterSec = Math.max(1, Math.ceil((windowMs - (now - timestamps[0])) / 1000));
    rateBuckets.set(bucketKey, timestamps);
    return { allowed: false, retryAfterSec };
  }
  timestamps.push(now);
  rateBuckets.set(bucketKey, timestamps);
  return { allowed: true, retryAfterSec: 0 };
}

/** Reads and parses JSON body with strict byte cap (anti-DoS) */
export function readJsonBody(req, maxBytes = 16384) {
  return new Promise((resolve, reject) => {
    let total = 0;
    const chunks = [];
    req.on('data', (chunk) => {
      total += chunk.length;
      if (total > maxBytes) {
        reject(Object.assign(new Error('Payload muito grande'), { statusCode: 413 }));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => {
      try {
        const text = Buffer.concat(chunks).toString('utf8');
        resolve(text ? JSON.parse(text) : {});
      } catch {
        reject(Object.assign(new Error('JSON inválido'), { statusCode: 400 }));
      }
    });
    req.on('error', () => reject(Object.assign(new Error('Erro ao ler requisição'), { statusCode: 400 })));
  });
}

/** Strips HTML tags and control characters from user text inputs */
export function sanitizeText(value, maxLength) {
  return String(value ?? '')
    .replace(/<[^>]*>/g, '')
    .replace(/[\u0000-\u001F\u007F]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, maxLength);
}

export function parseCoordinate(value, min, max) {
  const num = Number(value);
  if (!Number.isFinite(num) || num < min || num > max) return null;
  return +num.toFixed(5);
}
