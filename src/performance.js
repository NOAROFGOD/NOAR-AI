// Performance learning. Numbers come only from the Facebook Graph API or from the owner. A missing number is NULL, shown as "no data", never 0 and never a guess.
import { Fail } from './fail.js';
import { fbReady } from './facebook.js';
import { ensureMarketing } from './mktdb.js';
import { ensure } from './store.js';

export const MIN_GROUP = 3;      // posts a group needs before it may influence anything
export const MIN_MIX_GROUP = 5;  // posts a bucket needs before its share may move
export const MIN_MIX_TOTAL = 20; // measured posts needed before the content mix adapts
export const BASE_MIX = { educational: 40, discovery: 30, review: 20, sales: 10 };
export const DIMENSIONS = ['bucket', 'angle', 'hook_type', 'cta_type', 'category', 'visual_style', 'image_source'];
const RATE_LIMIT_CODES = [4, 17, 32, 613];

const graph = async (env, path) => {
  const res = await fetch(`https://graph.facebook.com/${env.FB_API_VERSION}/${path}`, { headers: { authorization: 'Bearer ' + String(env.FB_PAGE_TOKEN).trim() }, signal: AbortSignal.timeout(15000) });
  return { ok: res.ok, data: await res.json().catch(() => ({})) };
};
const errText = d => String(d?.error?.message || 'ไม่ทราบสาเหตุ').slice(0, 80);
const count = v => Number.isFinite(Number(v)) && v !== null && v !== '' && Number(v) >= 0 ? Math.round(Number(v)) : null;

// Metric names follow Meta's current Page Insights (post_impressions* were retired; post_media_view* replace them).
// Every metric is requested on its own, so one that is retired or not permitted only leaves its own field empty.
export async function fetchPostMetrics(env, postId) {
  if (!/^\d+(_\d+)?$/.test(postId)) throw new Fail(400, 'รหัสโพสต์ไม่ถูกต้อง');
  const out = { reach: null, views: null, reactions: null, comments: null, shares: null, link_clicks: null }, errors = [];
  let limited = false;
  const note = (label, r) => { errors.push(`${label}: ${errText(r.data)}`); if (RATE_LIMIT_CODES.includes(r.data?.error?.code)) limited = true; };
  const post = await graph(env, `${postId}?fields=reactions.summary(true).limit(0),comments.summary(true).limit(0),shares`);
  if (post.ok) {
    out.reactions = count(post.data.reactions?.summary?.total_count);
    out.comments = count(post.data.comments?.summary?.total_count);
    out.shares = count(post.data.shares?.count ?? 0); // Graph omits "shares" when nobody shared
  } else note('post', post);
  for (const [metric, field] of [['post_media_view', 'views'], ['post_total_media_view_unique', 'reach'], ['post_clicks_by_type', 'link_clicks']]) {
    if (limited) break;
    const r = await graph(env, `${postId}/insights?metric=${metric}`);
    const value = r.data?.data?.[0]?.values?.[0]?.value;
    if (!r.ok || value == null) { if (!r.ok) note(metric, r); continue; }
    // breakdowns list only non-zero keys, so a successful call without "link clicks" means none
    out[field] = field === 'link_clicks' ? count(typeof value === 'object' ? value['link clicks'] ?? 0 : null) : count(value);
  }
  return { metrics: out, errors, limited };
}

const COLS = ['reach', 'views', 'reactions', 'comments', 'shares', 'saves', 'link_clicks', 'conversions', 'sales'];
async function upsert(db, draftId, values, source, errors = '') {
  await ensureMarketing(db);
  const have = await db.prepare('SELECT source FROM post_metrics WHERE draft_id=?').bind(draftId).first();
  const src = have && have.source !== source ? 'mixed' : source;
  // a new value replaces the old one; a missing value never erases what is already known
  await db.prepare(`INSERT INTO post_metrics(draft_id,source,synced_at,${COLS.join(',')},errors) VALUES(?,?,CURRENT_TIMESTAMP,${COLS.map(() => '?').join(',')},?)
    ON CONFLICT(draft_id) DO UPDATE SET source=excluded.source, synced_at=CURRENT_TIMESTAMP, errors=excluded.errors, ${COLS.map(c => `${c}=COALESCE(excluded.${c}, ${c})`).join(', ')}`)
    .bind(draftId, src, ...COLS.map(c => values[c] ?? null), String(errors).slice(0, 300)).run();
}

