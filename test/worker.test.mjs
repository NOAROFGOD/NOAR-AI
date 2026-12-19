import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import worker from '../src/worker.js';
import { checkClaims } from '../src/claims.js';

function env(extra) {
  const s = new DatabaseSync(':memory:');
  s.exec('PRAGMA foreign_keys=ON;');
  for (const f of readdirSync(new URL('../migrations/', import.meta.url)).sort()) s.exec(readFileSync(new URL(`../migrations/${f}`, import.meta.url), 'utf8'));
  const wrap = (q, a = []) => ({ bind: (...x) => wrap(q, x), run: async () => s.prepare(q).run(...a),
    first: async () => s.prepare(q).get(...a), all: async () => ({ results: s.prepare(q).all(...a) }) });
  const bridge = { run: async (_m, req) => { const r = await fetch('https://ai.test/run', { method: 'POST', body: JSON.stringify(req) }); if (!r.ok) throw new Error('ai ' + r.status); return r.json(); } };
  return { ADMIN_TOKEN: 't', AI_MODEL: 'm', DB: { prepare: wrap }, ...(extra?.DEEPSEEK_API_KEY ? { AI: bridge } : {}), ...extra };
}
const call = (e, path, method = 'GET', body, token = 't') => worker.fetch(new Request('https://a/api/' + path,
  { method, headers: { authorization: 'Bearer ' + token }, body: body && JSON.stringify(body) }), e);

test('auth, validation, products and drafts', async () => {
  const e = env();
  assert.equal((await call(e, 'products')).status, 200);
  assert.equal((await call(e, 'products', 'POST', { name: 'a', affiliate_url: 'javascript:1' })).status, 400);
  assert.equal((await call(e, 'products', 'POST', { name: 'a', price: 100 })).status, 201);
  assert.equal((await call(e, 'products/1/caption', 'POST', {})).status, 503);
  assert.equal((await call(e, 'products/1/drafts', 'POST', { caption: 'hi' })).status, 201);
  assert.equal((await (await call(e, 'drafts')).json()).length, 1);
  await call(e, 'products/1', 'DELETE');
  assert.equal((await (await call(e, 'drafts')).json()).length, 0);
});

test('caption success and API failure (mocked DeepSeek)', async t => {
  const e = env({ DEEPSEEK_API_KEY: 'k' });
  await call(e, 'products', 'POST', { name: 'a', affiliate_url: 'https://s.example/1' });
  const f = t.mock.method(globalThis, 'fetch', async () => Response.json({ choices: [{ message: { content: 'ดี' } }] }));
  const cap = (await (await call(e, 'products/1/caption', 'POST', {})).json()).caption;
  assert.ok(cap.startsWith('ดี\n\nhttps://s.example/1\n\n#'), cap);
  f.mock.mockImplementation(async () => new Response('{}', { status: 429 }));
  assert.equal((await call(e, 'products/1/caption', 'POST', {})).status, 502);
});

test('research: filters unsafe URLs, dedupes, reports failure (mocked Tavily)', async t => {
  const e = env({ TAVILY_API_KEY: 'k' });
  const f = t.mock.method(globalThis, 'fetch', async () => Response.json({ results: [
    { url: 'https://a.example/x', title: 'A' }, { url: 'https://a.example/x' }, { url: 'javascript:1' }] }));
  await call(e, 'research', 'POST', { query: 'q' });
  await call(e, 'research', 'POST', { query: 'q' });
  assert.equal((await (await call(e, 'research')).json()).length, 1);
  f.mock.mockImplementation(async () => new Response('', { status: 429 }));
  assert.equal((await call(e, 'research', 'POST', { query: 'q' })).status, 502);
});

test('analysis: needs research, drops uncited claims (mocked)', async t => {
  const e = env({ TAVILY_API_KEY: 'k', DEEPSEEK_API_KEY: 'k' });
  assert.equal((await call(e, 'analyses', 'POST', { query: 'q' })).status, 404);
  const f = t.mock.method(globalThis, 'fetch', async () => Response.json({ results: [{ url: 'https://a.example/x', title: 'A' }] }));
  await call(e, 'research', 'POST', { query: 'q' });
  const reply = content => async () => Response.json({ choices: [{ message: { content } }] });
  f.mock.mockImplementation(reply(JSON.stringify({ summary: 's', opportunity: 'high', points: [{ text: 'x', sources: [9] }] })));
  const a = await (await call(e, 'analyses', 'POST', { query: 'q' })).json();
  assert.deepEqual([a.points.length, a.opportunity], [0, 'unknown']);
  assert.equal((await (await call(e, 'analyses')).json()).length, 1);
  f.mock.mockImplementation(reply('not json'));
  assert.equal((await call(e, 'analyses', 'POST', { query: 'q' })).status, 502);
});

test('read pages: stores only requested URLs (mocked)', async t => {
  const e = env({ TAVILY_API_KEY: 'k' });
  assert.equal((await call(e, 'research/read', 'POST', { query: 'q' })).status, 404);
  const f = t.mock.method(globalThis, 'fetch', async () => Response.json({ results: [{ url: 'https://a.example/x', title: 'A' }] }));
  await call(e, 'research', 'POST', { query: 'q' });
  f.mock.mockImplementation(async () => Response.json({ results: [
    { url: 'https://a.example/x', raw_content: 'full' }, { url: 'https://evil.example', raw_content: 'no' }] }));
  assert.equal((await (await call(e, 'research/read', 'POST', { query: 'q' })).json()).read, 1);
  assert.equal((await (await call(e, 'research')).json())[0].content, 'full');
});

