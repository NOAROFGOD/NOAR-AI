const $ = id => document.getElementById(id);
let data, timer, tick1, skew = 0, refreshed = 0, filter = ''; // filter = selected category, '' = all
const typed = {}; // unsaved input, kept across refreshes

function el(tag, text, parent, cls) {
  const e = document.createElement(tag);
  e.textContent = text;
  if (cls) e.className = cls;
  parent.append(e);
  return e;
}
function say(text) {
  $('toast').textContent = text;
  clearTimeout(timer);
  timer = setTimeout(() => { $('toast').textContent = ''; }, 4000);
}
async function api(path, body) {
  const r = await fetch('/api/' + path, { method: body ? 'POST' : 'GET', body: body && JSON.stringify(body) });
  const j = await r.json();
  if (!r.ok) throw Error(j.error);
  return j;
}
async function act(button, fn) {
  button.disabled = true;
  try { await fn(); } catch (e) { say(e.message); }
  button.disabled = false;
}
const send = async (path, body, done) => { data = await api('autopilot/' + path, body); render(true); say(done); };
const when = utc => new Date(utc.replace(' ', 'T') + 'Z').toLocaleString('th-TH', { dateStyle: 'medium', timeStyle: 'short' });
const link = (text, href, parent) => { const a = el('a', text, parent); a.href = href; a.target = '_blank'; a.rel = 'noopener noreferrer'; return a; };
const empty = (list, text) => { if (!list.children.length) el('li', text, list, 'mute'); };

