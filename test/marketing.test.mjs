import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import worker from '../src/worker.js';
import { checkClaims } from '../src/claims.js';
import { similarity, lint, capEmoji, emojiCount } from '../src/diversity.js';
import { groundBrief, fallbackBrief, chooseStrategy, composeCaption, recordPost, getBrief, DISCLOSURE, BUCKETS } from '../src/marketing.js';
import { aggregate, rankBonus, mixFrom, learn, insights, syncMetrics, saveManual, ranking, BASE_MIX } from '../src/performance.js';
import { planVisual } from '../src/visual.js';
import { tick } from '../src/autopilot.js';
import { ensureMarketing } from '../src/mktdb.js';

function env(extra) {
  const s = new DatabaseSync(':memory:');
  s.exec('PRAGMA foreign_keys=ON;');
  for (const f of readdirSync(new URL('../migrations/', import.meta.url)).sort()) s.exec(readFileSync(new URL(`../migrations/${f}`, import.meta.url), 'utf8'));
  const wrap = (q, a = []) => ({ bind: (...x) => wrap(q, x), run: async () => s.prepare(q).run(...a), first: async () => s.prepare(q).get(...a), all: async () => ({ results: s.prepare(q).all(...a) }) });
  const bridge = { run: async (_m, req) => { const r = await fetch('https://ai.test/run', { method: 'POST', body: JSON.stringify(req) }); if (!r.ok) throw new Error('ai ' + r.status); return r.json(); } };
  return { ADMIN_TOKEN: 't', AI_MODEL: 'm', DB: { prepare: wrap }, AI: bridge, ...extra };
}
const call = (e, path, method = 'GET', body) => worker.fetch(new Request('https://a/api/' + path, { method, headers: { authorization: 'Bearer t' }, body: body && JSON.stringify(body) }), e);
const reply = c => Response.json({ choices: [{ message: { content: c } }] });
const FACTS = 'พัดลมพกพา ชาร์จผ่าน USB ได้ น้ำหนักเบา มีให้เลือกหลายสี';
const addProduct = (e, n = 1, extra = {}) => call(e, 'products', 'POST', { name: 'พัดลมพกพา รุ่น' + n, price: 199, facts: FACTS, category: 'เครื่องใช้ในบ้าน', affiliate_url: 'https://s.example/' + n, ...extra });
const getP = (e, id = 1) => e.DB.prepare('SELECT * FROM products WHERE id=?').bind(id).first();

// A scripted AI: answers by the TASK marker in the system prompt. `st.writes` is a queue of {hook, body}.
function mockAI(t, st = {}) {
  st.calls = []; st.writes ||= [];
  t.mock.method(globalThis, 'fetch', async (url, init) => {
    const u = String(url);
    if (u.startsWith('https://graph.facebook.com/')) { st.fb = (st.fb || 0) + 1; st.posted = [...(st.posted || []), u]; return Response.json({ id: '1_' + st.fb }); }
    const sys = JSON.parse(init.body).messages[0].content, tag = sys.slice(0, 10);
    st.calls.push(tag);
    if (sys.startsWith('TASK:BRIEF')) return reply(st.brief ?? JSON.stringify({ product_type: 'พัดลมพกพา', audience: ['คนที่เดินทางบ่อย'], problems: ['อากาศร้อนระหว่างวัน'],
      benefits: [{ text: 'ชาร์จผ่าน USB ได้', evidence: 'ชาร์จผ่าน USB' }, { text: 'น้ำหนักเบา', evidence: 'น้ำหนักเบา' }, { text: 'กันน้ำได้', evidence: 'กันน้ำ' }], usage_context: ['ระหว่างเดินทาง'], limitations: [], appeal: 'พกง่าย' }));
    if (sys.startsWith('TASK:WRITE')) return reply(st.writes.length > 1 ? JSON.stringify(st.writes.shift()) : JSON.stringify(st.writes[0] ?? { hook: 'อากาศร้อนจนหงุดหงิดไหม ✨', body: 'พัดลมพกพารุ่นนี้ชาร์จผ่าน USB ได้ และน้ำหนักเบา พกใส่กระเป๋าได้สบาย 🌿\n\nเหมาะกับคนที่เดินทางบ่อย' }));
    if (sys.includes('แฮชแท็ก')) return reply(JSON.stringify({ tags: ['พัดลมพกพา'] }));
    return reply('แคปชันสำรองจากตัวเขียนเดิม');
  });
  return st;
}