test('agent: chains steps and survives a failed page read (mocked)', async t => {
  const e = env({ TAVILY_API_KEY: 'k', DEEPSEEK_API_KEY: 'k' });
  t.mock.method(globalThis, 'fetch', async url => String(url).endsWith('/search') ? Response.json({ results: [{ url: 'https://a.example/x', title: 'A' }] })
    : String(url).endsWith('/extract') ? new Response('', { status: 500 })
    : Response.json({ choices: [{ message: { content: '{"summary":"s"}' } }] }));
  const r = await (await call(e, 'agent', 'POST', { query: 'q' })).json();
  assert.deepEqual([r.found, r.read, r.analysis.summary], [1, 0, 's']);
});

test('products: watch and price history', async () => {
  const e = env();
  await call(e, 'products', 'POST', { name: 'a', price: 100, rating: 4.5 });
  await call(e, 'products/1', 'PATCH', { price: 90 });
  await call(e, 'products/1', 'PATCH', { watch: true });
  const [p] = await (await call(e, 'products')).json();
  assert.deepEqual([p.price, p.watch, p.history], [90, 1, '100.0 → 90.0']);
});

const ai = content => async () => Response.json({ choices: [{ message: { content } }] });

test('claim check: flags unsupported numbers and phrases only', () => {
  const source = 'หูฟัง\n1290\nแบตเตอรี่ 30 ชั่วโมง';
  assert.deepEqual(checkClaims('1. ราคา 1,290 บาท แบต ๓๐ ชั่วโมง https://s.example/99', source), []);
  assert.equal(checkClaims('ลด 50% การันตี', source).length, 2);
});

test('content: validates input, warns, adds disclosure and link (mocked)', async t => {
  const e = env({ DEEPSEEK_API_KEY: 'k' });
  await call(e, 'products', 'POST', { name: 'a', price: 100, affiliate_url: 'https://s.example/1' });
  assert.equal((await call(e, 'content/generate', 'POST', { kind: 'review', product_id: 1 })).status, 400);
  assert.equal((await call(e, 'content/generate', 'POST', { kind: 'caption' })).status, 400);
  assert.equal((await call(e, 'content/generate', 'POST', { kind: 'rewrite' })).status, 400);
  assert.equal((await call(e, 'content/generate', 'POST', { kind: 'caption', product_id: 9 })).status, 404);
  const f = t.mock.method(globalThis, 'fetch', ai('{"versions":["ใช้แล้วดี","ราคา 100 บาท","เกิน"]}'));
  const r = await (await call(e, 'content/generate', 'POST', { kind: 'caption', product_id: 1, versions: 2 })).json();
  assert.equal(r.items.length, 2);
  assert.equal(r.items[0].warnings.length, 1);
  assert.deepEqual(r.items[1], { text: 'ราคา 100 บาท\n(ลิงก์ Affiliate)\nhttps://s.example/1', warnings: [] });
  f.mock.mockImplementation(ai('oops'));
  assert.equal((await call(e, 'content/generate', 'POST', { kind: 'hook', product_id: 1 })).status, 502);
});

test('content library, templates and image designs persist and delete', async () => {
  const e = env();
  await call(e, 'products', 'POST', { name: 'a' });
  assert.equal((await call(e, 'content/library', 'POST', { kind: 'hook', body: 'x', product_id: 1 })).status, 201);
  assert.equal((await call(e, 'content/templates', 'POST', { name: 'n', instruction: 'i' })).status, 201);
  assert.equal((await call(e, 'images/designs', 'POST', { headline: 'h', product_id: 1, photo: 'data' })).status, 201);
  const get = async p => (await call(e, p)).json();
  assert.equal((await get('images/designs'))[0].spec.photo, undefined);
  await call(e, 'products/1', 'DELETE');
  assert.equal((await get('content/library')).length, 0);
  assert.equal((await get('images/designs'))[0].product_id, null);
  await call(e, 'content/templates/1', 'DELETE');
  await call(e, 'images/designs/1', 'DELETE');
  assert.deepEqual([await get('content/templates'), await get('images/designs')], [[], []]);
  assert.equal((await call(e, 'content/nothing')).status, 404);
});

test('affiliate links and manual publishing', async () => {
  const e = env();
  await call(e, 'products', 'POST', { name: 'a' });
  await call(e, 'products', 'POST', { name: 'b' });
  assert.equal((await call(e, 'links', 'POST', { product_id: 1, source: 'shopee', url: 'http://x' })).status, 400);
  assert.equal((await call(e, 'links', 'POST', { product_id: 2, source: 'shopee', url: 'https://s.test/b' })).status, 201);
  assert.equal((await call(e, 'links', 'POST', { product_id: 1, source: 'shopee', url: 'https://s.test/a' })).status, 201);
  await call(e, 'products/1/drafts', 'POST', { caption: 'hi' });
  assert.equal((await call(e, 'drafts/1', 'PATCH', { link_id: 1 })).status, 400);
  assert.equal((await call(e, 'drafts/1', 'PATCH', { link_id: 2 })).status, 200);
  assert.match((await (await call(e, 'drafts/1/preview')).json()).text, /s\.test\/a/);
  assert.equal((await call(e, 'drafts/1/published', 'POST', {})).status, 400);
  assert.equal((await call(e, 'drafts/1/published', 'POST', { confirm: true })).status, 200);
  assert.equal((await call(e, 'drafts/1', 'PATCH', { caption: 'x' })).status, 409);
  assert.equal((await call(e, 'products/1', 'DELETE')).status, 200);
});