// Pulls numbers for recently published posts, a few per cron run, each at most every 12 hours, for 14 days after publishing.
export async function syncMetrics(env, { limit = 5 } = {}) {
  if (!fbReady(env)) return { skipped: 'no_facebook' };
  const token = String(env.FB_PAGE_TOKEN).trim();
  if (!/^[\x21-\x7E]+$/.test(token)) return { skipped: 'bad_token' };
  const db = env.DB;
  await ensureMarketing(db);
  const rows = (await db.prepare(`SELECT d.id, d.post_url FROM drafts d LEFT JOIN post_metrics m ON m.draft_id=d.id
    WHERE d.status='published' AND d.post_url LIKE 'https://www.facebook.com/%' AND d.published_at > datetime('now','-14 days') AND d.published_at < datetime('now','-3 hours')
      AND (m.draft_id IS NULL OR m.synced_at < datetime('now','-12 hours')) ORDER BY COALESCE(m.synced_at,''), d.id LIMIT ?`).bind(limit).all()).results;
  let done = 0, failed = 0;
  for (const d of rows) {
    try {
      const r = await fetchPostMetrics(env, d.post_url.replace('https://www.facebook.com/', ''));
      await upsert(db, d.id, r.metrics, 'facebook', r.errors.join(' | '));
      done++;
      if (r.limited) return { synced: done, failed, stopped: 'rate_limited' };
    } catch (e) { if (!(e instanceof Fail)) console.error(e); failed++; }
  }
  return { synced: done, failed };
}

// Owner-entered numbers (saves, conversions and sales are not available from the Graph API). Only the fields sent are changed.
export async function saveManual(db, b) {
  await ensureMarketing(db);
  const d = await db.prepare("SELECT id FROM drafts WHERE id=? AND status='published'").bind(b.draft_id ?? null).first();
  if (!d) throw new Fail(404, 'ไม่พบโพสต์ที่เผยแพร่แล้ว');
  const values = {};
  for (const c of COLS) {
    if (b[c] === '' || b[c] == null) continue;
    const n = Number(b[c]);
    if (!(n >= 0 && n <= 1e9)) throw new Fail(400, 'ตัวเลขไม่ถูกต้อง');
    values[c] = c === 'sales' ? n : Math.round(n);
  }
  if (!Object.keys(values).length) throw new Fail(400, 'ใส่ตัวเลขอย่างน้อยหนึ่งช่อง');
  await upsert(db, d.id, values, 'manual', '');
  return { ok: true };
}

// ---- analysis ----
const sum = a => a.reduce((x, y) => x + y, 0);
const avg = a => a.length ? Math.round(sum(a) / a.length) : null;
const share = (num, den) => den > 0 ? +(num / den).toFixed(4) : null;
const engagementOf = r => { const v = [r.reactions, r.comments, r.shares, r.saves].filter(x => x != null); return v.length ? sum(v) : null; };