// ---------- diversity ----------
test('diversity: reworded copies still look similar, different content does not, banned wording is caught', () => {
  assert.ok(similarity('เคยเจอปัญหาเก็บของไม่พอไหม', 'เคยเจอปัญหาเก็บของไม่พอไหม?') > 0.9);
  assert.ok(similarity('พัดลมพกพาเบาๆ ชาร์จ USB', 'ชั้นวางของในครัว') < 0.1);
  assert.equal(lint('ห้ามพลาด').length, 1);
  assert.equal(lint('ถูกที่สุด รีบสั่ง วันนี้เท่านั้น ซื้อเลย').length, 4);
  assert.deepEqual(lint('เช็กราคาปัจจุบันก่อนตัดสินใจ'), []);
  assert.equal(emojiCount(capEmoji('a✨b🔥c💡d🌿e', 2)), 2);
});

// ---------- product intelligence ----------
test('brief: benefits without a quote from the product data are dropped', () => {
  const p = { name: 'พัดลมพกพา', facts: FACTS };
  const b = groundBrief({ benefits: [{ text: 'ชาร์จ USB', evidence: 'ชาร์จผ่าน USB' }, { text: 'กันน้ำ', evidence: 'กันน้ำได้' }, { text: 'ไม่มีหลักฐาน' }], limitations: [{ text: 'x', evidence: 'ไม่มีในข้อมูล' }], audience: ['คนเดินทาง'] }, p);
  assert.deepEqual(b.benefits.map(x => x.text), ['ชาร์จ USB']);
  assert.deepEqual([b.limitations.length, b.data_quality, b.audience.length], [0, 'thin', 1]);
  assert.equal(fallbackBrief({ facts: 'x' }).data_quality, 'thin');
  assert.equal(fallbackBrief({ facts: FACTS + '\nมีสายคล้องมือ' }).benefits.length >= 1, true);
});

test('brief: cached per product and rebuilt when the facts change; AI failure leaves a facts-only brief', async t => {
  const e = env(); const st = mockAI(t); await addProduct(e);
  const chat = async (en, sys, input) => (await en.AI.run('m', { messages: [{ role: 'system', content: sys }, { role: 'user', content: JSON.stringify(input) }] })).choices[0].message.content;
  await ensureMarketing(e.DB);
  const b1 = await getBrief(e, chat, await getP(e));
  assert.deepEqual(b1.benefits.map(x => x.text), ['ชาร์จผ่าน USB ได้', 'น้ำหนักเบา']); // "กันน้ำ" has no evidence in the facts
  await getBrief(e, chat, await getP(e));
  assert.equal(st.calls.filter(c => c === 'TASK:BRIEF').length, 1);
  await call(e, 'products/1', 'PATCH', { price: 150 });
  await getBrief(e, chat, await getP(e));
  assert.equal(st.calls.filter(c => c === 'TASK:BRIEF').length, 2);
});

// ---------- strategy ----------
const rich = { data_quality: 'rich', benefits: [{ text: 'a' }], product_type: '' };
const h = (bucket, angle, hook_type = 'question', cta_type = 'details', hook = '', cta = '') => ({ bucket, angle, hook_type, cta_type, hook, cta });

test('strategy: follows the 40/30/20/10 mix, never repeats the last angle, respects data limits', () => {
  const p = { name: 'ของ', price: 100, facts: 'ชาร์จผ่าน USB' };
  // empty history: the biggest share (educational) goes first
  assert.equal(chooseStrategy(p, rich, { hist: [], siblings: [] }).bucket, 'educational');
  // educational is already over-represented, so discovery is next
  const hist = [h('educational', 'problem_solution'), h('educational', 'curiosity'), h('educational', 'problem_solution'), h('educational', 'problem_solution')];
  assert.equal(chooseStrategy(p, rich, { hist, siblings: [] }).bucket, 'discovery');
  // same bucket, the angle used last is not chosen again
  const again = chooseStrategy(p, rich, { hist: [h('educational', 'problem_solution')], siblings: [] });
  assert.notEqual(again.angle, 'problem_solution');
  // comparison needs a real second product; without one it is never picked
  for (let r = 0; r < 12; r++) assert.notEqual(chooseStrategy(p, rich, { hist: [], siblings: [], rank: r }).angle, 'comparison');
  assert.ok(Array.from({ length: 12 }, (_, r) => chooseStrategy(p, rich, { hist: [], siblings: [{ name: 'อื่น' }], rank: r }).angle).includes('comparison'));
  // thin data: no review or direct-sales posts
  const thin = { data_quality: 'thin', benefits: [], product_type: '' };
  for (let r = 0; r < 12; r++) assert.ok(['educational', 'discovery'].includes(chooseStrategy(p, thin, { hist: [], siblings: [], rank: r }).bucket));
  // every bucket has angles, so the pairs list is never empty
  assert.ok(Object.values(BUCKETS).every(b => b.angles.length));
});