test('scheduled jobs: claim, retry log, stats without invented numbers', async () => {
  const e = env();
  assert.equal((await call(e, 'jobs', 'POST', { query: 'q', every_hours: 1 })).status, 400);
  assert.equal((await call(e, 'jobs', 'POST', { query: 'q', every_hours: 24 })).status, 201);
  await worker.scheduled({}, e);
  await worker.scheduled({}, e);
  const j = await (await call(e, 'jobs')).json();
  assert.equal(j.logs.length, 1);
  assert.equal(j.logs[0].ok, 0);
  assert.equal(j.jobs[0].attempts, 1);
  await call(e, 'reports', 'POST', { source: 'shopee', day: '2026-12-16', clicks: 5 });
  await call(e, 'reports', 'POST', { source: 'shopee', day: '2026-12-16', clicks: 7 });
  const s = await (await call(e, 'stats')).json();
  assert.equal(s.reports[0].clicks, 7);
  assert.equal(s.reports[0].confirmed, null);
});

// ---- Phase 12: security, limits, failure recovery ----

test('security headers are on every response, including errors', async () => {
  const e = env();
  for (const r of [await call(e, 'products', 'GET', null, 'bad'), await call(e, 'products'), await call(e, 'nothing')]) {
    assert.equal(r.headers.get('x-content-type-options'), 'nosniff');
    assert.equal(r.headers.get('x-frame-options'), 'DENY');
    assert.equal(r.headers.get('cache-control'), 'no-store');
  }
});

test('costly endpoints are rate limited, cheap ones are not', async t => {
  const e = env({ TAVILY_API_KEY: 'k' });
  t.mock.method(globalThis, 'fetch', async () => Response.json({ results: [] }));
  for (let i = 0; i < 15; i++) assert.equal((await call(e, 'research', 'POST', { query: 'q' })).status, 200);
  const r = await call(e, 'research', 'POST', { query: 'q' });
  assert.equal(r.status, 429);
  assert.ok(Number(r.headers.get('retry-after')) > 0);
  assert.equal((await call(e, 'products')).status, 200);
});

test('request body: oversize, streamed oversize and malformed JSON are refused', async () => {
  const e = env();
  assert.equal((await call(e, 'products', 'POST', { name: 'x'.repeat(11000) })).status, 413);
  const chunk = new TextEncoder().encode('x'.repeat(6000));
  const stream = new ReadableStream({ start(c) { c.enqueue(chunk); c.enqueue(chunk); c.close(); } });
  const big = await worker.fetch(new Request('https://a/api/products', { method: 'POST', headers: { authorization: 'Bearer t' }, body: stream, duplex: 'half' }), e);
  assert.equal(big.status, 413);
  const bad = await worker.fetch(new Request('https://a/api/products', { method: 'POST', headers: { authorization: 'Bearer t' }, body: '{oops' }), e);
  assert.equal(bad.status, 400);
});

test('ids that are not numbers never reach the database', async () => {
  const e = env();
  await call(e, 'products', 'POST', { name: 'a' });
  for (const p of ["products/1 OR 1=1", "products/1;DROP TABLE products", 'drafts/abc', 'links/x', 'jobs/..']) {
    assert.equal((await call(e, p, 'DELETE')).status, 404, p);
  }
  assert.equal((await (await call(e, 'products')).json()).length, 1);
});

test('SQL and script text is stored as plain data, not executed', async () => {
  const e = env();
  const evil = `'); DROP TABLE products;-- <script>alert(1)</script>`;
  assert.equal((await call(e, 'products', 'POST', { name: evil, category: evil })).status, 201);
  assert.equal((await (await call(e, 'products')).json())[0].name, evil);
});

test('database failure returns a generic error and leaks nothing', async () => {
  const e = env();
  const broken = { ...e, DB: { prepare: () => { throw new Error('SECRET-DB-DETAIL t'); } } };
  const r = await call(broken, 'products');
  assert.equal(r.status, 500);
  const text = await r.text();
  assert.ok(!text.includes('SECRET') && !text.includes('"t"'));
});

test('AI timeout and network failure become a clean 502 and are logged', async t => {
  const e = env({ DEEPSEEK_API_KEY: 'k' });
  await call(e, 'products', 'POST', { name: 'a' });
  t.mock.method(globalThis, 'fetch', async () => { throw new DOMException('timeout', 'TimeoutError'); });
  const r = await call(e, 'products/1/caption', 'POST', {});
  assert.equal(r.status, 502);
  assert.ok(!(await r.text()).includes('k'.repeat(5)));
  const s = await (await call(e, 'stats')).json();
  assert.equal(s.totals.ai_calls, 1);
});

test('wrong API key at the provider surfaces as an error, key never echoed', async t => {
  const e = env({ DEEPSEEK_API_KEY: 'sk-very-secret' });
  await call(e, 'products', 'POST', { name: 'a' });
  t.mock.method(globalThis, 'fetch', async () => new Response(JSON.stringify({ error: 'bad key sk-very-secret' }), { status: 401 }));
  const r = await call(e, 'products/1/caption', 'POST', {});
  assert.equal(r.status, 502);
  assert.ok(!(await r.text()).includes('sk-very-secret'));
});

test('audit log records successful changes only, with no request body', async () => {
  const e = env();
  await call(e, 'products', 'POST', { name: 'private-name' });
  await call(e, 'products', 'POST', { name: '' });
  await call(e, 'products/1', 'DELETE');
  const rows = await (await call(e, 'audit')).json();
  assert.deepEqual(rows.map(r => [r.method, r.path, r.status]).reverse(), [['POST', '/api/products', 201], ['DELETE', '/api/products/1', 200]]);
  assert.ok(!JSON.stringify(rows).includes('private-name'));
});

test('cron cleanup removes old rate-limit rows and keeps current ones', async () => {
  const e = env();
  await e.DB.prepare('INSERT INTO rate_limits(key,win,n) VALUES(?,?,?)').bind('old', 1000, 5).run();
  await call(e, 'products');
  await worker.scheduled({}, e);
  const keys = (await e.DB.prepare('SELECT key FROM rate_limits').all()).results.map(r => r.key);
  assert.ok(!keys.includes('old') && keys.includes('all'));
});

