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