test('strategy: CTA type follows the product data, and a phrase is not reused straight away', () => {
  const none = { name: 'ของ', price: null, facts: 'น้ำหนักเบา' };
  for (let r = 0; r < 8; r++) { const s = chooseStrategy(none, rich, { hist: [], siblings: [], rank: r }); assert.ok(!['price', 'options'].includes(s.cta_type), s.cta_type); }
  const sized = { name: 'ของ', price: 100, facts: 'มีหลายสีและหลายขนาด' };
  const types = new Set(Array.from({ length: 24 }, (_, r) => chooseStrategy(sized, rich, { hist: [], siblings: [], rank: r }).cta_type));
  assert.ok(types.has('options') || types.has('price'));
  const s1 = chooseStrategy(sized, rich, { hist: [], siblings: [] });
  const s2 = chooseStrategy(sized, rich, { hist: [h('educational', 'x', 'question', s1.cta_type, '', s1.cta)], siblings: [] });
  assert.notEqual(s2.cta, s1.cta);
});

// ---------- caption ----------
const chatOf = e => async (en, sys, input, extra) => (await en.AI.run('m', { ...extra, messages: [{ role: 'system', content: sys }, { role: 'user', content: JSON.stringify(input) }] })).choices[0].message.content;
const depsOf = e => ({ chat: chatOf(e), tags: async () => '#พัดลมพกพา #ของใช้ในบ้าน', legacy: async () => 'แคปชันสำรอง' });

test('compose: hook, story, reasoned CTA, link, disclosure and hashtags; passes the claim check', async t => {
  const e = env(); const st = mockAI(t); await addProduct(e);
  const out = await composeCaption(e, depsOf(e), { ...(await getP(e)) }, 'เป็นกันเอง');
  assert.equal(out.meta.fallback, false);
  const parts = out.text.split('\n\n');
  assert.equal(parts[0], 'อากาศร้อนจนหงุดหงิดไหม ✨');
  assert.ok(out.text.includes('https://s.example/1') && out.text.includes(DISCLOSURE) && out.text.trim().endsWith('#พัดลมพกพา #ของใช้ในบ้าน'));
  assert.ok(out.text.includes('👉 ' + out.meta.cta));
  assert.deepEqual(checkClaims(out.text, [FACTS, 'พัดลมพกพา รุ่น1', 199].join(' ')), []);
  assert.ok(emojiCount(out.text) <= 6 && emojiCount(out.text) >= 2);
  assert.ok(out.meta.visual.style && out.meta.visual.ai_angles.length);
  // a preview leaves nothing behind
  assert.equal((await e.DB.prepare('SELECT count(*) AS n FROM content_history').first()).n, 0);
  assert.ok(st.calls.includes('TASK:WRITE'));
});

test('compose: AI-written claims, fake urgency and a banned hook never reach the post', async t => {
  const e = env(); const st = mockAI(t); await addProduct(e);
  // 1st attempt invents a number and a "best" claim; 2nd attempt is clean
  st.writes = [{ hook: 'ห้ามพลาด!', body: 'พัดลมที่ดีที่สุด ลม 5 ระดับ รีบสั่ง' }, { hook: 'อากาศร้อนจนหงุดหงิดไหม', body: 'พัดลมพกพารุ่นนี้ชาร์จผ่าน USB ได้ และน้ำหนักเบา ✨' }];
  const out = await composeCaption(e, depsOf(e), await getP(e), 'เป็นกันเอง');
  assert.equal(out.meta.fallback, false);
  assert.ok(!/ห้ามพลาด|ที่สุด|รีบ| 5 /.test(out.text), out.text);
  assert.equal(st.calls.filter(c => c === 'TASK:WRITE').length, 2);
  // every attempt bad -> the original writer takes over and the history marks it
  st.writes = [{ hook: 'x', body: 'ถูกที่สุด ซื้อเลย' }];
  const fb = await composeCaption(e, depsOf(e), await getP(e), 'เป็นกันเอง');
  assert.deepEqual([fb.text, fb.meta.fallback], ['แคปชันสำรอง', true]);
  assert.ok(fb.meta.issues.length);
});

