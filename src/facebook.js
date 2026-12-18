// Posts to a Facebook Page through the Graph API. Page token stays in a secret and is sent in a header.
import { Fail } from './fail.js';
import { getSetting, setSetting, ensure } from './store.js';

export const fbReady = env => !!(String(env.FB_PAGE_ID || '').trim() && String(env.FB_PAGE_TOKEN || '').trim());

export async function postToFacebook(env, { text, imageUrl, imageBytes, images }) {
  if (!fbReady(env)) throw new Fail(503, 'ยังไม่ได้เชื่อมต่อเพจ ใส่ Page Token ที่หน้า Service');
  const pageId = String(env.FB_PAGE_ID).trim(), token = String(env.FB_PAGE_TOKEN).trim();
  // a token with a space, a line break or non-English text is rejected by fetch before anything is sent, so nothing was posted
  if (!/^[\x21-\x7E]+$/.test(token)) throw new Fail(503, 'FB_PAGE_TOKEN มีตัวอักษรที่ใช้ไม่ได้ (ช่องว่าง ขึ้นบรรทัดใหม่ หรือภาษาไทย) ยังไม่ได้โพสต์ ให้ตั้ง secret ใหม่ด้วย wrangler secret put FB_PAGE_TOKEN แล้ววาง Page Access Token อย่างเดียว');
  if (!/^\d+$/.test(pageId)) throw new Fail(503, 'FB_PAGE_ID ต้องเป็นตัวเลขล้วน ตรวจค่าใน wrangler.toml');
  const many = images?.length > 1;
  if (!many && images?.length) imageBytes = images[0];
  const photo = !many && !!(imageUrl || imageBytes);
  let form;
  if (many) {
    // upload each picture unpublished first; a failure here means nothing was posted
    form = new URLSearchParams({ message: text });
    for (const [i, img] of images.entries()) {
      const f = new FormData();
      f.set('published', 'false');
      if (typeof img === 'string') f.set('url', img);
      else f.set('source', new Blob([img], { type: 'image/jpeg' }), `p${i}.jpg`);
      let r, d = {};
      try {
        r = await fetch(`https://graph.facebook.com/${env.FB_API_VERSION}/${pageId}/photos`, { method: 'POST', signal: AbortSignal.timeout(30000), headers: { authorization: 'Bearer ' + token }, body: f });
        d = await r.json();
      } catch (e) { console.error(e); }
      if (typeof img === 'string' && r && (!r.ok || !d.id)) continue; // a web picture Facebook cannot read is left out
      if (!r?.ok || !d.id) { const e = new Fail(502, 'อัปโหลดรูปไป Facebook ไม่สำเร็จ ' + String(d.error?.message || '').slice(0, 120)); e.rejected = true; throw e; }
      form.set(`attached_media[${[...form.keys()].length - 1}]`, JSON.stringify({ media_fbid: d.id }));
    }
    if ([...form.keys()].length < 2) { const e = new Fail(502, 'Facebook อ่านรูปจากเว็บไม่ได้'); e.rejected = true; throw e; }
  } else if (imageBytes) {
    form = new FormData();
    form.set('caption', text);
    form.set('source', new Blob([imageBytes], { type: 'image/jpeg' }), 'product.jpg');
  } else form = new URLSearchParams(photo ? { url: imageUrl, caption: text } : { message: text });
  let res, data = {}, cause = '';
  try {
    res = await fetch(`https://graph.facebook.com/${env.FB_API_VERSION}/${pageId}/${photo ? 'photos' : 'feed'}`, {
      method: 'POST', signal: AbortSignal.timeout(30000),
      headers: { authorization: 'Bearer ' + token }, body: form });
    data = await res.json();
    await keep(env, res.headers).catch(console.error);
  } catch (e) { console.error(e); cause = e?.name === 'TimeoutError' ? 'timeout' : 'เชื่อมต่อ Facebook ไม่ได้: ' + String(e?.message || e?.name || 'unknown').slice(0, 80); }
  const id = data.post_id || data.id;
  if (!res?.ok || !id) {
    const reason = data.error?.message ? ': ' + String(data.error.message).slice(0, 120) : '';
    const e = new Fail(502, res
      ? `โพสต์ Facebook ไม่สำเร็จ (สถานะ ${res.status}${data.error?.code ? ', รหัส ' + data.error.code : ''}${reason}) ตรวจสิทธิ์และ Token ของเพจ`
      : `โพสต์ Facebook ไม่ได้คำตอบกลับ (${cause || 'timeout'}) อาจโพสต์ไปแล้ว ตรวจที่เพจก่อนกดโพสต์ซ้ำ`);
    e.rejected = !!res && res.status >= 400 && res.status < 500; // definitely not posted
    throw e;
  }
  return { id, url: 'https://www.facebook.com/' + id };
}

// Meta reports how close the app/Page is to its hourly limit in response headers (percent of allowance, 100 = throttled).
// The numbers are only sent once enough calls were made, so a missing header is normal.
const KEYS = ['call_count', 'total_time', 'total_cputime'];
const part = o => o && typeof o === 'object' ? Object.fromEntries(KEYS.map(k => [k, Math.min(999, Math.max(0, Number(o[k]) || 0))])) : null;
export function usageFrom(headers) {
  const read = n => { try { const v = JSON.parse(headers.get(n) || ''); return v && typeof v === 'object' ? v : null; } catch { return null; } };
  const buc = read('x-business-use-case-usage');
  const first = buc ? Object.values(buc).flat().find(x => x && typeof x === 'object') : null;
  const out = { app: part(read('x-app-usage')), page: part(read('x-page-usage')), buc: part(first) };
  if (out.buc) { out.buc.type = String(first.type || '').slice(0, 30); out.buc.wait = Number(first.estimated_time_to_regain_access) || 0; }
  return out;
}
async function keep(env, headers) {
  const got = usageFrom(headers);
  if (!got.app && !got.page && !got.buc) return;
  await ensure(env.DB);
  let old = {}; try { old = JSON.parse(await getSetting(env.DB, 'fb_usage')) || {}; } catch { /* start fresh */ }
  await setSetting(env.DB, 'fb_usage', JSON.stringify({ ...old, ...Object.fromEntries(Object.entries(got).filter(([, v]) => v)), at: Date.now() }));
}
export async function savedUsage(db) {
  await ensure(db);
  try { return JSON.parse(await getSetting(db, 'fb_usage')) || null; } catch { return null; }
}
// One small read-only call with the Page token, only to get the usage headers.
export async function checkUsage(env) {
  if (!fbReady(env)) throw new Fail(503, 'ยังไม่ได้เชื่อมต่อเพจ');
  const token = String(env.FB_PAGE_TOKEN).trim(), pageId = String(env.FB_PAGE_ID).trim();
  if (!/^[\x21-\x7E]+$/.test(token) || !/^\d+$/.test(pageId)) throw new Fail(503, 'Page ID หรือ Token ไม่ถูกต้อง');
  let res;
  try { res = await fetch(`https://graph.facebook.com/${env.FB_API_VERSION}/${pageId}?fields=id`, { signal: AbortSignal.timeout(15000), headers: { authorization: 'Bearer ' + token } }); }
  catch (e) { console.error(e); throw new Fail(502, 'เชื่อมต่อ Facebook ไม่ได้'); }
  await keep(env, res.headers).catch(console.error);
  if (!res.ok) throw new Fail(502, 'Facebook ตอบกลับสถานะ ' + res.status + ' ตรวจ Token ของเพจ');
  return await savedUsage(env.DB);
}