test('cancelled/duplicate scheduled work: same job is not claimed twice', async () => {
  const e = env();
  await call(e, 'jobs', 'POST', { query: 'q', every_hours: 6 });
  await Promise.all([worker.scheduled({}, e), worker.scheduled({}, e)]);
  assert.equal((await (await call(e, 'jobs')).json()).logs.length, 1);
});

test('health: reports config and missing tables without leaking secrets', async () => {
  const e = env({ DEEPSEEK_API_KEY: 'sk-secret', TAVILY_API_KEY: 'tv-secret' });
  const res = await call(e, 'health'), text = await res.text();
  assert.equal(res.status, 200);
  assert.ok(!text.includes('secret'));
  await e.DB.prepare('DROP TABLE reports').run();
  const bad = await call({ ...e, TAVILY_API_KEY: '' }, 'health'), body = await bad.json();
  assert.deepEqual([bad.status, body.missing_tables, body.config.tavily_key], [503, ['reports'], false]);
});

test('agent: runs the tools the model picks, within limits', async t => {
  const e = env({ TAVILY_API_KEY: 'k', DEEPSEEK_API_KEY: 'k' });
  const tool = (name, args, id) => ({ id, type: 'function', function: { name, arguments: args } });
  let turn = 0, searched = 0;
  const sent = [];
  t.mock.method(globalThis, 'fetch', async (url, init) => {
    if (String(url).endsWith('/search')) return Response.json({ results: [{ url: `https://a.example/${++searched}`, title: 'A' }] });
    if (String(url).endsWith('/extract')) return Response.json({ results: [{ url: 'https://a.example/1', raw_content: 'page' }] });
    const body = JSON.parse(init.body);
    sent.push(body);
    if (!body.tools) return Response.json({ choices: [{ message: { content: '{"summary":"s"}' } }] });
    const calls = [
      [tool('search_web', '{"query":"first"}', '1'), tool('delete_all', '{}', '2')],
      [tool('search_web', 'not json', '3'), tool('search_web', '{"query":"third"}', '4'), tool('read_pages', '{}', '5')]
    ][turn++];
    return Response.json({ choices: [{ message: calls ? { content: null, tool_calls: calls } : { content: 'DONE' } }] });
  });
  const r = await (await call(e, 'agent', 'POST', { query: 'topic' })).json();
  assert.deepEqual(r.steps.map(s => s.query || s.tool), ['first', 'topic', 'read_pages']);
  assert.deepEqual([searched, r.found, r.read, r.analysis.summary], [2, 2, 1, 's']);
  assert.ok(sent.every(b => b.reasoning_effort === 'none'));
});

test('facebook: autopost previews first, blocks risky text, posts only with confirm', async t => {
  const e = env({ TAVILY_API_KEY: 'k', DEEPSEEK_API_KEY: 'k', FB_PAGE_ID: '123', FB_PAGE_TOKEN: 'tok-secret', FB_API_VERSION: 'v1.0' });
  await call(e, 'products', 'POST', { name: 'a', price: 100, facts: 'x', affiliate_url: 'https://s.example/1' });
  let caption = 'สินค้าน่าสนใจ', fb = 0;
  t.mock.method(globalThis, 'fetch', async (url, init) => {
    if (String(url).startsWith('https://graph.facebook.com/v1.0/123/feed')) { fb++; assert.equal(init.headers.authorization, 'Bearer tok-secret'); return Response.json({ id: '123_9' }); }
    return Response.json({ choices: [{ message: { content: caption } }] });
  });
  const prev = await (await call(e, 'products/1/autopost', 'POST', {})).json();
  assert.deepEqual([prev.posted, fb], [false, 0]);
  const done = await (await call(e, 'products/1/autopost', 'POST', { confirm: true })).json();
  assert.deepEqual([done.posted, done.post_url, fb], [true, 'https://www.facebook.com/123_9', 1]);
  assert.equal((await call(e, `drafts/${done.draft_id}/facebook`, 'POST', { confirm: true })).status, 409); // already published
  caption = 'ใช้แล้วดีมาก ลด 50%';
  const risky = await call(e, 'products/1/autopost', 'POST', { confirm: true });
  assert.equal(risky.status, 409);
  assert.equal(fb, 1);
  assert.equal((await call({ ...e, FB_PAGE_TOKEN: '' }, 'drafts/1/facebook', 'POST', { confirm: true })).status, 503);
});

// ---- Phase 17: one-button autopilot ----
import { tick, score, refill, normalizeCat, CATEGORIES } from '../src/autopilot.js';

const aiReply = (content) => Response.json({ choices: [{ message: { content } }] });
// mocks Workers AI (through the test bridge), Tavily and the Facebook Graph API; `st` lets a test change replies
function mockWorld(t, st = {}) {
  st.fb = 0; st.ai = []; st.urls = [];
  t.mock.method(globalThis, 'fetch', async (url, init) => {
    const u = String(url);
    if (u.startsWith('https://graph.facebook.com/')) { st.fb++; st.urls.push(u); if (st.photoFail && u.endsWith('/photos')) return new Response('{}', { status: 400 }); return st.fbFail ? new Response('{}', { status: 400 }) : Response.json({ id: '1_' + st.fb }); }
    if (u === 'https://api.tavily.com/search' && st.shopee && JSON.parse(init.body).include_domains) return Response.json({ results: st.shopee });
    if (u === 'https://api.tavily.com/search') return Response.json({ images: st.images ?? [], results: [{ url: 'https://blog.example/top', title: 'สินค้าขายดี', content: 'พัดลมพกพา Mini Fan ได้รับความนิยมมาก' }] });
    if (u === 'https://api.tavily.com/extract') return Response.json({ results: [] });
    const sys = JSON.parse(init.body).messages[0].content; st.ai.push(sys.slice(0, 12));
    if (sys.includes('สกัดรายชื่อ')) return aiReply(st.extract ?? JSON.stringify({ products: [
      { brand: 'Mini', name: 'พัดลมพกพา Mini Fan', category: 'ของใช้', fact: 'เว็บบล็อกระบุว่าได้รับความนิยมมาก', demand: 4, sources: [1] },
      { brand: 'Mini', name: 'สินค้าไม่มีแหล่งอ้างอิง', fact: 'x', sources: [9] }] }));
    if (sys.includes('เลือกสินค้า')) return aiReply(st.choose ?? JSON.stringify({ product_id: 999, reason: 'ผิด id' }));
    return aiReply(st.caption ?? 'สินค้าน่าสนใจ ลิงก์ Affiliate');
  });
  return st;
}
const pilotEnv = extra => env({ DEEPSEEK_API_KEY: 'k', TAVILY_API_KEY: 'k', FB_PAGE_ID: '1', FB_PAGE_TOKEN: 'tok', FB_API_VERSION: 'v1', ...extra });
const pilot = async e => (await call(e, 'autopilot')).json();
const age = (e, hours) => e.DB.prepare("UPDATE autopilot_runs SET created_at=datetime('now', ?)").bind(`-${hours} hours`).run();