test('compose: AI returning garbage or failing falls back instead of stopping the post', async t => {
  const e = env(); await addProduct(e);
  t.mock.method(globalThis, 'fetch', async () => reply('ไม่ใช่ JSON'));
  const out = await composeCaption(e, depsOf(e), await getP(e), 'เป็นกันเอง');
  assert.deepEqual([out.meta.fallback, out.text], [true, 'แคปชันสำรอง']);
  const bare = { ...(await getP(e)), affiliate_url: null };
  await assert.rejects(() => composeCaption(e, depsOf(e), bare, 'x'), /ลิงก์ Affiliate/);
});

test('anti-repetition: the same hook or body as a recent post is rejected, a different one passes', async t => {
  const e = env(); const st = mockAI(t); await addProduct(e);
  const first = await composeCaption(e, depsOf(e), await getP(e), 'เป็นกันเอง');
  await call(e, 'products/1/drafts', 'POST', { caption: first.text });
  await recordPost(e, 1, await getP(e), first.meta, 'owner_photo');
  // the model sends the very same text again, then a new one
  st.writes = [{ hook: 'อากาศร้อนจนหงุดหงิดไหม ✨', body: 'พัดลมพกพารุ่นนี้ชาร์จผ่าน USB ได้ และน้ำหนักเบา พกใส่กระเป๋าได้สบาย 🌿\n\nเหมาะกับคนที่เดินทางบ่อย' },
    { hook: 'ลมเย็นๆ ติดตัวไปได้ทุกที่', body: 'ถ้าชอบเดินทางไกล ลองดูพัดลมที่เติมไฟทาง USB ได้ ตัวเล็กหยิบใส่กระเป๋าสะดวก ✨' }];
  const second = await composeCaption(e, depsOf(e), await getP(e), 'เป็นกันเอง');
  assert.equal(second.meta.fallback, false);
  assert.notEqual(second.meta.hook, first.meta.hook);
  assert.ok(similarity(second.meta.body, first.meta.body) < 0.4);
  assert.notEqual(second.meta.angle, first.meta.angle);
  // a weak hook with a good body: the hook is replaced by a vetted template, the body stays
  await recordPost(e, 1, await getP(e), { ...second.meta }, 'none').catch(() => {});
  st.writes = [{ hook: 'ห้ามพลาด', body: 'ผู้ที่พกของเยอะ จะชอบน้ำหนักที่เบา และการชาร์จผ่าน USB ได้ของพัดลมรุ่นนี้ 🌿' }];
  const third = await composeCaption(e, depsOf(e), await getP(e), 'เป็นกันเอง');
  assert.ok(!third.text.includes('ห้ามพลาด'));
  assert.equal(third.meta.fallback, false);
});

test('history: recorded only for a post that is really published, with the owner caption filed as owner', async t => {
  const e = env(); mockAI(t); await addProduct(e);
  const out = await composeCaption(e, depsOf(e), await getP(e), 'เป็นกันเอง');
  await call(e, 'products/1/drafts', 'POST', { caption: out.text });
  await recordPost(e, 1, await getP(e), out.meta, 'web_image');
  await call(e, 'products/1/drafts', 'POST', { caption: 'เขียนเอง' });
  await recordPost(e, 2, await getP(e), null, 'owner_photo');
  const rows = (await e.DB.prepare('SELECT * FROM content_history ORDER BY id').all()).results;
  assert.deepEqual(rows.map(r => [r.angle === 'owner', r.image_source]), [[false, 'web_image'], [true, 'owner_photo']]);
  assert.ok(rows[0].hook && rows[0].body && rows[0].cta);
});

// ---------- visual ----------
test('visual plan: style follows the angle, comparison needs evidence, real photos come first, text is short and from facts', () => {
  const p = { name: 'พัดลมพกพา Mini Fan รุ่นพิเศษสำหรับการเดินทางไกลมาก ๆ ๆ' }, brief = { benefits: [{ text: 'ชาร์จผ่าน USB ได้' }] };
  assert.equal(planVisual({ p, brief, angle: 'problem_solution' }).code, 'E');
  assert.equal(planVisual({ p, brief, angle: 'comparison', hasSibling: false }).style, 'detail');
  assert.equal(planVisual({ p, brief, angle: 'comparison', hasSibling: true }).style, 'comparison');
  assert.equal(planVisual({ p, brief: { benefits: [] }, angle: 'practical_review' }).style, 'hero');
  const own = planVisual({ p, brief, angle: 'desire', assets: { own: 2 } });
  assert.equal(own.shots[0].source, 'owner_photo');
  assert.equal(planVisual({ p, brief, angle: 'desire' }).shots[0].source, 'ai_illustration');
  assert.ok(Array.from(own.overlay.headline).length <= 28 && own.overlay.sub === 'ชาร์จผ่าน USB ได้');
  assert.ok(/No product, no logo, no text/.test(own.ai_prompt));
});

