// Affiliate links and post manager. Facebook Page posting is optional (needs FB_PAGE_ID + FB_PAGE_TOKEN); Shopee is not connected.
import { Fail } from './fail.js';
import { checkClaims } from './claims.js';
import { postToFacebook, fbReady } from './facebook.js';

const SOURCES = ['shopee', 'lazada', 'tiktok', 'other'];
function https(v) {
  const s = String(v || '').trim();
  try { if (s.length <= 2000 && new URL(s).protocol === 'https:') return s; } catch { /* below */ }
  throw new Fail(400, 'ลิงก์ต้องขึ้นต้นด้วย https://');
}

// Posts one draft to the Page after the same checks as the preview. Risky wording blocks unless force:true.
export async function publishFacebook(env, db, id, b) {
  const d = await db.prepare('SELECT d.*, p.name, p.price, p.facts, l.url, l.active FROM drafts d JOIN products p ON p.id=d.product_id LEFT JOIN affiliate_links l ON l.id=d.link_id WHERE d.id=?').bind(id).first();
  if (!d) throw new Fail(404, 'ไม่พบโพสต์');
  if (d.status === 'published') throw new Fail(409, 'โพสต์นี้เผยแพร่แล้ว');
  const text = d.url && !d.caption.includes(d.url) ? `${d.caption}\n\n${d.url}` : d.caption;
  if (!/https:\/\/\S+/.test(text)) throw new Fail(400, 'โพสต์ยังไม่มีลิงก์ Affiliate');
  if (d.url && !d.active) throw new Fail(400, 'ลิงก์ที่เลือกถูกปิดใช้แล้ว');
  const warnings = checkClaims(d.caption, [d.name, d.price, d.facts].join(' '));
  if (warnings.length && b.force !== true) throw new Fail(409, 'ตรวจพบข้อความเสี่ยง แก้แคปชันก่อน หรือส่ง force:true: ' + warnings.join(' | '));
  const post = await postToFacebook(env, { text: b.note ? `${text}\n\n${b.note}` : text, images: Array.isArray(b.images) ? b.images : null, imageBytes: b.image_bytes instanceof Uint8Array ? b.image_bytes : null, imageUrl: b.image_url ? https(b.image_url) : null });
  await db.prepare("UPDATE drafts SET status='published', caption=?, post_url=?, published_at=CURRENT_TIMESTAMP WHERE id=?").bind(text, post.url, id).run();
  return { post_url: post.url };
}

export async function posts(db, m, res, id, action, body, env = {}) {
  if (res === 'integrations' && m === 'GET') return [{ shopee: 'not_connected', facebook: fbReady(env) ? 'connected' : 'not_connected' }];
  if (res === 'links') {
    if (m === 'GET' && !id) return [(await db.prepare('SELECT * FROM affiliate_links ORDER BY id DESC').all()).results];
    if (m === 'POST' && !id) {
      const b = await body();
      if (!await db.prepare('SELECT 1 FROM products WHERE id=?').bind(b.product_id ?? null).first()) throw new Fail(404, 'ไม่พบสินค้า');
      if (!SOURCES.includes(b.source)) throw new Fail(400, 'แหล่งที่มาไม่ถูกต้อง');
      await db.prepare('INSERT INTO affiliate_links(product_id,url,source,campaign) VALUES(?,?,?,?)')
        .bind(b.product_id, https(b.url), b.source, String(b.campaign || '').trim().slice(0, 60)).run();
      return [{ ok: true }, 201];
    }
    // links are deactivated, never deleted, so history stays intact
    if (m === 'DELETE' && id) { await db.prepare('UPDATE affiliate_links SET active=0 WHERE id=?').bind(id).run(); return [{ ok: true }]; }
  }
  if (res === 'drafts' && id) {
    const d = await db.prepare('SELECT d.*, p.name, p.price, p.facts, l.url, l.active FROM drafts d JOIN products p ON p.id=d.product_id LEFT JOIN affiliate_links l ON l.id=d.link_id WHERE d.id=?').bind(id).first();
    if (!d) throw new Fail(404, 'ไม่พบโพสต์');
    if (m === 'DELETE') { await db.prepare('DELETE FROM drafts WHERE id=?').bind(id).run(); return [{ ok: true }]; }
    if (d.status === 'published') throw new Fail(409, 'โพสต์นี้เผยแพร่แล้ว แก้ไม่ได้');
    if (m === 'PATCH') {
      const b = await body();
      const caption = 'caption' in b ? String(b.caption || '').trim().slice(0, 5000) : d.caption;
      if (!caption) throw new Fail(400, 'แคปชันว่าง');
      const link = 'link_id' in b ? (b.link_id || null) : d.link_id;
      if (link && !await db.prepare('SELECT 1 FROM affiliate_links WHERE id=? AND product_id=? AND active=1').bind(link, d.product_id).first())
        throw new Fail(400, 'ลิงก์นี้ใช้กับสินค้านี้ไม่ได้');
      await db.prepare('UPDATE drafts SET caption=?, link_id=? WHERE id=?').bind(caption, link, id).run();
      return [{ ok: true }];
    }
    const text = d.url && !d.caption.includes(d.url) ? `${d.caption}\n\n${d.url}` : d.caption;
    if (m === 'GET' && action === 'preview') {
      const warnings = checkClaims(d.caption, [d.name, d.price, d.facts].join(' '));
      if (!d.url) warnings.push('ยังไม่ได้เลือกลิงก์ Affiliate');
      else if (!d.active) warnings.push('ลิงก์ที่เลือกถูกปิดใช้แล้ว');
      return [{ text, warnings }];
    }
    if (m === 'POST' && action === 'facebook') {
      const b = await body();
      if (b.confirm !== true) throw new Fail(400, 'ต้องยืนยันก่อนโพสต์');
      return [await publishFacebook(env, db, id, b)];
    }
    if (m === 'POST' && action === 'published') {
      const b = await body();
      if (b.confirm !== true) throw new Fail(400, 'ต้องยืนยันว่าโพสต์เองแล้ว');
      await db.prepare("UPDATE drafts SET status='published', caption=?, post_url=?, published_at=CURRENT_TIMESTAMP WHERE id=?")
        .bind(text, b.post_url ? https(b.post_url) : null, id).run();
      return [{ ok: true }];
    }
  }
  return null;
}