const fakeDeps = { chat: async () => 'x', caption: async (_e, p) => 'สินค้าน่าสนใจ ' + p.affiliate_url, research: async () => [], readPages: async () => ({}) };
const noon = Date.parse('2026-12-17T05:00:00Z');
const add = (e, n = 1) => call(e, 'products', 'POST', { name: 'p' + n, price: 100, facts: 'x', affiliate_url: 'https://s.example/' + n });

test('autopilot: on by default, but does nothing without a link', async t => {
  const w = mockWorld(t); const e = pilotEnv();
  await worker.scheduled({}, e);
  const s = await pilot(e);
  assert.deepEqual([s.enabled, s.waiting.length, s.results.length, w.fb], [true, 1, 0, 0]);
  assert.equal((await tick(e, fakeDeps, { now: noon })).skipped, 'waiting_link');
  assert.equal((await e.DB.prepare('SELECT count(*) AS n FROM autopilot_runs').first()).n, 0);
});

test('autopilot: suggests only cited products, then posts after the owner adds a link', async t => {
  const w = mockWorld(t, { images: ['https://img.example/fan.jpg'] }); const e = pilotEnv();
  const found = await (await call(e, 'autopilot/find', 'POST', {})).json();
  assert.deepEqual(found.waiting.map(p => p.name), ['พัดลมพกพา Mini Fan']);
  const id = found.waiting[0].id;
  assert.equal((await call(e, 'autopilot/link', 'POST', { product_id: id, url: 'javascript:1' })).status, 400);
  const queued = await (await call(e, 'autopilot/link', 'POST', { product_id: id, url: 'https://s.example/fan', image_url: 'https://img.example/fan.jpg' })).json();
  assert.deepEqual([queued.waiting.length, queued.queued.length, w.fb], [0, 1, 0]);
  assert.equal((await tick(e, { ...fakeDeps }, { now: noon })).status, 'posted');
  assert.ok(w.urls[0].endsWith('/photos'));
  const s = await pilot(e);
  assert.deepEqual([s.results[0].name, s.results[0].image_url], ['พัดลมพกพา Mini Fan', 'https://img.example/fan.jpg']);
});

test('autopilot: a suggestion points to the exact Shopee listing it cited, never a link the model wrote', async t => {
  const listing = 'https://shopee.co.th/พัดลมพกพา-Mini-Fan-i.123.456';
  mockWorld(t, { shopee: [
    { url: listing, title: 'พัดลมพกพา Mini Fan', content: 'พัดลมพกพา Mini Fan ขายดี ราคา ฿1,199' },
    { url: 'https://shopee.co.th/search?keyword=fan', title: 'ผลค้นหา', content: 'x' },
    { url: 'https://evil.example/a-i.1.2', title: 'ปลอม', content: 'x' }],
    extract: JSON.stringify({ products: [
      { brand: 'Mini', name: 'พัดลมพกพา Mini Fan', fact: 'หน้าสินค้าระบุว่าขายดี', demand: 4, price_thb: 1199, sources: [1], url: 'https://evil.example/x' },
      { brand: 'Mini', name: 'บทความเฉยๆ', fact: 'x', demand: 3, price_thb: 777, sources: [2] }] }) });
  const e = pilotEnv();
  const found = await (await call(e, 'autopilot/find', 'POST', {})).json();
  assert.deepEqual(found.waiting.map(p => [p.name, p.product_url]).reverse(), [['พัดลมพกพา Mini Fan', listing]]);
  const [a] = found.waiting;
  assert.deepEqual([a.price, a.demand, a.level, a.thin], [1199, 4, 'mid', true]);
});

test('autopilot: categories are a fixed list, old free text is mapped, and a chosen category sets the search topic', async t => {
  assert.deepEqual([normalizeCat('เครื่องใช้ในบ้าน'), normalizeCat('ของใช้ในครัว'), normalizeCat('xyz', 'เสื้อยืดคอกลม'), normalizeCat('', 'abc')], ['เครื่องใช้ในบ้าน', 'ของใช้ในครัว', 'เสื้อผ้าแฟชั่น', 'อื่นๆ']);
  const w = mockWorld(t, { extract: JSON.stringify({ products: [{ brand: 'Mini', name: 'พัดลมพกพา Mini Fan', category: 'อิเล็กทรอนิกส์', fact: 'ขายดี', demand: 4, sources: [1] }] }) }); const e = pilotEnv();
  const s = await (await call(e, 'autopilot/find', 'POST', { category: 'อิเล็กทรอนิกส์' })).json();
  assert.equal(s.categories.length, CATEGORIES.length);
  assert.deepEqual([s.waiting[0].cat, s.logs[0].message.includes('อิเล็กทรอนิกส์ขายดี')], ['อิเล็กทรอนิกส์', true]);
});