// ---------- performance ----------
const published = async (e, n, meta, metrics) => {
  await call(e, 'products/1/drafts', 'POST', { caption: 'c' + n });
  await e.DB.prepare("UPDATE drafts SET status='published', post_url=?, published_at=datetime('now','-1 day') WHERE id=?").bind('https://www.facebook.com/1_' + n, n).run();
  await recordPost(e, n, await getP(e), { category: 'x', bucket: 'educational', hook: 'h' + n, body: 'b' + n, ...meta }, 'web_image');
  if (metrics) await saveManual(e.DB, { draft_id: n, ...metrics });
};

test('insights: no data means "no data", never zeros; numbers are exactly what was recorded', async () => {
  const e = env(); await addProduct(e);
  const none = await insights(e.DB);
  assert.deepEqual([none.status, none.measured_posts, none.groups.angle.items.length], ['no_data', 0, 0]);
  assert.match(none.message, /ไม่เดา/);
  await published(e, 1, { angle: 'problem_solution', hook_type: 'question', cta_type: 'details' }, { views: 1000, link_clicks: 30, reactions: 40, comments: 5, shares: 5 });
  await published(e, 2, { angle: 'problem_solution', hook_type: 'question', cta_type: 'details' }, { views: 1000, link_clicks: 10, reactions: 10 });
  const r = await insights(e.DB);
  const g = r.groups.angle.items.find(x => x.key === 'problem_solution');
  assert.deepEqual([g.n, g.ctr, g.n_ctr, g.engagement_rate, g.confidence], [2, 0.02, 2, 0.03, 'insufficient']);
  assert.equal(g.avg_reach, null); // reach was never recorded: stays unknown
  assert.ok(r.unavailable.length >= 2);
});

test('learning: a group needs enough posts, ranking uses CTR, and the owner-written posts are not an angle', () => {
  const rows = (n, clicks) => Array.from({ length: n }, () => ({ views: 1000, link_clicks: clicks, reactions: 1 }));
  const groups = { a: aggregate(rows(3, 30)), b: aggregate(rows(3, 10)), c: aggregate(rows(2, 90)) };
  const r = rankBonus(groups);
  assert.deepEqual([r.metric, r.bonus], ['ctr', { a: 1, b: 0 }]); // c has only 2 posts: ignored
  assert.deepEqual(rankBonus({ a: aggregate(rows(3, 30)) }).bonus, {}); // nothing to compare with
});

test('content mix: base 40/30/20/10 until enough measured posts; then moves by at most 10 points and sales stays capped', () => {
  const g = (n, clicks) => aggregate(Array.from({ length: n }, () => ({ views: 1000, link_clicks: clicks })));
  assert.deepEqual(mixFrom({}, 0).target, BASE_MIX);
  assert.equal(mixFrom({ educational: g(6, 50), sales: g(6, 5) }, 10).adapted, false); // total below 20
  const m = mixFrom({ educational: g(6, 50), discovery: g(6, 20), review: g(6, 10), sales: g(6, 90) }, 24);
  assert.equal(m.adapted, true);
  assert.ok(Math.abs(m.target.educational + m.target.discovery + m.target.review + m.target.sales - 100) < 0.5);
  assert.ok(m.target.sales <= 20 * 100 / 90 + 0.5 && m.target.sales >= 5);
  for (const k of Object.keys(BASE_MIX)) assert.ok(Math.abs(m.target[k] - BASE_MIX[k]) <= 12, k);
  assert.ok(m.target.sales > BASE_MIX.sales && m.target.educational > m.target.discovery - 15);
});