export function aggregate(rows) {
  const eng = rows.filter(r => engagementOf(r) != null && r.views > 0), clk = rows.filter(r => r.link_clicks != null && r.views > 0);
  const n = rows.length;
  return {
    n, confidence: n < MIN_GROUP ? 'insufficient' : n < 10 ? 'low' : 'ok',
    avg_reach: avg(rows.filter(r => r.reach != null).map(r => r.reach)), avg_views: avg(rows.filter(r => r.views != null).map(r => r.views)),
    engagement_rate: share(sum(eng.map(engagementOf)), sum(eng.map(r => r.views))), n_engagement: eng.length,
    ctr: share(sum(clk.map(r => r.link_clicks)), sum(clk.map(r => r.views))), n_ctr: clk.length
  };
}
// Ordinal bonus 0..1 for groups with enough posts, ranked by CTR (or engagement rate when CTR is unknown). Fewer than two comparable groups: no bonus.
export function rankBonus(groups, min = MIN_GROUP) {
  const ok = Object.entries(groups).filter(([, g]) => g.n >= min);
  const metric = ok.filter(([, g]) => g.ctr != null).length >= 2 ? 'ctr' : ok.filter(([, g]) => g.engagement_rate != null).length >= 2 ? 'engagement_rate' : null;
  if (!metric) return { metric: null, bonus: {} };
  const ranked = ok.filter(([, g]) => g[metric] != null).sort((a, b) => b[1][metric] - a[1][metric]);
  return { metric, bonus: Object.fromEntries(ranked.map(([k], i) => [k, +(1 - i / (ranked.length - 1)).toFixed(3)])) };
}

async function measured(db) {
  await ensureMarketing(db);
  return (await db.prepare(`SELECT h.draft_id, h.product_id, h.category, h.bucket, h.angle, h.hook_type, h.cta_type, h.visual_style, h.image_source, p.name,
      m.reach, m.views, m.reactions, m.comments, m.shares, m.saves, m.link_clicks, m.conversions, m.sales
    FROM content_history h JOIN post_metrics m ON m.draft_id=h.draft_id LEFT JOIN products p ON p.id=h.product_id
    WHERE COALESCE(m.reach, m.views, m.reactions, m.comments, m.shares, m.saves, m.link_clicks) IS NOT NULL ORDER BY h.draft_id`).all()).results;
}
const groupBy = (rows, dim) => {
  const by = {};
  for (const r of rows) if (r[dim] && r[dim] !== 'owner') (by[r[dim]] ||= []).push(r);
  return Object.fromEntries(Object.entries(by).map(([k, v]) => [k, aggregate(v)]));
};

// Content-mix shares. The base 40/30/20/10 moves by at most 10 points, only once there is enough measured data, and "sales" never exceeds 20.
export function mixFrom(buckets, total) {
  const rank = rankBonus(buckets, MIN_MIX_GROUP), keys = Object.keys(rank.bonus);
  if (total < MIN_MIX_TOTAL || keys.length < 2) return { target: { ...BASE_MIX }, adapted: false, reason: total < MIN_MIX_TOTAL ? `ข้อมูลยังน้อย (${total}/${MIN_MIX_TOTAL} โพสต์ที่มีตัวเลข) ใช้สัดส่วนเริ่มต้น` : 'ยังเปรียบเทียบประเภทคอนเทนต์ไม่ได้ ใช้สัดส่วนเริ่มต้น' };
  const adj = { ...BASE_MIX };
  for (const k of keys) if (k in adj) adj[k] = Math.min(k === 'sales' ? 20 : 50, Math.max(5, adj[k] + (rank.bonus[k] - 0.5) * 20));
  const t = sum(Object.values(adj));
  return { target: Object.fromEntries(Object.entries(adj).map(([k, v]) => [k, +(v * 100 / t).toFixed(1)])), adapted: true, reason: `ปรับตาม ${rank.metric === 'ctr' ? 'CTR' : 'อัตรา Engagement'} จริงของ ${total} โพสต์` };
}

// What the strategy may use: per-dimension bonuses and the mix. Empty when nothing has been measured.
export async function learn(db) {
  const rows = await measured(db);
  const bonus = {};
  for (const dim of ['angle', 'hook_type', 'cta_type']) bonus[dim] = rankBonus(groupBy(rows, dim)).bonus;
  return { measured: rows.length, bonus, mix: mixFrom(groupBy(rows, 'bucket'), rows.length) };
}