const LIMITS = [['app', 'แอป (App)'], ['buc', 'เพจ (Pages)'], ['page', 'เพจ (Page)']];
function renderUsage() {
  const u = data.usage, box = $('usage');
  box.replaceChildren();
  for (const [key, label] of LIMITS) {
    const v = u?.[key];
    if (!v) continue;
    const top = Math.max(v.call_count, v.total_time, v.total_cputime);
    const li = el('li', '', box, 'use ' + (top >= 85 ? 'bad' : top >= 60 ? 'warn' : 'ok'));
    const row = el('div', '', li, 'usehead');
    el('span', label, row);
    el('strong', Math.round(top) + '%', row);
    const bar = el('div', '', li, 'bar'); el('i', '', bar).style.width = Math.min(100, top) + '%';
    el('small', 'คำเรียก ' + Math.round(v.call_count) + '% · เวลา ' + Math.round(v.total_time) + '% · CPU ' + Math.round(v.total_cputime) + '%' + (v.wait ? ' · รอ ~' + v.wait + ' นาที' : ''), li);
    if (top >= 85) el('small', top >= 100 ? 'เต็มแล้ว Meta อาจบล็อกชั่วคราว งดโพสต์สักพัก' : 'ใกล้เต็ม ควรลดจำนวนโพสต์ต่อวัน', li, 'warnmsg');
  }
  empty(box, 'Meta ยังไม่ส่งตัวเลข (ส่งเมื่อมีการเรียกมากพอ) กดเช็กใหม่หลังโพสต์แล้ว');
  $('usage-at').textContent = u?.at ? 'เช็กล่าสุด ' + new Date(u.at).toLocaleString('th-TH', { dateStyle: 'medium', timeStyle: 'short' }) : '';
}
const baht = n => '฿' + Number(n).toLocaleString('th-TH', { maximumFractionDigits: 2 });
function chips(p, parent) {
  const row = el('div', '', parent, 'chips');
  const add = (text, cls, title) => { const c = el('span', text, row, 'chip ' + cls); if (title) c.title = title; };
  if (p.price != null) add('ราคา ' + baht(p.price), 'price');
  if (p.commission != null) add('ค่าคอม ~' + baht(p.commission), 'money', 'ราคา x อัตราค่าคอมที่ใส่ไว้');
  if (p.demand != null) add(p.demand >= 4 ? 'ขายง่าย กระแสดี' : p.demand === 3 ? 'ความต้องการปานกลาง' : 'ความต้องการต่ำ', p.demand >= 4 ? 'high' : p.demand === 3 ? 'mid' : 'low', 'AI ประเมินจากแหล่งข้อมูล ' + p.demand + '/5');
  if (p.sales != null) add('ขายแล้ว ' + Number(p.sales).toLocaleString('th-TH'), 'price');
  if (p.level) add(p.level === 'high' ? 'โอกาสทำกำไรสูง' : p.level === 'mid' ? 'โอกาสทำกำไรกลาง' : 'โอกาสทำกำไรต่ำ', p.level, 'ประเมินจากข้อมูลที่มี ไม่ใช่ตัวเลขรับประกัน');
  if (p.thin) add('ข้อมูลยังน้อย เช็คราคาเองก่อน', 'thin');
}
function thumb(p, parent) {
  if (!p.thumb) return;
  const i = el('img', '', parent, 'thumb'); i.src = p.thumb; i.alt = ''; i.loading = 'lazy'; i.referrerPolicy = 'no-referrer';
}
// shrink to a JPEG of at most 1080px (base64)
async function shrink(file) {
  const img = await createImageBitmap(file);
  const scale = Math.min(1, 1080 / Math.max(img.width, img.height));
  const c = document.createElement('canvas');
  c.width = Math.round(img.width * scale); c.height = Math.round(img.height * scale);
  const g = c.getContext('2d');
  g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height); g.drawImage(img, 0, 0, c.width, c.height);
  return c.toDataURL('image/jpeg', 0.85).split(',')[1];
}
function uploader(p, parent) {
  const ai = el('button', p.ai ? 'เลิกใช้รูป AI' : 'AI สร้างรูป', parent, 'quiet');
  ai.onclick = () => act(ai, async () => {
    if (!p.ai && p.photos.length && !confirm('รูปที่แนบไว้จะถูกลบ ใช้รูป AI แทนใช่ไหม?')) return;
    if (!p.ai) say('AI กำลังสร้างรูป รอสักครู่');
    ai.blur();
    await send('ai', { product_id: p.id, on: !p.ai }, p.ai ? 'แนบรูปเองได้แล้ว' : 'สร้างรูปแล้ว');
  });
  const web = el('button', 'ดึงรูปจากเว็บ', parent, 'quiet');
  web.onclick = () => act(web, async () => { web.blur(); say('กำลังหารูป'); await send('web', { product_id: p.id }, 'ได้รูปแล้ว แตะรูปที่ไม่ตรงเพื่อเอาออก'); });
  if (p.ai) return;
  const input = el('input', '', parent); input.type = 'file'; input.accept = 'image/*'; input.hidden = true;
  const b = el('button', '+ รูป', parent, 'quiet');
  input.multiple = true;
  b.onclick = () => input.click();
  input.onchange = () => act(b, async () => {
    for (const file of [...input.files].slice(0, 6)) await api('upload/' + p.id, { data: await shrink(file) });
    input.value = '';
    b.blur();
    await refresh(true);
    say('แนบรูปแล้ว');
  });
}
const shown = list => filter ? list.filter(p => p.cat === filter) : list;
function renderFilters() {
  const waitingBy = c => data.waiting.filter(p => p.cat === c).length;
  const pick = $('cat-pick'), chosen = pick.value;
  pick.replaceChildren(new Option('เลือกหมวดสินค้า', ''));
  for (const c of data.categories.filter(c => c !== 'อื่นๆ')) { const n = waitingBy(c); pick.add(new Option(n ? c + ' · รอลิงก์ ' + n : c, c)); }
  pick.value = chosen;
  for (const id of ['f-queued', 'f-results', 'm-cat']) {
    const sel = $(id);
    if (!sel.options.length) for (const c of id === 'm-cat' ? data.categories : ['', ...data.categories]) sel.add(new Option(c || 'ทุกหมวด', c));
    if (id !== 'm-cat') {
      sel.value = filter;
      sel.onchange = () => { filter = sel.value; render(true); };
    }
  }
}
let searching = false;
async function search(category, keyword) {
  if (searching) return;
  searching = true;
  const all = [...document.querySelectorAll('#cat-go, #auto-find, #find, #cat-pick')];
  all.forEach(b => { b.disabled = true; });
  try { say('กำลังหาสินค้า อาจใช้เวลา 1-2 นาที'); await send('find', { category, keyword, price: $('price').value }, keyword ? 'ค้นหาเสร็จแล้ว' : category ? 'ค้นหาในหมวด ' + category + ' เสร็จแล้ว' : 'ค้นหาเสร็จแล้ว'); }
  catch (e) { say(e.message); }
  searching = false;
  all.forEach(b => { b.disabled = false; });
}
function gallery(p, parent) {
  if (p.web.length && !p.photos.length) {
    const box = el('div', '', parent, 'gallery web');
    for (const w of p.web) {
      const b = el('button', '', box, 'shot'); b.setAttribute('aria-label', 'เอารูปนี้ออก');
      const i = el('img', '', b); i.src = w.url; i.alt = ''; i.loading = 'lazy'; i.referrerPolicy = 'no-referrer';
      b.onclick = () => act(b, async () => { if (!confirm('เอารูปนี้ออก?')) return; b.blur(); await send('web', { product_id: p.id, remove: w.id }, 'เอาออกแล้ว'); });
    }
  }
  if (!p.photos.length) return;
  const row = el('div', '', parent, 'gallery');
  for (const id of p.photos) {
    const b = el('button', '', row, 'shot'); b.setAttribute('aria-label', 'ลบรูป');
    const i = el('img', '', b); i.src = '/api/photo/' + id; i.alt = '';
    b.onclick = () => act(b, async () => { if (!confirm('ลบรูปนี้?')) return; await api('photo/' + id, {}); b.blur(); await refresh(true); });
  }
}
function editor(p, li) {
  const box = el('details', '', li, 'edit');
  box.open = !!typed['open' + p.id];
  box.ontoggle = () => { typed['open' + p.id] = box.open; };
  el('summary', 'แก้ไขก่อนโพสต์', box);
  const field = (key, label, value, tag = 'input') => {
    el('small', label, box);
    const i = el(tag, '', box); i.setAttribute('aria-label', label);
    i.value = typed[p.id + key] ?? value;
    i.oninput = () => { typed[p.id + key] = i.value; };
    return i;
  };
  const f = { name: field('n', 'ชื่อสินค้า', p.name), price: field('p', 'ราคา (บาท)', p.price ?? ''), url: field('u', 'ลิงก์ affiliate', p.link),
    facts: field('f', 'ข้อมูลสินค้า', p.facts, 'textarea'), caption: field('c', 'แคปชัน (เว้นว่าง = AI เขียนตอนโพสต์)', p.caption, 'textarea') };
  const row = el('div', '', box, 'actions');
  const ai = el('button', 'ให้ AI ร่าง', row, 'quiet');
  ai.onclick = () => act(ai, async () => { const r = await api('products/' + p.id + '/caption', {}); f.caption.value = typed[p.id + 'c'] = r.caption; });
  const save = el('button', 'บันทึก', row);
  save.onclick = () => act(save, async () => {
    await send('edit', { product_id: p.id, ...Object.fromEntries(Object.entries(f).map(([k, i]) => [k, i.value])) }, 'บันทึกแล้ว');
    for (const k of 'npufc') delete typed[p.id + k];
  });
}
function renderWaiting() {
  const list = $('waiting');
  list.replaceChildren();
  for (const p of data.waiting) {
    const li = el('li', '', list, 'ask');
    thumb(p, li);
    el('strong', p.name, li);
    gallery(p, li);
    chips(p, li);
    if (p.facts) el('small', p.facts, li);
    const tools = el('div', '', li, 'actions');
    if (p.product_url) link('หน้าสินค้า', p.product_url, tools);
    link('ค้นชื่อนี้ใน Shopee', 'https://shopee.co.th/search?keyword=' + encodeURIComponent(p.name), tools);
    uploader(p, tools);
    const copy = el('button', 'คัดลอกชื่อ', tools, 'quiet');
    copy.onclick = () => act(copy, async () => { await navigator.clipboard.writeText(p.name); say('คัดลอกแล้ว'); });
    const field = (key, label) => {
      const i = el('input', '', li);
      i.type = 'url'; i.placeholder = label; i.setAttribute('aria-label', label + ' ' + p.name);
      i.value = typed[p.id + key] || '';
      i.oninput = () => { typed[p.id + key] = i.value; };
      return i;
    };
    const url = field('url', 'วางลิงก์ affiliate (https://)');
    const row = el('div', '', li, 'actions');
    const skip = el('button', 'ไม่เอาสินค้านี้', row, 'quiet');
    skip.onclick = () => act(skip, () => send('skip', { product_id: p.id }, 'ข้ามแล้ว'));
    const save = el('button', 'บันทึกลิงก์', row);
    save.onclick = () => act(save, async () => {
      if (!url.value) throw Error('วางลิงก์ก่อน');
      await send('link', { product_id: p.id, url: url.value }, 'บันทึกแล้ว เข้าคิวโพสต์');
      delete typed[p.id + 'url'];
    });
  }
  empty(list, 'ยังไม่มีสินค้ารอลิงก์');
}

