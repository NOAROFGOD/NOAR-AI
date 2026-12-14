// NOAR AFFILIATE AI: phase 1 (public pages + TikTok Login Kit). Cloudflare Pages advanced mode.
const enc = new TextEncoder(), dec = new TextDecoder();
const UPDATED = '14 December 2026';
const API = 'https://open.tiktokapis.com/v2';
const b64 = b => btoa(String.fromCharCode(...new Uint8Array(b))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const unb64 = s => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/')), c => c.charCodeAt(0));
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);
const cookie = (req, n) => (req.headers.get('cookie') || '').match(new RegExp(`(?:^|; )${n}=([^;]*)`))?.[1];
const setCookie = (n, v, age) => `${n}=${v}; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=${age}`;
const configured = e => e.DB && e.TIKTOK_CLIENT_KEY && e.TIKTOK_CLIENT_SECRET && e.TIKTOK_REDIRECT_URI && e.TOKEN_ENCRYPTION_KEY?.length >= 32;

async function key(env) {
  const raw = await crypto.subtle.digest('SHA-256', enc.encode(env.TOKEN_ENCRYPTION_KEY));
  return crypto.subtle.importKey('raw', raw, 'AES-GCM', false, ['encrypt', 'decrypt']);
}
// "purpose" is authenticated, so one kind of value cannot be replayed as another
async function seal(env, text, purpose) {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const data = await crypto.subtle.encrypt({ name: 'AES-GCM', iv, additionalData: enc.encode(purpose) }, await key(env), enc.encode(text));
  return b64(iv) + '.' + b64(data);
}
async function open(env, value, purpose) {
  const [iv, data] = value.split('.');
  return dec.decode(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: unb64(iv), additionalData: enc.encode(purpose) }, await key(env), unb64(data)));
}
const table = env => env.DB.prepare(`CREATE TABLE IF NOT EXISTS tiktok_accounts (open_id TEXT PRIMARY KEY, display_name TEXT, avatar_url TEXT,
  encrypted_access_token TEXT NOT NULL, encrypted_refresh_token TEXT NOT NULL, access_token_expires_at INTEGER,
  refresh_token_expires_at INTEGER, created_at INTEGER, updated_at INTEGER)`).run();

async function account(req, env) {
  const c = cookie(req, 'noar_session');
  if (!c || !configured(env)) return null;
  try {
    const s = JSON.parse(await open(env, c, 'session'));
    if (s.exp < Date.now()) return null;
    await table(env);
    return await env.DB.prepare('SELECT * FROM tiktok_accounts WHERE open_id=?').bind(s.id).first();
  } catch { return null; }
}

function page(title, body, status = 200) {
  return new Response(`<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${title} | NOAR AFFILIATE AI</title><style>
:root{color-scheme:light dark;--bg:#f5f7fd;--card:#fff;--text:#121a3a;--accent:#4338ca}
@media(prefers-color-scheme:dark){:root{--bg:#0b1024;--card:#151c3a;--text:#eef1ff;--accent:#8b9cff}}
body{margin:0;background:var(--bg);color:var(--text);font:16px/1.6 system-ui,sans-serif}main{max-width:680px;margin:auto;padding:20px}
section{background:var(--card);border-radius:12px;padding:20px;overflow-wrap:anywhere}a,nav a{color:var(--accent);margin-right:14px}
button,.btn{display:inline-block;background:var(--accent);color:var(--card);border:0;border-radius:8px;padding:11px 18px;font:inherit;text-decoration:none}
img{width:64px;height:64px;border-radius:50%}h1{line-height:1.2}</style></head><body><main>
<nav><a href="/">Home</a><a href="/dashboard">Dashboard</a><a href="/terms">Terms</a><a href="/privacy">Privacy</a><a href="/contact">Contact</a></nav>
<section><h1>${title}</h1>${body}</section></main></body></html>`, { status, headers: {
    'content-type': 'text/html; charset=utf-8', 'x-content-type-options': 'nosniff', 'x-frame-options': 'DENY', 'referrer-policy': 'no-referrer' } });
}
const doc = items => `<p>Effective and last revised: ${UPDATED}</p>` + items.map(([h, t]) => `<h2>${h}</h2><p>${t}</p>`).join('');