test('learning feeds back: a measured winner breaks ties, but a recently used angle still rests', async () => {
  const e = env(); await addProduct(e);
  for (let i = 1; i <= 6; i++) await published(e, i, { angle: i % 2 ? 'problem_solution' : 'curiosity', hook_type: 'question', cta_type: 'details' }, { views: 1000, link_clicks: i % 2 ? 50 : 5 });
  const L = await learn(e.DB);
  assert.equal(L.bonus.angle.problem_solution, 1);
  const p = { name: 'ของ', price: 100, facts: 'ชาร์จผ่าน USB' };
  assert.equal(chooseStrategy(p, rich, { hist: [], siblings: [], learned: L }).angle, 'problem_solution');
  // educational is under-used in this history, so it is the bucket again; its winning angle was just used and rests
  const hist = [h('educational', 'problem_solution'), h('discovery', 'desire'), h('discovery', 'desire'), h('discovery', 'lifestyle'), h('review', 'practical_review'), h('sales', 'value')];
  assert.equal(chooseStrategy(p, rich, { hist, siblings: [], learned: L }).angle, 'curiosity');
});

test('clicked but not sold: listed only when the owner typed zero sales', async () => {
  const e = env(); await addProduct(e);
  await published(e, 1, { angle: 'a' }, { views: 500, link_clicks: 40 });
  await published(e, 2, { angle: 'b' }, { views: 500, link_clicks: 40, conversions: 0 });
  assert.deepEqual((await insights(e.DB)).clicked_not_sold.map(x => x.draft_id), [2]);
});

// ---------- Facebook insights sync ----------
const FBENV = { FB_PAGE_ID: '1', FB_PAGE_TOKEN: 'tok', FB_API_VERSION: 'v1' };
test('metrics sync: reads what Facebook returns, leaves retired or forbidden metrics empty, never invents', async t => {
  const e = env(FBENV); await addProduct(e);
  await published(e, 1, { angle: 'a' }); await e.DB.prepare("UPDATE drafts SET published_at=datetime('now','-1 day') WHERE id=1").run();
  const seen = [];
  t.mock.method(globalThis, 'fetch', async url => {
    const u = String(url); seen.push(u);
    if (u.includes('post_media_view')) return Response.json({ data: [{ values: [{ value: 1200 }] }] });
    if (u.includes('post_total_media_view_unique')) return Response.json({ error: { message: 'metric not supported', code: 100 } }, { status: 400 });
    if (u.includes('post_clicks_by_type')) return Response.json({ data: [{ values: [{ value: { 'link clicks': 37, 'photo view': 9 } }] }] });
    return Response.json({ reactions: { summary: { total_count: 25 } }, comments: { summary: { total_count: 4 } } });
  });
  assert.deepEqual(await syncMetrics(e), { synced: 1, failed: 0 });
  const m = await e.DB.prepare('SELECT * FROM post_metrics WHERE draft_id=1').first();
  assert.deepEqual([m.views, m.reach, m.link_clicks, m.reactions, m.comments, m.shares, m.saves, m.sales], [1200, null, 37, 25, 4, 0, null, null]);
  assert.match(m.errors, /post_total_media_view_unique/);
  assert.ok(seen.every(u => u.startsWith('https://graph.facebook.com/v1/1_1')));
  assert.deepEqual(await syncMetrics(e), { synced: 0, failed: 0 }); // synced less than 12 hours ago
  assert.deepEqual(await syncMetrics({ ...e, FB_PAGE_TOKEN: '' }), { skipped: 'no_facebook' });
});

test('metrics sync: a manual saves figure survives a later automatic sync; rate limit stops the run', async t => {
  const e = env(FBENV); await addProduct(e);
  await published(e, 1, { angle: 'a' }, { saves: 7 }); await published(e, 2, { angle: 'b' });
  await e.DB.prepare("UPDATE post_metrics SET synced_at=datetime('now','-1 day')").run();
  let n = 0, limited = true;
  t.mock.method(globalThis, 'fetch', async url => {
    n++;
    if (String(url).includes('insights')) return limited ? Response.json({ error: { message: 'limit', code: 4 } }, { status: 400 }) : Response.json({ data: [] });
    return Response.json({ reactions: { summary: { total_count: 3 } }, comments: { summary: { total_count: 0 } } });
  });
  // post 2 has never been measured, so it goes first; Facebook says "too many calls" and the run stops there
  const r = await syncMetrics(e);
  assert.deepEqual([r.synced, r.stopped, n], [1, 'rate_limited', 2]);
  assert.equal((await e.DB.prepare('SELECT count(*) AS n FROM post_metrics WHERE draft_id=1 AND reactions IS NULL').first()).n, 1); // post 1 untouched
  limited = false;
  await e.DB.prepare("UPDATE post_metrics SET synced_at=datetime('now','-1 day')").run();
  assert.equal((await syncMetrics(e)).synced, 2);
  const m = await e.DB.prepare('SELECT * FROM post_metrics WHERE draft_id=1').first();
  assert.deepEqual([m.saves, m.reactions, m.views, m.source], [7, 3, null, 'mixed']); // manual number kept, API number added, missing stays unknown
});