test('autopilot: shows the next post time, and "post now" skips the wait but not the other checks', async t => {
  const w = mockWorld(t, { caption: 'สินค้าน่าสนใจ https://s.example/1' }); const e = pilotEnv();
  const empty = await pilot(e);
  assert.deepEqual([empty.next.at, empty.next.why], [null, 'no_link']);
  assert.equal((await (await call(e, 'autopilot/now', 'POST', {})).json()).result.skipped, 'waiting_link');
  await add(e);
  const s = await pilot(e);
  assert.equal(s.next.why, 'ok');
  assert.ok(Date.parse(s.next.at) >= Date.now() - 1000 && Date.parse(s.next.at) % 900000 === 0);
  const first = (await (await call(e, 'autopilot/now', 'POST', {})).json()).result;
  assert.deepEqual([first.ran, first.status, w.fb > 0], [true, 'posted', true]);
  await add(e, 2); // the first product rests for 14 days
  const again = await tick(e, fakeDeps, { now: noon });
  assert.equal(again.skipped, 'waiting'); // the normal schedule still waits
  assert.equal((await tick(e, fakeDeps, { manual: true, now: noon })).status, 'posted'); // the button does not
  assert.equal((await pilot(e)).next.why, 'no_link'); // both products have now been posted
  await call(e, 'autopilot/stop', 'POST', {});
  assert.equal((await (await call(e, 'autopilot/now', 'POST', {})).json()).result.skipped, 'off');
});

test('Facebook: a token with stray characters is cleaned or refused before any request', async t => {
  const { postToFacebook } = await import('../src/facebook.js');
  let sent = 0, auth = '';
  t.mock.method(globalThis, 'fetch', async (_u, init) => { sent++; auth = init.headers.authorization; return Response.json({ id: '1_2' }); });
  const base = { FB_PAGE_ID: ' 123\n', FB_API_VERSION: 'v1' };
  assert.equal((await postToFacebook({ ...base, FB_PAGE_TOKEN: 'tok\n' }, { text: 'x' })).id, '1_2');
  assert.equal(auth, 'Bearer tok');
  await assert.rejects(postToFacebook({ ...base, FB_PAGE_TOKEN: 'tok ใส่ที่นี่' }, { text: 'x' }), /FB_PAGE_TOKEN/);
  assert.equal(sent, 1);
});

test('autopilot: a rejected picture falls back to a text post', async t => {
  const w = mockWorld(t, { images: ['https://img.example/x.jpg'], photoFail: true }); const e = pilotEnv();
  await add(e);
  await e.DB.prepare("UPDATE products SET image_url='https://img.example/x.jpg'").run();
  assert.equal((await tick(e, fakeDeps, { now: noon })).status, 'posted');
  assert.deepEqual(w.urls.map(u => u.split('/').pop()), ['photos', 'feed']);
  assert.equal((await pilot(e)).results[0].image_url, 'https://img.example/x.jpg'); // the owner's link stays on the product
});

test('autopilot: skipped products leave the queue and are not suggested again', async t => {
  mockWorld(t); const e = pilotEnv();
  await refill(e, { ...fakeDeps, research: async () => {} }, { force: true });
  await e.DB.prepare("INSERT INTO products(name,facts) VALUES('z','x')").run();
  const s = await (await call(e, 'autopilot/skip', 'POST', { product_id: 1 })).json();
  assert.equal(s.waiting.length, 0);
  assert.equal(s.logs[0].kind, 'discover');
});

test('autopilot: risky caption or Facebook failure posts nothing and leaves no draft', async t => {
  const w = mockWorld(t, { fbFail: true }); const e = pilotEnv();
  await add(e);
  assert.equal((await tick(e, fakeDeps, { now: noon })).status, 'failed');
  await e.DB.prepare('DELETE FROM autopilot_runs').run();
  const before = w.fb;
  const r = await tick(e, { ...fakeDeps, caption: async () => 'ใช้แล้วดีมาก ลด 50%' }, { now: noon });
  assert.match(r.message, /ไม่ผ่านการตรวจ/);
  assert.equal(w.fb, before);
  assert.equal((await (await call(e, 'drafts')).json()).length, 0);
});

test('autopilot: without Facebook the link stays queued', async t => {
  mockWorld(t); const e = pilotEnv({ FB_PAGE_TOKEN: '' });
  await add(e);
  assert.equal((await tick(e, fakeDeps, { now: noon })).skipped, 'no_facebook');
  assert.equal((await pilot(e)).queued.length, 1);
});

test('autopilot: daily cap, cooldown, hours window, stop, per-day setting', async t => {
  mockWorld(t); const e = pilotEnv();
  for (const n of [1, 2, 3]) await add(e, n);
  assert.equal((await tick(e, fakeDeps, { now: Date.parse('2026-12-17T20:00:00Z') })).skipped, 'outside_hours');
  assert.equal((await tick(e, fakeDeps, { now: noon })).status, 'posted');
  assert.equal((await tick(e, fakeDeps, { now: noon })).skipped, 'waiting');
  await age(e, 5);
  assert.equal((await tick(e, fakeDeps, { force: true })).status, 'posted');
  await age(e, 5);
  assert.equal((await tick(e, fakeDeps, { force: true })).skipped, 'daily_quota_done');
  assert.equal((await call(e, 'autopilot/config', 'POST', { per_day: 99 })).status, 400);
  assert.equal((await call(e, 'autopilot/config', 'POST', { per_day: 3 })).status, 200);
  await call(e, 'autopilot/stop', 'POST', {});
  assert.equal((await tick(e, fakeDeps)).skipped, 'off');
});

