// Rate limiting, request-size limit and audit log. State lives in D1 so it survives across Worker instances.
import { Fail } from './fail.js';

export const SECURITY_HEADERS = {
  'cache-control': 'no-store',
  'x-content-type-options': 'nosniff',
  'x-frame-options': 'DENY',
  'referrer-policy': 'no-referrer',
  'cross-origin-resource-policy': 'same-origin',
  'permissions-policy': 'camera=(), microphone=(), geolocation=()',
  'strict-transport-security': 'max-age=31536000'
};

const now = () => Math.floor(Date.now() / 1000);
// window start in seconds, so every window size shares one unit
const start = w => Math.floor(now() / w) * w;

// Count one hit in a fixed window. Returns true when the limit is exceeded.
export async function hit(db, key, limit, windowSec) {
  const row = await db.prepare('INSERT INTO rate_limits(key,win,n) VALUES(?,?,1) ON CONFLICT(key,win) DO UPDATE SET n=n+1 RETURNING n')
    .bind(key, start(windowSec)).first();
  return row.n > limit;
}

// Look without counting (used to refuse a locked-out client before its token is even checked).
export async function blocked(db, key, limit, windowSec) {
  const row = await db.prepare('SELECT n FROM rate_limits WHERE key=? AND win=?').bind(key, start(windowSec)).first();
  return (row?.n ?? 0) >= limit;
}

export const tooMany = windowSec => new Fail(429, 'เรียกใช้บ่อยเกินไป รอสักครู่แล้วลองใหม่', windowSec);

// Requests that spend external quota (search, AI). Everything else only counts against the general limit.
export function isExpensive(method, res, id, action) {
  if (method !== 'POST') return false;
  return ['agent', 'research', 'analyses'].includes(res) || (res === 'content' && id === 'generate')
    || (res === 'images' && id === 'prompt') || (res === 'products' && ['caption', 'autopost'].includes(action)) || (res === 'drafts' && action === 'facebook') || (res === 'autopilot' && ['find', 'now'].includes(id))
    || (res === 'marketing' && ['plan', 'sync'].includes(id));
}

// Read the body without ever holding more than `max` bytes.
export async function readText(req, max) {
  const tooBig = new Fail(413, 'ข้อมูลใหญ่เกินไป');
  if (Number(req.headers.get('content-length')) > max) throw tooBig;
  if (!req.body) return '';
  const reader = req.body.getReader(), dec = new TextDecoder();
  let out = '', size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.length;
    if (size > max) { await reader.cancel(); throw tooBig; }
    out += dec.decode(value, { stream: true });
  }
  return out + dec.decode();
}

// Successful changes are recorded (method + path only, never the body). The newest 500 rows are kept.
export async function audit(db, method, path, status) {
  await db.prepare('INSERT INTO audit_logs(method,path,status) VALUES(?,?,?)').bind(method, path.slice(0, 200), status).run();
  await db.prepare('DELETE FROM audit_logs WHERE id <= (SELECT max(id) FROM audit_logs) - 500').run();
}

export async function cleanup(db) {
  await db.prepare('DELETE FROM rate_limits WHERE win < ?').bind(now() - 86400).run();
}