function render(force) {
  const { ready } = data;
  document.querySelector('.stats').classList.remove('loading');
  countTo($('n-published'), data.published); countTo($('n-waiting'), data.waiting.length); countTo($('n-queued'), data.queued.length);
  skew = data.now - Date.now();
  renderNext();
  renderFilters();
  const problem = !data.enabled ? 'ระบบหยุดอยู่ กดเปิดระบบได้ที่หน้าภาพรวม' : !ready.ai || !ready.facebook ? 'ยังตั้งค่าไม่ครบ ระบบจึงยังโพสต์ไม่ได้ ดูความพร้อมของระบบด้านล่าง' : '';
  $('alert').textContent = problem;
  $('alert').hidden = !problem;
  // do not rebuild the form while the user is typing in it
  if (force || !$('waiting').contains(document.activeElement)) renderWaiting();
  $('c-waiting').textContent = data.waiting.length;
  $('c-queued').textContent = data.queued.length;
  $('c-results').textContent = data.results.length;

  if (force || !$('queued').contains(document.activeElement)) {
  $('queued').replaceChildren();
  for (const p of shown(data.queued)) { const li = el('li', '', $('queued')); thumb(p, li); el('strong', p.name, li); gallery(p, li); chips(p, li); editor(p, li); const row = el('div', '', li, 'actions');
    uploader(p, row);
    const cancel = el('button', 'ยกเลิกโพสต์นี้', row, 'quiet');
    cancel.onclick = () => act(cancel, async () => { if (confirm('เอา "' + p.name + '" ออกจากคิว?')) await send('skip', { product_id: p.id }, 'ยกเลิกแล้ว'); });
  }
  empty($('queued'), 'ยังไม่มีสินค้ารอโพสต์');
  }

  $('results').replaceChildren();
  for (const r of shown(data.results)) {
    const li = el('li', '', $('results'), 'post');
    if (r.image_url) { const i = el('img', '', li); i.src = r.image_url; i.alt = ''; i.referrerPolicy = 'no-referrer'; }
    else el('span', '', li, 'noimg');
    const text = el('div', '', li);
    el('strong', r.name, text);
    el('small', when(r.published_at), text);
    if (r.post_url) link('เปิดโพสต์', r.post_url, li);
  }
  empty($('results'), 'ยังไม่มีโพสต์');

  $('state').textContent = !data.enabled ? 'ระบบหยุดอยู่' : data.busy ? 'ระบบกำลังทำงาน' : 'ระบบเปิดอยู่';
  if (data.note) el('small', data.note, $('state'));
  $('toggle').textContent = data.enabled ? 'หยุดระบบ' : 'เปิดระบบ';
  $('toggle').className = data.enabled ? 'quiet' : '';
  $('side-state').textContent = !data.enabled ? 'ระบบหยุดอยู่' : data.busy ? 'ระบบกำลังทำงาน' : !ready.ai || !ready.facebook ? 'ตั้งค่ายังไม่ครบ' : 'ระบบเปิดอยู่';
  $('side-dot').className = 'dot ' + (!data.enabled ? 'off' : data.busy ? 'busy' : !ready.ai || !ready.facebook ? 'warn' : 'on');
  if (document.activeElement !== $('price')) $('price').value = data.priceRange;
  $('perday').value = data.per_day;
  $('perday').disabled = data.times.length > 0;
  if (document.activeElement !== $('times')) $('times').value = data.times.join(', ');
  $('fb-on').hidden = !data.page;
  $('fb-off').hidden = !!data.page;
  if (data.page) {
    $('fb-name').textContent = data.page.name || 'เชื่อมต่อแล้ว (ตั้งค่าจากเซิร์ฟเวอร์)';
    $('fb-page').textContent = 'Page ID ' + data.page.id;
  }
  $('usage-box').hidden = !data.page;
  if (data.page) renderUsage();
  $('ready').replaceChildren();
  for (const [ok, name, fix] of [[ready.ai, 'Workers AI', 'ผูก [ai] ใน wrangler.toml'], [ready.search, 'ค้นเว็บและหารูป', 'ตั้ง secret TAVILY_API_KEY'], [ready.facebook, 'Facebook Page', 'ใส่ Page ID และ Token ด้านล่าง']]) {
    el('li', name + (ok ? ': พร้อม' : ': ยังไม่พร้อม (' + fix + ')'), $('ready'), 'log' + (ok ? '' : ' bad'));
  }
  $('c-ready').textContent = [ready.ai, ready.search, ready.facebook].filter(Boolean).length + '/3';
  $('c-logs').textContent = data.logs.length;
  $('logs').replaceChildren();
  for (const l of data.logs) {
    const li = el('li', '', $('logs'), 'log' + (l.ok ? '' : ' bad'));
    const text = el('div', l.message, li);
    el('small', (l.kind === 'post' ? 'โพสต์' : 'หาสินค้า') + ', ' + when(l.created_at), text);
  }
  empty($('logs'), 'ยังไม่มี log');
}