test('autopilot: two overlapping runs do not double post; 6 failures in a row pause it', async t => {
  const w = mockWorld(t); const e = pilotEnv();
  await call(e, 'products', 'POST', { name: 'a', price: 100, facts: 'x', affiliate_url: 'https://s.example/1' });
  const deps = { chat: async () => 'x', caption: async (_e, p) => 'สินค้าน่าสนใจ ' + p.affiliate_url, research: async () => [], readPages: async () => ({}) };
  await e.DB.prepare('UPDATE autopilot SET enabled=1 WHERE id=1').run();
  const out = await Promise.all([tick(e, deps, { force: true }), tick(e, deps, { force: true })]);
  assert.equal(out.filter(o => o.ran).length, 1);
  assert.equal(w.fb, 1);
  const bad = { ...deps, caption: async () => { throw new Error('down'); } };
  await e.DB.prepare('DELETE FROM autopilot_runs').run();
  await e.DB.prepare("DELETE FROM drafts").run();
  for (let i = 0; i < 6; i++) { await e.DB.prepare('UPDATE autopilot SET enabled=1 WHERE id=1').run(); await e.DB.prepare("UPDATE autopilot_runs SET created_at=datetime('now','-2 days')").run(); await tick(e, bad, { force: true }); }
  const s = await pilot(e);
  assert.equal(s.enabled, false);
  assert.match(s.note, /หยุดอัตโนมัติ/);
});

test('autopilot: score uses only known numbers', () => {
  assert.ok(score({ price: 1000, commission_rate: 10, sales: 5000, rating: 4.8 }) > score({ price: 100, commission_rate: 1, sales: 5 }));
  assert.ok(Number.isFinite(score({})));
  assert.ok(score({ last_price: 90, prev_price: 100 }) > score({ last_price: 100, prev_price: 90 }));
});

test('facebook settings: checks the page, then is used', async t => {
  const e = env({ FB_API_VERSION: 'v1' });
  t.mock.method(globalThis, 'fetch', async () => Response.json({ id: '55', name: 'P' }));
  const save = b => call(e, 'facebook', 'POST', { page_id: '55', page_token: 'abc', ...b });
  assert.equal((await save({ page_id: 'abc' })).status, 400);
  assert.equal((await save({})).status, 200);
  const o = await (await call(e, 'autopilot')).json();
  assert.equal(o.ready.facebook, true);
  assert.ok(!JSON.stringify(o).includes('abc'));
});

test('facebook settings: saves even when the migration was not applied', async t => {
  const e = env({ FB_API_VERSION: 'v1' });
  await e.DB.prepare('DROP TABLE fb_settings').run();
  t.mock.method(globalThis, 'fetch', async () => Response.json({ id: '55', name: 'P' }));
  t.mock.method(console, 'error', () => {});
  assert.equal((await call(e, 'facebook', 'POST', { page_id: '55', page_token: 'abc' })).status, 200);
});

test('facebook settings: page name is remembered, logout wins over configured values', async t => {
  const e = env({ FB_API_VERSION: 'v1', FB_PAGE_ID: '9', FB_PAGE_TOKEN: 'old' });
  t.mock.method(globalThis, 'fetch', async () => Response.json({ id: '55', name: 'P' }));
  const page = async () => (await (await call(e, 'autopilot')).json()).page;
  await call(e, 'facebook', 'POST', { page_id: '55', page_token: 'abc' });
  assert.deepEqual(await page(), { id: '55', name: 'P' });
  assert.equal((await call(e, 'facebook/logout', 'POST', {})).status, 200);
  assert.equal(await page(), null);
});

test('AI picture is shown and uploaded; posting times, and clearing the lists', async t => {
  const e = pilotEnv();
  e.AI = { run: async () => ({ image: btoa('jpg') }) };
  let body;
  t.mock.method(globalThis, 'fetch', async (_u, init) => { body = init.body; return Response.json({ id: '1_2' }); });
  await add(e);
  const post = async (path, b) => (await call(e, 'autopilot/' + path, 'POST', b)).json();
  assert.equal((await call(e, 'autopilot/times', 'POST', { times: '9:07' })).status, 400);
  assert.deepEqual((await post('times', { times: '19.00, 9:00' })).times, ['09:00', '19:00']);
  assert.equal((await tick(e, fakeDeps, { now: noon })).skipped, 'waiting'); // 12:00 is not a chosen time
  await post('times', { times: '12:00' });
  assert.equal((await tick(e, fakeDeps, { now: noon })).status, 'posted');
  assert.ok(body.get('message').includes('AI') && body.has('attached_media[2]'));
  let s = await pilot(e);
  assert.equal((await call(e, s.results[0].image_url.slice(5))).headers.get('content-type'), 'image/jpeg');
  await post('clear', { what: 'results' });
  s = await post('clear', { what: 'logs' });
  assert.deepEqual([s.results.length, s.logs.length, s.published], [0, 0, 0]);
});

test('uploaded photo is posted instead of an AI picture, without the AI label', async t => {
  const e = pilotEnv();
  let body;
  t.mock.method(globalThis, 'fetch', async (_u, init) => { body = init.body; return Response.json({ id: '1_2' }); });
  await add(e);
  const up = data => call(e, 'upload/1', 'POST', { data });
  assert.equal((await up('abc')).status, 400);
  assert.equal((await up('/9j/' + 'A'.repeat(20000))).status, 200);
  assert.equal((await tick(e, fakeDeps, { now: noon })).status, 'posted');
  assert.equal(body.get('source').type, 'image/jpeg');
  assert.ok(!body.get('caption').includes('AI'));
});