const terms = mail => doc([
  ['Service', 'NOAR AFFILIATE AI is a tool for affiliate content creators. It currently offers TikTok account connection. Draft video upload and AI scripts and voiceovers are planned features.'],
  ['Eligibility and account', 'You must be legally able to agree to these terms and meet TikTok’s age requirements. You are responsible for activity under your connected account and for keeping your devices secure.'],
  ['TikTok connection and API', 'Connecting is optional and uses TikTok’s official authorization. Your use of TikTok is also governed by TikTok’s own terms. You may disconnect at any time.'],
  ['Your content and permissions', 'You keep your rights in your content. You grant us only the limited licence needed to process it for you. NOAR claims no ownership of third-party videos. You must have permission to use all commercial media you upload.'],
  ['AI-generated material', 'Where AI scripts or voiceovers are offered, they may be inaccurate. Review them before use and disclose AI or affiliate content where law or platform rules require it.'],
  ['Prohibited activities', 'No unlawful, deceptive, infringing, hateful or harmful content, spam, impersonation, security attacks or attempts to bypass platform limits. Respect copyright and other intellectual property rights.'],
  ['Third-party services', 'TikTok and hosting providers may change, limit or interrupt their services. We do not guarantee availability, approval, views or income.'],
  ['Suspension and termination', 'We may suspend access for breaches of these terms or legal or security risk. You may stop using the service at any time.'],
  ['Limitation of liability', 'The service is provided “as is”. To the extent the law allows, we are not liable for indirect or consequential losses.'],
  ['Contact', mail]]);

const privacy = mail => doc([
  ['What we collect', 'When you connect TikTok: your Open ID, display name, avatar URL, authorization information, and access and refresh tokens. Our hosting provider also processes technical request data such as IP address and browser type. This version does not accept media uploads or video metadata; this policy will be updated before it does.'],
  ['Why and how', 'TikTok data is used only to sign you in, show which account is connected and act on your requests. We do not sell it or use it for advertising.'],
  ['Storage and security', 'Data is stored in a Cloudflare D1 database. Tokens are encrypted with AES-256-GCM and are never sent to your browser. Encrypted, HttpOnly cookies keep you signed in for up to 7 days.'],
  ['Token expiry', 'TikTok sets token lifetimes. When an access token expires, you are asked to reconnect.'],
  ['Service providers', 'Cloudflare (hosting and database) and TikTok (authorization and API).'],
  ['Retention, disconnection and deletion', 'Your account record is kept until you disconnect. Disconnect in the Dashboard deletes it and asks TikTok to revoke access. You can also email a deletion request.'],
  ['Your rights', 'You may request access, correction or deletion of your data, or withdraw consent, subject to applicable law.'],
  ['Contact', mail]]);

async function tiktok(path, params) {
  const r = await fetch(API + path, { method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams(params) });
  return r.json().catch(() => ({}));
}
const redirect = (to, cookies = []) => {
  const h = new Headers({ location: to, 'cache-control': 'no-store' });
  cookies.forEach(c => h.append('set-cookie', c));
  return new Response(null, { status: 302, headers: h });
};

async function callback(req, env, url) {
  const clear = setCookie('noar_state', '', 0);
  const fail = code => redirect('/dashboard?error=' + code, [clear]);
  const state = url.searchParams.get('state');
  if (!state || state !== cookie(req, 'noar_state')) return fail('state');
  if (url.searchParams.get('error')) return fail('cancelled');
  const code = url.searchParams.get('code');
  if (!code) return fail('code');
  const t = await tiktok('/oauth/token/', { client_key: env.TIKTOK_CLIENT_KEY, client_secret: env.TIKTOK_CLIENT_SECRET,
    code, grant_type: 'authorization_code', redirect_uri: env.TIKTOK_REDIRECT_URI });
  if (!t.access_token || !t.refresh_token || !t.open_id) return fail('token');
  const r = await fetch(API + '/user/info/?fields=open_id,display_name,avatar_url', { headers: { authorization: 'Bearer ' + t.access_token } });
  const user = (await r.json().catch(() => ({}))).data?.user;
  if (!r.ok || !user) return fail('profile');
  const now = Date.now();
  await table(env);
  await env.DB.prepare(`INSERT INTO tiktok_accounts VALUES (?,?,?,?,?,?,?,?,?) ON CONFLICT(open_id) DO UPDATE SET
    display_name=excluded.display_name, avatar_url=excluded.avatar_url, encrypted_access_token=excluded.encrypted_access_token,
    encrypted_refresh_token=excluded.encrypted_refresh_token, access_token_expires_at=excluded.access_token_expires_at,
    refresh_token_expires_at=excluded.refresh_token_expires_at, updated_at=excluded.updated_at`)
    .bind(t.open_id, user.display_name || '', user.avatar_url || '', await seal(env, t.access_token, 'access'),
      await seal(env, t.refresh_token, 'refresh'), now + t.expires_in * 1000, now + t.refresh_expires_in * 1000, now, now).run();
  const session = await seal(env, JSON.stringify({ id: t.open_id, exp: now + 604800000 }), 'session');
  return redirect('/dashboard', [clear, setCookie('noar_session', session, 604800)]);
}