test('manual metrics API: validates, only for published posts, partial update keeps other fields', async () => {
  const e = env(); await addProduct(e);
  await call(e, 'products/1/drafts', 'POST', { caption: 'c' });
  assert.equal((await call(e, 'marketing/metrics', 'POST', { draft_id: 1, views: 5 })).status, 404); // not published
  await e.DB.prepare("UPDATE drafts SET status='published', published_at=CURRENT_TIMESTAMP WHERE id=1").run();
  assert.equal((await call(e, 'marketing/metrics', 'POST', { draft_id: 1, views: -5 })).status, 400);
  assert.equal((await call(e, 'marketing/metrics', 'POST', { draft_id: 1 })).status, 400);
  assert.equal((await call(e, 'marketing/metrics', 'POST', { draft_id: 1, views: 100, sales: 250.5 })).status, 201);
  await call(e, 'marketing/metrics', 'POST', { draft_id: 1, saves: 3 });
  const m = await e.DB.prepare('SELECT views, saves, sales FROM post_metrics WHERE draft_id=1').first();
  assert.deepEqual([m.views, m.saves, m.sales], [100, 3, 250.5]);
});

// ---------- API + autopilot integration ----------
test('API: plan previews strategy and caption without saving; insights and mix answer without data', async t => {
  const e = env(); mockAI(t); await addProduct(e);
  const plan = await (await call(e, 'marketing/plan', 'POST', { product_id: 1 })).json();
  assert.ok(plan.caption.includes('https://s.example/1') && plan.strategy.angle && plan.brief.benefits.length && Array.isArray(plan.warnings));
  assert.equal((await e.DB.prepare('SELECT count(*) AS n FROM drafts').first()).n, 0);
  assert.equal((await call(e, 'marketing/plan', 'POST', { product_id: 99 })).status, 404);
  assert.equal((await (await call(e, 'marketing/insights')).json()).status, 'no_data');
  const mix = await (await call(e, 'marketing/mix')).json();
  assert.deepEqual([mix.target, mix.adapted, mix.recent_posts], [BASE_MIX, false, 0]);
  assert.deepEqual(await (await call(e, 'marketing/history')).json(), []);
  assert.equal((await call(e, 'marketing/nope', 'POST', {})).status, 404);
});

test('integration: autopilot posts with the marketing caption, records the history, and the next post is different', async t => {
  const e = env({ ...FBENV, TAVILY_API_KEY: 'k' }); const st = mockAI(t);
  await addProduct(e, 1); await addProduct(e, 2);
  st.writes = [{ hook: 'อากาศร้อนจนหงุดหงิดไหม ✨', body: 'พัดลมพกพารุ่นนี้ชาร์จผ่าน USB ได้ และน้ำหนักเบา พกใส่กระเป๋าได้สบาย 🌿\n\nเหมาะกับคนที่เดินทางบ่อย' }];
  const deps = { chat: chatOf(e), research: async () => [], readPages: async () => ({}), tags: async () => '#พัดลมพกพา', caption: async () => 'เดิม' };
  deps.compose = (en, p, tone, rank) => composeCaption(en, { chat: deps.chat, tags: deps.tags, legacy: deps.caption }, p, tone, rank);
  deps.record = recordPost;
  const noon = Date.parse('2026-12-17T05:00:00Z');
  const r1 = await tick(e, deps, { now: noon });
  assert.equal(r1.status, 'posted');
  const feed = st.posted.filter(u => u.endsWith('/feed') || u.endsWith('/photos'));
  assert.equal(feed.length, 1);
  const h1 = await e.DB.prepare('SELECT * FROM content_history').first();
  const d1 = await e.DB.prepare("SELECT * FROM drafts WHERE status='published'").first();
  assert.deepEqual([h1.draft_id, h1.hook, h1.fallback, h1.image_source], [d1.id, 'อากาศร้อนจนหงุดหงิดไหม ✨', 0, 'none']);
  assert.ok(d1.caption.includes(DISCLOSURE) && d1.caption.includes('https://s.example/'));
  // second post: the model repeats itself; the engine must refuse and still produce something different
  await e.DB.prepare("UPDATE autopilot_runs SET created_at=datetime('now','-10 hours')").run();
  st.writes = [{ hook: 'อากาศร้อนจนหงุดหงิดไหม ✨', body: st.writes[0].body }, { hook: 'ลมเย็นๆ ติดตัวไปได้ทุกที่', body: 'ถ้าชอบเดินทางไกล ลองดูพัดลมที่ชาร์จผ่าน USB ได้ ตัวเล็กหยิบใส่กระเป๋าสะดวก ✨' }];
  const r2 = await tick(e, deps, { now: noon + 6 * 3600e3 });
  assert.equal(r2.status, 'posted');
  const rows = (await e.DB.prepare('SELECT * FROM content_history ORDER BY id').all()).results;
  assert.equal(rows.length, 2);
  assert.ok(similarity(rows[0].hook, rows[1].hook) < 0.5 && rows[0].angle !== rows[1].angle);
});

