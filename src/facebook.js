// Posts to a Facebook Page through the Graph API. Page token stays in a secret and is sent in a header.
import { Fail } from './fail.js';

export const fbReady = env => !!(env.FB_PAGE_ID && env.FB_PAGE_TOKEN);

export async function postToFacebook(env, { text, imageUrl }) {
  if (!fbReady(env)) throw new Fail(503, 'ยังไม่ได้ตั้งค่า FB_PAGE_ID และ FB_PAGE_TOKEN');
  const photo = !!imageUrl;
  const form = new URLSearchParams(photo ? { url: imageUrl, caption: text } : { message: text });
  let res, data = {};
  try {
    res = await fetch(`https://graph.facebook.com/${env.FB_API_VERSION}/${env.FB_PAGE_ID}/${photo ? 'photos' : 'feed'}`, {
      method: 'POST', signal: AbortSignal.timeout(30000),
      headers: { authorization: 'Bearer ' + env.FB_PAGE_TOKEN }, body: form });
    data = await res.json();
  } catch (e) { console.error(e); }
  const id = data.post_id || data.id;
  if (!res?.ok || !id) {
    const e = new Fail(502, `โพสต์ Facebook ไม่สำเร็จ (สถานะ ${res?.status ?? 'timeout'}${data.error?.code ? ', รหัส ' + data.error.code : ''}) ตรวจสิทธิ์และ Token ของเพจ`);
    e.rejected = !!res && res.status >= 400 && res.status < 500; // definitely not posted
    throw e;
  }
  return { id, url: 'https://www.facebook.com/' + id };
}