export async function insights(db) {
  const rows = await measured(db);
  const published = (await db.prepare("SELECT count(*) AS n FROM drafts WHERE status='published'").first()).n;
  const groups = {};
  for (const dim of DIMENSIONS) {
    const g = groupBy(rows, dim), r = rankBonus(g);
    groups[dim] = { metric: r.metric, items: Object.entries(g).map(([key, v]) => ({ key, ...v })).sort((a, b) => b.n - a.n) };
  }
  return {
    published_posts: published, measured_posts: rows.length,
    status: rows.length ? 'ok' : 'no_data',
    message: rows.length ? undefined : 'ยังไม่มีข้อมูลผลลัพธ์ ระบบจะดึงจาก Facebook อัตโนมัติหลังโพสต์ และต้องให้สิทธิ์ read_insights หรือกรอกตัวเลขเอง ระบบไม่เดาตัวเลข',
    definitions: { ctr: 'link_clicks ÷ views (ต้องมีทั้งสองค่า)', engagement_rate: '(reactions + comments + shares + saves ที่ทราบ) ÷ views', confidence: `insufficient ถ้าน้อยกว่า ${MIN_GROUP} โพสต์, low ถ้าน้อยกว่า 10` },
    groups,
    // clicks without a sale count only where the owner typed conversions = 0 or sales = 0
    clicked_not_sold: rows.filter(r => r.link_clicks > 0 && (r.conversions === 0 || r.sales === 0)).map(r => ({ draft_id: r.draft_id, product: r.name, link_clicks: r.link_clicks })),
    mix: mixFrom(groupBy(rows, 'bucket'), rows.length),
    unavailable: ['ผู้ติดตามที่เพิ่มต่อโพสต์ (Facebook ไม่ให้รายโพสต์)', 'การคลิกลิงก์ Affiliate ที่ Shopee และยอดขายต่อโพสต์ (กรอกเองที่ POST /api/marketing/metrics)']
  };
}

// ---- per-post ranking (Analysis tab) ----
// Every published post with the numbers we have. A number we do not have stays null ("no data"), never 0.
// Posts are ranked by views; posts without a views figure come last and get no rank. The dashboard's "clear" button does not hide posts here.
export async function ranking(db) {
  await ensure(db);
  await ensureMarketing(db);
  const rows = (await db.prepare(`SELECT d.id AS draft_id, p.id AS product_id, p.name, p.image_url, d.post_url, d.published_at,
      (SELECT id FROM product_photos WHERE product_id=p.id ORDER BY id DESC LIMIT 1) AS photo_id,
      EXISTS(SELECT 1 FROM product_images WHERE product_id=p.id) AS has_pic,
      m.reach, m.views, m.reactions, m.comments, m.shares, m.saves, m.link_clicks, m.conversions, m.sales, m.source, m.synced_at
    FROM drafts d JOIN products p ON p.id=d.product_id LEFT JOIN post_metrics m ON m.draft_id=d.id
    WHERE d.status='published'
    ORDER BY CASE WHEN m.views IS NULL THEN 1 ELSE 0 END, m.views DESC, d.published_at DESC, d.id DESC LIMIT 200`).all()).results;
  const posts = rows.map(({ photo_id, has_pic, image_url, ...r }) => {
    const engagement = engagementOf(r);
    return { ...r, image: photo_id ? '/api/photo/' + photo_id : image_url || (has_pic ? '/api/img/' + r.product_id : null),
      engagement, engagement_rate: r.views > 0 && engagement != null ? share(engagement, r.views) : null, ctr: r.views > 0 && r.link_clicks != null ? share(r.link_clicks, r.views) : null };
  });
  let rank = 0;
  for (const r of posts) r.rank = r.views != null ? ++rank : null;
  const seen = posts.filter(r => r.views != null);
  return {
    total_posts: posts.length, measured_posts: seen.length,
    total_views: seen.length ? sum(seen.map(r => r.views)) : null, avg_views: avg(seen.map(r => r.views)),
    total_clicks: posts.some(r => r.link_clicks != null) ? sum(posts.map(r => r.link_clicks ?? 0)) : null,
    posts
  };
}