test('integration: a marketing failure never blocks posting (falls back to the original caption)', async t => {
  const e = env({ ...FBENV, TAVILY_API_KEY: 'k' }); mockAI(t); await addProduct(e);
  const deps = { chat: async () => { throw new Error('down'); }, research: async () => [], readPages: async () => ({}), caption: async (_e, p) => 'เดิม ' + p.affiliate_url };
  deps.compose = (en, p, tone, rank) => composeCaption(en, { chat: deps.chat, legacy: deps.caption }, p, tone, rank);
  deps.record = async () => { throw new Error('history down'); }; // even a broken history must not undo a live post
  const r = await tick(e, deps, { now: Date.parse('2026-12-17T05:00:00Z') });
  assert.equal(r.status, 'posted');
  assert.equal((await e.DB.prepare("SELECT count(*) AS n FROM drafts WHERE status='published'").first()).n, 1);
});

test('migration 0016 and lazy creation agree: both create the same three tables', async () => {
  const e = env();
  const names = (await e.DB.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name IN ('content_history','post_metrics','product_briefs')").all()).results.map(r => r.name).sort();
  assert.deepEqual(names, ['content_history', 'post_metrics', 'product_briefs']);
  const bare = new DatabaseSync(':memory:'); bare.exec('CREATE TABLE products(id INTEGER PRIMARY KEY)');
  const db = { prepare: q => ({ run: async () => bare.prepare(q).run() }) };
  await ensureMarketing(db);
  assert.equal(bare.prepare("SELECT count(*) AS n FROM sqlite_master WHERE name IN ('content_history','post_metrics','product_briefs')").get().n, 3);
});

test('ranking: posts are ordered by views, posts without a views figure come last with no rank and no invented zero', async () => {
  const e = env(); await addProduct(e);
  await published(e, 1, { angle: 'a' }, { views: 300, reactions: 30, comments: 6, shares: 4, link_clicks: 12 });
  await published(e, 2, { angle: 'b' }, { views: 1200, reach: 900 });
  await published(e, 3, { angle: 'c' });
  await published(e, 4, { angle: 'd' }, { reactions: 5 }); // some number, but no views
  const r = await ranking(e.DB);
  assert.deepEqual(r.posts.map(p => [p.draft_id, p.rank]), [[2, 1], [1, 2], [4, null], [3, null]]);
  assert.deepEqual([r.total_posts, r.measured_posts, r.total_views, r.avg_views, r.total_clicks], [4, 2, 1500, 750, 12]);
  const one = r.posts.find(p => p.draft_id === 1);
  assert.deepEqual([one.engagement, one.engagement_rate, one.ctr], [40, 0.1333, 0.04]);
  const two = r.posts.find(p => p.draft_id === 2);
  assert.deepEqual([two.reactions, two.engagement, two.engagement_rate, two.ctr, two.link_clicks], [null, null, null, null, null]);
  assert.equal(r.posts.find(p => p.draft_id === 3).views, null);
  // through the API, and the dashboard "clear" button does not hide posts from the analysis
  await call(e, 'autopilot/clear', 'POST', { what: 'results' });
  const api = await (await call(e, 'marketing/ranking')).json();
  assert.equal(api.total_posts, 4);
});

test('ranking: empty page gives empty totals, not zeros', async () => {
  const e = env(); await addProduct(e);
  assert.deepEqual(await ranking(e.DB), { total_posts: 0, measured_posts: 0, total_views: null, avg_views: null, total_clicks: null, posts: [] });
});