const PAGES = ['home', 'find', 'waiting', 'queued', 'posted', 'schedule', 'page', 'logs', 'settings'];
const ALIAS = { dashboard: 'home', service: 'page', analysis: 'home' }; // old bookmarks
const curPage = () => { const h = location.hash.slice(1), p = ALIAS[h] || h; return PAGES.includes(p) ? p : 'home'; };
const side = $('side'), menuBtn = $('menu'), wide = matchMedia('(min-width:1024px)');
function setSide(open) {
  open = open && !wide.matches;
  const was = document.body.classList.contains('side-open'), hadFocus = side.contains(document.activeElement);
  document.body.classList.toggle('side-open', open);
  menuBtn.setAttribute('aria-expanded', String(open));
  side.inert = !open && !wide.matches;
  if (open && !was) (side.querySelector('a[aria-current]') || side.querySelector('a')).focus({ preventScroll: true });
  if (!open && was && hadFocus) menuBtn.focus({ preventScroll: true });
}
const openSide = () => setSide(true), closeSide = () => setSide(false);
menuBtn.onclick = () => setSide(!document.body.classList.contains('side-open'));
$('side-close').onclick = closeSide;
$('scrim').onclick = closeSide;
side.addEventListener('click', ev => { if (ev.target.closest('a')) closeSide(); });
addEventListener('keydown', ev => { if (ev.key === 'Escape' && document.body.classList.contains('side-open')) closeSide(); });
wide.onchange = () => setSide(false);
side.inert = !wide.matches;
let routed = false;
function route() {
  const page = curPage();
  for (const s of document.querySelectorAll('main > section')) s.hidden = s.id !== 'pg-' + page;
  for (const a of side.querySelectorAll('nav a')) {
    if (a.hash === '#' + page) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current');
  }
  closeSide();
  scrollTo({ top: 0 });
  if (routed) $('pg-' + page).querySelector('h1')?.focus({ preventScroll: true });
  routed = true;
}
const refresh = async force => { data = await api('autopilot'); render(force); };
const WHY = { off: 'ระบบหยุดอยู่ กดเปิดระบบที่หน้าภาพรวม', no_link: 'ยังไม่มีสินค้าที่มีลิงก์ จึงไม่มีอะไรให้โพสต์', no_facebook: 'ยังไม่ได้เชื่อมเพจ Facebook ไปที่เมนู เพจ Facebook' };
const SKIP = { off: 'ระบบหยุดอยู่ เปิดระบบก่อน', busy: 'ระบบกำลังโพสต์อยู่ รอสักครู่', waiting_link: 'ไม่มีสินค้าที่มีลิงก์พร้อมโพสต์', no_facebook: 'ยังตั้งค่า Facebook ไม่ครบ' };
const clock = ms => { const s = Math.max(0, Math.floor(ms / 1000)), p = n => String(n).padStart(2, '0'); return p(Math.floor(s / 3600)) + ':' + p(Math.floor(s % 3600 / 60)) + ':' + p(s % 60); };
function renderNext() {
  const n = data.next;
  $('postnow').disabled = !data.enabled || data.busy;
  $('next-why').textContent = n.at ? 'ระบบเช็กทุก 15 นาที ตามเวลาและโควตาต่อวัน' : WHY[n.why] || '';
  clearInterval(tick1);
  $('next-time').classList.remove('long');
  if (!n.at) { $('next-time').textContent = '-'; return; }
  const left = () => Date.parse(n.at) - (Date.now() + skew);
  const draw = () => {
    const ms = left();
    $('next-time').textContent = data.busy ? 'กำลังโพสต์…' : ms > 0 ? 'อีก ' + clock(ms) : 'ถึงเวลาแล้ว รอรอบเช็กถัดไป';
    $('next-time').classList.toggle('long', ms <= 0 || data.busy);
    // once the time has passed, look again now and then so the page follows what the system did
    if (ms <= 0 && Date.now() - refreshed > 30000) { refreshed = Date.now(); refresh(false).catch(() => {}); }
  };
  draw();
  tick1 = setInterval(draw, 1000);
}

