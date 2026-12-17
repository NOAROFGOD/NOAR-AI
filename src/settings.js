// Page ID / Page Token entered on the Service page. Stored in D1; overrides wrangler.toml and the secret.
import { Fail } from './fail.js';

export async function withFb(env) {
  let row;
  try { row = await env.DB.prepare('SELECT page_id, page_token, page_name FROM fb_settings WHERE id=1').first(); }
  catch (e) { console.error(e); } // migration not applied yet: keep the configured values
  return row ? { ...env, FB_PAGE_ID: row.page_id, FB_PAGE_TOKEN: row.page_token, FB_PAGE_NAME: row.page_name } : env;
}

// The token is never sent back to the browser.
export async function saveFb(env, body) {
  const db = env.DB, b = await body();
  const pageId = String(b.page_id || '').trim(), token = String(b.page_token || '').trim();
  if (!/^\d{1,30}$/.test(pageId)) throw new Fail(400, 'Page ID ต้องเป็นตัวเลขล้วน');
  if (!/^[\x21-\x7E]{1,1000}$/.test(token)) throw new Fail(400, 'Page Token มีช่องว่างหรือตัวอักษรที่ใช้ไม่ได้');
  let res, data;
  try {
    res = await fetch(`https://graph.facebook.com/${env.FB_API_VERSION}/me?fields=id,name`,
      { headers: { authorization: 'Bearer ' + token }, signal: AbortSignal.timeout(15000) });
    data = await res.json();
  } catch (e) { console.error(e); throw new Fail(502, 'ติดต่อ Facebook ไม่ได้ ยังไม่ได้บันทึก'); }
  if (!res.ok || !data.id) throw new Fail(400, 'Facebook ไม่รับ Token นี้: ' + String(data.error?.message || res.status).slice(0, 120));
  if (data.id !== pageId) throw new Fail(400, `Token นี้เป็นของ "${String(data.name).slice(0, 60)}" (ID ${data.id}) ไม่ตรงกับ Page ID ที่ใส่`);
  await store(db, pageId, token, String(data.name || '').slice(0, 100));
  return { ok: true, page_name: data.name };
}

async function store(db, pageId, token, name) {
  // create the table here too, so saving works even if the migration was never applied
  await db.prepare('CREATE TABLE IF NOT EXISTS fb_settings (id INTEGER PRIMARY KEY CHECK (id = 1), page_id TEXT NOT NULL, page_token TEXT NOT NULL, page_name TEXT, updated_at TEXT DEFAULT CURRENT_TIMESTAMP)').run();
  await db.prepare('INSERT INTO fb_settings(id,page_id,page_token,page_name) VALUES(1,?,?,?) ON CONFLICT(id) DO UPDATE SET page_id=excluded.page_id, page_token=excluded.page_token, page_name=excluded.page_name, updated_at=CURRENT_TIMESTAMP')
    .bind(pageId, token, name).run();
}

// An empty row (not a delete), so the values in wrangler.toml and the secret do not take over again.
export async function logoutFb(env) {
  await store(env.DB, '', '', '');
  return { ok: true };
}
