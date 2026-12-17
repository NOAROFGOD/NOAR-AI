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
  assert.equal((await call(e, 'products', 'GET', null, 'bad')).status, 401);
  assert.equal((await call({ ...e, ADMIN_TOKEN: '' }, 'products')).status, 401);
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
  assert.equal((await (await call(e, 'products/1/caption', 'POST', {})).json()).caption, 'ดี\n\nhttps://s.example/1');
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

test('repeated wrong tokens lock the client out, even for the right token', async () => {
  const e = env();
  for (let i = 0; i < 10; i++) assert.equal((await call(e, 'products', 'GET', null, 'bad' + i)).status, 401);
  const r = await call(e, 'products');
  assert.equal(r.status, 429);
  assert.equal(r.headers.get('retry-after'), '900');
  // a different client is not affected
  const other = await worker.fetch(new Request('https://a/api/products', { headers: { authorization: 'Bearer t', 'cf-connecting-ip': '9.9.9.9' } }), e);
  assert.equal(other.status, 200);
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
  const token = 'x'.repeat(32);
  const e = env({ ADMIN_TOKEN: token, DEEPSEEK_API_KEY: 'sk-secret', TAVILY_API_KEY: 'tv-secret' });
  assert.equal((await call(e, 'health')).status, 401);
  const res = await call(e, 'health', 'GET', null, token), text = await res.text();
  assert.equal(res.status, 200);
  assert.ok(!text.includes('secret') && !text.includes(token));
  await e.DB.prepare('DROP TABLE reports').run();
  const bad = await call({ ...e, TAVILY_API_KEY: '' }, 'health', 'GET', null, token), body = await bad.json();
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