export default {
  async fetch(req, env) {
    const url = new URL(req.url), p = url.pathname.replace(/(.)\/$/, '$1');
    const mail = env.APP_SUPPORT_EMAIL ? `<a href="mailto:${esc(env.APP_SUPPORT_EMAIL)}">${esc(env.APP_SUPPORT_EMAIL)}</a>` : 'Support email is not configured yet.';
    // TikTok URL ownership verification file
    if (env.TIKTOK_VERIFY_FILE && p === '/' + env.TIKTOK_VERIFY_FILE) return new Response(env.TIKTOK_VERIFY_CONTENT);
    if (p === '/') return page('NOAR AFFILIATE AI', '<p>A workspace for affiliate creators. Connect your TikTok account to get started. Draft video upload is in development.</p><p><a class="btn" href="/dashboard">Open dashboard</a></p>');
    if (p === '/terms') return page('Terms of Service', terms(mail));
    if (p === '/privacy') return page('Privacy Policy', privacy(mail));
    if (p === '/contact') return page('Contact and support', `<p>For support, privacy or data deletion requests: ${mail}</p>`);
    if (p === '/auth/tiktok') {
      if (!configured(env)) return page('Not configured', '<p>TikTok connection is not set up yet.</p>', 503);
      const state = b64(crypto.getRandomValues(new Uint8Array(32)));
      const q = new URLSearchParams({ client_key: env.TIKTOK_CLIENT_KEY, scope: 'user.info.basic', response_type: 'code', redirect_uri: env.TIKTOK_REDIRECT_URI, state });
      return redirect('https://www.tiktok.com/v2/auth/authorize/?' + q, [setCookie('noar_state', state, 600)]);
    }
    if (p === '/auth/tiktok/callback') return configured(env) ? callback(req, env, url) : redirect('/dashboard');
    if (p === '/api/tiktok/status') {
      const a = await account(req, env);
      return Response.json(a ? { connected: true, expired: a.access_token_expires_at < Date.now(), display_name: a.display_name, avatar_url: a.avatar_url } : { connected: false }, { headers: { 'cache-control': 'no-store' } });
    }
    if (p === '/api/tiktok/disconnect') {
      if (req.method !== 'POST' || req.headers.get('origin') !== url.origin) return new Response('Forbidden', { status: 403 });
      const a = await account(req, env);
      if (!a) return new Response('Unauthorized', { status: 401 });
      try {
        await tiktok('/oauth/revoke/', { client_key: env.TIKTOK_CLIENT_KEY, client_secret: env.TIKTOK_CLIENT_SECRET, token: await open(env, a.encrypted_access_token, 'access') });
      } catch {} // local deletion must still happen
      await env.DB.prepare('DELETE FROM tiktok_accounts WHERE open_id=?').bind(a.open_id).run();
      return redirect('/dashboard', [setCookie('noar_session', '', 0)]);
    }
    if (p === '/dashboard') {
      const a = await account(req, env);
      const error = url.searchParams.has('error') ? '<p role="alert"><strong>Connection error.</strong> The authorization was cancelled or failed. Please try again.</p>' : '';
      const connect = label => `<p><a class="btn" href="/auth/tiktok" onclick="this.textContent='Connecting…'">${label}</a></p>`;
      if (!a) return page('TikTok connection', error + '<p>Status: Not connected</p>' + connect('Connect TikTok'));
      const expired = a.access_token_expires_at < Date.now();
      return page('TikTok connection', `${error}${a.avatar_url.startsWith('https://') ? `<img src="${esc(a.avatar_url)}" alt="">` : ''}<p><strong>${esc(a.display_name)}</strong></p><p>Status: ${expired ? 'Token expired' : 'Connected'}</p>${expired ? connect('Reconnect TikTok') : ''}<form method="post" action="/api/tiktok/disconnect"><button>Disconnect TikTok</button></form>`);
    }
    return page('Page not found', '<p>This page does not exist.</p>', 404);
  }
};