test('autopilot: own product stays hidden until ready, then is queued with the owner caption', async t => {
  mockWorld(t); const e = pilotEnv();
  assert.equal((await call(e, 'autopilot/manual', 'POST', { name: 'เสื้อยืด', url: 'http://x.example' })).status, 400);
  assert.equal((await call(e, 'autopilot/manual', 'POST', { name: 'x', url: 'https://s.example/a' })).status, 400);
  const made = await (await call(e, 'autopilot/manual', 'POST', { name: 'เสื้อยืดคอตตอน', category: 'เสื้อผ้าแฟชั่น', price: '199', url: 'https://s.example/shirt', caption: 'ใส่สบาย ลิงก์ https://s.example/shirt' })).json();
  assert.deepEqual([made.queued.length, made.waiting.length], [0, 0]); // not visible yet
  assert.equal((await call(e, 'autopilot/ready', 'POST', { product_id: 9999 })).status, 404);
  const ready = await (await call(e, 'autopilot/ready', 'POST', { product_id: made.created })).json();
  assert.deepEqual([ready.queued.length, ready.queued[0].cat, ready.queued[0].caption.startsWith('ใส่สบาย')], [1, 'เสื้อผ้าแฟชั่น', true]);
});

test('facebook usage: reads Meta usage headers into percentages and keeps them', async t => {
  t.mock.method(globalThis, 'fetch', async () => Response.json({ id: '1' }, { headers: {
    'x-app-usage': JSON.stringify({ call_count: 28, total_time: 25, total_cputime: 40 }),
    'x-business-use-case-usage': JSON.stringify({ 1: [{ type: 'pages', call_count: 5, total_cputime: 2, total_time: 3, estimated_time_to_regain_access: 0 }] }) } }));
  const e = pilotEnv();
  const r = await (await call(e, 'facebook/usage', 'POST', {})).json();
  assert.deepEqual([r.usage.app.total_cputime, r.usage.buc.type, r.usage.buc.call_count, r.usage.page], [40, 'pages', 5, undefined]);
  assert.equal((await pilot(e)).usage.app.call_count, 28);
  const none = pilotEnv({ FB_PAGE_TOKEN: '' });
  assert.equal((await call(none, 'facebook/usage', 'POST', {})).status, 503);
});

test('hashtags: product, category and trending tags; digits and risky words are dropped', async () => {
  const { pickTags, cleanTag } = await import('../src/hashtags.js');
  const t = pickTags({ name: 'ครีมซองกันแดด SPF50', category: 'ความงามและสกินแคร์' }, ['ครีมบำรุง', 'ลด50%', 'ขายดี', '#เซรั่ม']);
  assert.ok(t.includes('#ครีมซอง') && t.includes('#สกินแคร์') && t.includes('#ครีมบำรุง'));
  assert.ok(t.every(x => /^#[^\s\d]+$/u.test(x)) && !t.includes('#ขายดี') && t.length <= 12 && new Set(t).size === t.length);
  assert.equal(cleanTag('ราคา99'), null);
});

// ---- helpers: stats and bulk skip ----
test('autopilot stats: per-day counts, streak, 7-day totals and post success rate', async () => {
  const e = env();
  const empty = await (await call(e, 'autopilot/stats')).json();
  assert.deepEqual([empty.today, empty.streak, empty.last7, empty.post_ok], [0, 0, 0, 0]);
  assert.equal(empty.days.length, 14);
  await add(e, 1);
  // two posts today, one yesterday, one three days ago
  await e.DB.prepare("INSERT INTO drafts(product_id,caption,status,published_at) VALUES(1,'c','published',datetime('now'))").run();
  await e.DB.prepare("INSERT INTO drafts(product_id,caption,status,published_at) VALUES(1,'c','published',datetime('now'))").run();
  await e.DB.prepare("INSERT INTO drafts(product_id,caption,status,published_at) VALUES(1,'c','published',datetime('now','-1 day'))").run();
  await e.DB.prepare("INSERT INTO drafts(product_id,caption,status,published_at) VALUES(1,'c','published',datetime('now','-3 days'))").run();
  await e.DB.prepare("INSERT INTO service_logs(kind,ok,message) VALUES('post',1,'a'),('post',1,'b'),('post',0,'c'),('discover',0,'d')").run();
  const s = await (await call(e, 'autopilot/stats')).json();
  assert.equal(s.total30, 4);
  assert.equal(s.last7, 4);
  assert.equal(s.streak, 2);
  assert.equal(s.today, 2);
  assert.deepEqual([s.post_ok, s.post_fail], [2, 1]);
  assert.equal(s.days.reduce((a, d) => a + d.n, 0), 4);
  assert.equal(s.by_cat.reduce((a, c) => a + c.n, 0), 4);
});

test('autopilot bulk-skip: hides many suggestions, rejects bad input', async () => {
  const e = env();
  await add(e, 1); await add(e, 2); await add(e, 3);
  assert.equal((await call(e, 'autopilot/bulk-skip', 'POST', { product_ids: [] })).status, 400);
  assert.equal((await call(e, 'autopilot/bulk-skip', 'POST', { product_ids: ['1'] })).status, 400);
  assert.equal((await call(e, 'autopilot/bulk-skip', 'POST', { product_ids: [1, 2] })).status, 200);
  const rows = (await e.DB.prepare('SELECT id, skipped FROM products ORDER BY id').all()).results;
  assert.deepEqual(rows.map(r => r.skipped), [1, 1, 0]);
  // undo: restore brings them back, by list or by a single id
  assert.equal((await call(e, 'autopilot/restore', 'POST', { product_ids: [1] })).status, 200);
  assert.equal((await call(e, 'autopilot/restore', 'POST', { product_id: 2 })).status, 200);
  assert.equal((await call(e, 'autopilot/restore', 'POST', {})).status, 400);
  assert.deepEqual((await e.DB.prepare('SELECT skipped FROM products ORDER BY id').all()).results.map(r => r.skipped), [0, 0, 0]);
});
