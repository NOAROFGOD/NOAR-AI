// Full page text via Tavily Extract, so this Worker never fetches arbitrary URLs itself.
export async function extract(env, urls) {
  const res = await fetch('https://api.tavily.com/extract', {
    method: 'POST', signal: AbortSignal.timeout(30000),
    headers: { authorization: 'Bearer ' + env.TAVILY_API_KEY, 'content-type': 'application/json' },
    body: JSON.stringify({ urls })
  });
  if (!res.ok) throw new Error('extract ' + res.status);
  return ((await res.json()).results || []).filter(r => urls.includes(r.url) && r.raw_content)
    .map(r => ({ url: r.url, content: String(r.raw_content).slice(0, 4000) }));
}

// Search provider adapter. Results are untrusted data.
export async function search(env, query) {
  const res = await fetch('https://api.tavily.com/search', {
    method: 'POST', signal: AbortSignal.timeout(20000),
    headers: { authorization: 'Bearer ' + env.TAVILY_API_KEY, 'content-type': 'application/json' },
    body: JSON.stringify({ query, max_results: 8, search_depth: 'basic' })
  });
  if (!res.ok) throw new Error('search ' + res.status);
  const seen = new Set();
  return ((await res.json()).results || []).flatMap(r => {
    let u;
    try { u = new URL(r.url); } catch { return []; }
    if (u.protocol !== 'https:' || seen.has(u.href)) return [];
    seen.add(u.href);
    return [{ title: String(r.title || u.hostname).slice(0, 300), url: u.href, domain: u.hostname,
      snippet: String(r.content || '').slice(0, 600), published_at: r.published_date || null }];
  });
}
// First usable picture for a product name. The match is a guess; the owner can supply an image link instead.
export async function findImage(env, name) {
  const res = await fetch('https://api.tavily.com/search', {
    method: 'POST', signal: AbortSignal.timeout(20000),
    headers: { authorization: 'Bearer ' + env.TAVILY_API_KEY, 'content-type': 'application/json' },
    body: JSON.stringify({ query: name, max_results: 5, search_depth: 'basic', include_images: true })
  });
  if (!res.ok) throw new Error('image search ' + res.status);
  for (const x of (await res.json()).images || []) {
    try {
      const u = new URL(typeof x === 'string' ? x : x.url);
      if (u.protocol === 'https:' && /\.(jpe?g|png|webp)$/i.test(u.pathname) && u.href.length <= 2000) return u.href;
    } catch { /* skip */ }
  }
  return null;
}

// A real Shopee product page (…-i.<shop>.<item> or /product/<shop>/<item>) on shopee.co.th. Anything else is not trusted as a product link.
export const isShopeeListing = v => {
  try {
    const u = new URL(v);
    return u.protocol === 'https:' && /^(www\.)?shopee\.co\.th$/.test(u.hostname) && u.href.length <= 2000
      && (/-i\.\d+\.\d+$/.test(u.pathname) || /^\/product\/\d+\/\d+\/?$/.test(u.pathname));
  } catch { return false; }
};

// Specific Shopee listings for a topic, so the owner can open the exact product instead of guessing from a vague name.
export async function searchShopee(env, topic) {
  // several wordings of the same topic find many more real product pages than one query
  const ask = async query => {
    const res = await fetch('https://api.tavily.com/search', {
      method: 'POST', signal: AbortSignal.timeout(20000),
      headers: { authorization: 'Bearer ' + env.TAVILY_API_KEY, 'content-type': 'application/json' },
      body: JSON.stringify({ query, max_results: 20, search_depth: 'advanced', include_domains: ['shopee.co.th'] })
    });
    if (!res.ok) throw new Error('shopee search ' + res.status);
    return (await res.json()).results || [];
  };
  const done = await Promise.allSettled([topic + ' Shopee', 'ซื้อ ' + topic + ' ราคา', topic + ' ยี่ห้อ รุ่น ยอดนิยม'].map(ask));
  if (done.every(d => d.status === 'rejected')) throw done[0].reason;
  const seen = new Set();
  return done.flatMap(d => d.value || []).flatMap(r => {
    if (!isShopeeListing(r.url) || seen.has(r.url)) return [];
    seen.add(r.url);
    const title = String(r.title || '').replace(/\s*[|\-–]\s*Shopee.*$/i, '').trim().slice(0, 300);
    return [{ title, url: r.url, text: String(r.content || '').slice(0, 600) }];
  });
}

// Up to 4 picture links: from the product page first, then from a web search for the exact name. The owner removes wrong ones.
export async function webImages(env, name, page) {
  const call = async (path, body) => {
    try {
      const res = await fetch('https://api.tavily.com/' + path, { method: 'POST', signal: AbortSignal.timeout(20000),
        headers: { authorization: 'Bearer ' + env.TAVILY_API_KEY, 'content-type': 'application/json' }, body: JSON.stringify(body) });
      return res.ok ? await res.json() : {};
    } catch (e) { console.error(e); return {}; }
  };
  const found = new Set();
  const add = list => { for (const x of list || []) {
    try {
      const u = new URL(typeof x === 'string' ? x : x.url);
      if (u.protocol === 'https:' && u.href.length <= 2000 && !/logo|icon|sprite|avatar|banner|\.(svg|gif)/i.test(u.pathname) && found.size < 4) found.add(u.href);
    } catch { /* skip */ }
  } };
  if (page) add((await call('extract', { urls: [page], include_images: true })).results?.[0]?.images);
  if (found.size < 3) add((await call('search', { query: name, max_results: 5, include_images: true })).images);
  return [...found];
}