refresh(true).catch(e => say(e.message));
$('find').onclick = () => { if (!$('keyword').value.trim()) return say('พิมพ์ชื่อสินค้าก่อน'); search('', $('keyword').value); };
$('auto-find').onclick = () => search('', '');
$('cat-go').onclick = () => { const c = $('cat-pick').value; if (!c) return say('เลือกหมวดก่อน'); search(c, ''); };
$('postnow').onclick = () => act($('postnow'), async () => {
  if (!confirm('ให้ AI โพสต์สินค้าขึ้นเพจ Facebook ตอนนี้เลยใช่ไหม? ข้ามเวลารอและโควตาต่อวัน')) return;
  say('กำลังให้ AI เขียนแคปชันและโพสต์ อาจใช้เวลาครึ่งนาที');
  data = await api('autopilot/now', {});
  render(true);
  const r = data.result || {};
  say(r.skipped ? SKIP[r.skipped] || 'ยังโพสต์ไม่ได้' : r.status === 'failed' ? 'โพสต์ไม่สำเร็จ: ' + r.message : r.message || 'โพสต์แล้ว');
});
$('toggle').onclick = () => act($('toggle'), () => send(data.enabled ? 'stop' : 'start', {}, 'บันทึกแล้ว'));
$('perday').onchange = () => act($('perday'), () => send('config', { per_day: Number($('perday').value) }, 'บันทึกแล้ว'));
$('fb-save').onclick = () => act($('fb-save'), async () => {
  const r = await api('facebook', { page_id: $('fb-id').value, page_token: $('fb-token').value });
  $('fb-token').value = '';
  await refresh(true);
  say('เชื่อมเพจ ' + r.page_name + ' แล้ว');
});
$('usage-check').onclick = () => act($('usage-check'), async () => { const r = await api('facebook/usage', {}); data.usage = r.usage; renderUsage(); say('เช็กโควตาแล้ว'); });
$('fb-out').onclick = () => act($('fb-out'), async () => {
  if (!confirm('ออกจากระบบเพจนี้ใช่ไหม? ระบบจะหยุดโพสต์จนกว่าจะบันทึกเพจใหม่')) return;
  await api('facebook/logout', {});
  await refresh(true);
  say('ออกจากระบบเพจแล้ว');
});
$('times-save').onclick = () => act($('times-save'), () => send('times', { times: $('times').value }, 'บันทึกเวลาแล้ว'));
for (const what of ['results', 'logs']) {
  const b = $('clear-' + what);
  b.onclick = () => act(b, async () => { if (confirm('เคลียร์รายการนี้จากหน้าเว็บ?')) await send('clear', { what }, 'เคลียร์แล้ว'); });
}
const shots = [];
function drawShots() {
  const box = $('m-shots');
  box.replaceChildren();
  shots.forEach((f, i) => {
    const b = el('button', '', box, 'shot'); b.type = 'button'; b.setAttribute('aria-label', 'เอารูปนี้ออก');
    const im = el('img', '', b); im.alt = ''; im.src = URL.createObjectURL(f); im.onload = () => URL.revokeObjectURL(im.src);
    b.onclick = () => { shots.splice(i, 1); drawShots(); };
  });
  $('m-pick').textContent = shots.length ? '+ รูป (' + shots.length + '/6)' : '+ แนบรูป';
}
$('m-pick').onclick = () => $('m-file').click();
$('m-file').onchange = () => { shots.push(...$('m-file').files); shots.length = Math.min(shots.length, 6); $('m-file').value = ''; drawShots(); };
$('m-save').onclick = () => act($('m-save'), async () => {
  if ($('m-name').value.trim().length < 2) throw Error('ใส่ชื่อสินค้าก่อน');
  if (!$('m-url').value.trim()) throw Error('วางลิงก์ affiliate ก่อน');
  const made = await api('autopilot/manual', { name: $('m-name').value, category: $('m-cat').value, price: $('m-price').value, url: $('m-url').value, caption: $('m-caption').value });
  try {
    for (const f of shots) await api('upload/' + made.created, { data: await shrink(f) });
    data = await api('autopilot/ready', { product_id: made.created });
  } catch (e) { throw Error('บันทึกไม่ครบ: ' + e.message + ' ลองกดบันทึกอีกครั้ง'); }
  for (const id of ['m-name', 'm-price', 'm-url', 'm-caption']) $(id).value = '';
  shots.length = 0; drawShots();
  render(true);
  location.hash = '#queued';
  say('บันทึกแล้ว รอ AI โพสต์');
});

addEventListener('hashchange', route);
route();
setInterval(() => { if (!$('app').hidden && !document.hidden) refresh().catch(() => {}); }, 30000);
