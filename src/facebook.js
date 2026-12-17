// Posts to a Facebook Page through the Graph API. Page token stays in a secret and is sent in a header.
import { Fail } from './fail.js';

export const fbReady = env => !!(String(env.FB_PAGE_ID || '').trim() && String(env.FB_PAGE_TOKEN || '').trim());

export async function postToFacebook(env, { text, imageUrl, imageBytes }) {
  if (!fbReady(env)) throw new Fail(503, 'ยังไม่ได้ตั้งค่า FB_PAGE_ID และ FB_PAGE_TOKEN');
  const pageId = String(env.FB_PAGE_ID).trim(), token = String(env.FB_PAGE_TOKEN).trim();
  // a token with a space, a line break or non-English text is rejected by fetch before anything is sent, so nothing was posted
  if (!/^[\x21-\x7E]+$/.test(token)) throw new Fail(503, 'FB_PAGE_TOKEN มีตัวอักษรที่ใช้ไม่ได้ (ช่องว่าง ขึ้นบรรทัดใหม่ หรือภาษาไทย) ยังไม่ได้โพสต์ ให้ตั้ง secret ใหม่ด้วย wrangler secret put FB_PAGE_TOKEN แล้ววาง Page Access Token อย่างเดียว');
  if (!/^\d+$/.test(pageId)) throw new Fail(503, 'FB_PAGE_ID ต้องเป็นตัวเลขล้วน ตรวจค่าใน wrangler.toml');
  const photo = !!(imageUrl || imageBytes);
  let form;
  if (imageBytes) {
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
