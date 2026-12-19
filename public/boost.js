// NOAR helpers: quality-of-life features layered on top of app.js (loaded right after it).
// Every feature carries its number in square brackets in a comment; FEATURES.md lists them in the same order.
// Nothing here changes what the system posts: it only makes the dashboard faster and easier to use.
(() => {
  'use strict';
  const $ = id => document.getElementById(id);
  const root = document.documentElement;
  const sleep = ms => new Promise(r => setTimeout(r, ms));
  const E = (tag, text, parent, cls) => el(tag, text ?? '', parent, cls);
  const TABS = ['dashboard', 'analysis', 'service'];
  const curTab = () => TABS.find(t => '#' + t === location.hash) || 'dashboard';
  const typing = t => !!t?.matches?.('input,textarea,select,[contenteditable]');
  const parseUtc = s => Date.parse(String(s).replace(' ', 'T') + 'Z');
  const fmt = n => Number(n).toLocaleString('th-TH');

  const ls = {
    get: (k, d) => { try { const v = localStorage.getItem('noar.' + k); return v == null ? d : JSON.parse(v); } catch { return d; } },
    set: (k, v) => { try { localStorage.setItem('noar.' + k, JSON.stringify(v)); } catch { /* private mode: just do not remember */ } },
    del: k => { try { localStorage.removeItem('noar.' + k); } catch { /* ignore */ } }
  };

  // ---------- preferences ----------
  const prefs = { theme: 'auto', font: 1, compact: false, calm: false, contrast: false, notify: false, sort: '', ...ls.get('prefs', {}) };
  const savePrefs = () => ls.set('prefs', prefs);
  function applyPrefs() {
    // [1] โหมดสว่าง/มืด/ตามเครื่อง เลือกเองได้ และจำไว้
    if (prefs.theme === 'auto') root.removeAttribute('data-theme'); else root.dataset.theme = prefs.theme;
    // [2] ปรับขนาดตัวอักษรได้ 4 ระดับ
    root.style.setProperty('--fs', prefs.font);
    // [3] โหมดกะทัดรัด แสดงข้อมูลได้มากขึ้นต่อหน้าจอ
    root.classList.toggle('compact', prefs.compact);
    // [4] ปิดแอนิเมชันทั้งหมดได้ (ประหยัดแบตและลดอาการเวียนหัว)
    root.classList.toggle('calm', prefs.calm);
    // [5] โหมดคอนทราสต์สูงสำหรับอ่านง่ายกลางแดด
    root.classList.toggle('hc', prefs.contrast);
  }
  applyPrefs();

  // ---------- core: toast, api, act ----------
  let toastTimer, undoNext = null, inflight = 0, barTimer;
  const bar = Object.assign(document.createElement('div'), { id: 'loadbar' });
  document.body.append(bar);
  $('toast').setAttribute('aria-live', 'polite');
  function busy(d) {
    inflight += d; clearTimeout(barTimer);
    // [6] แถบโหลดด้านบนขึ้นเมื่อคำขอช้ากว่า 0.6 วินาที (ไม่กะพริบตอนดึงข้อมูลเบื้องหลัง)
    if (inflight > 0) barTimer = setTimeout(() => bar.classList.add('on'), 600); else bar.classList.remove('on');
  }
  window.say = (text, action) => {
    const t = $('toast'); clearTimeout(toastTimer);
    const a = action || (undoNext && Date.now() - undoNext.t < 4000 ? undoNext : null); undoNext = null;
    t.replaceChildren();
    if (!text) return;
    E('span', text, t);
    // [7] ข้อความแจ้งเตือนมีปุ่มกระทำได้ (เช่น เลิกทำ) และอยู่นานขึ้นเมื่อมีปุ่ม
    if (a) { const b = E('button', a.label, t); b.type = 'button'; b.onclick = ev => { ev.stopPropagation(); t.replaceChildren(); a.fn(); }; }
    // [8] ข้อความผิดพลาดอยู่นานกว่าปกติ อ่านทัน
    toastTimer = setTimeout(() => t.replaceChildren(), a ? 8000 : /ไม่|ผิด|ล้ม|ขัดข้อง|ออฟไลน์|นานเกิน/.test(text) ? 6500 : 4000);
  };
  // [9] แตะข้อความแจ้งเตือนเพื่อปิดทันที
  $('toast').onclick = () => $('toast').replaceChildren();

  window.api = async (path, body) => {
    busy(1);
    try {
      for (let n = 0; ; n++) {
        try {
          const ctl = new AbortController(), to = setTimeout(() => ctl.abort(), 170000);
          let r;
          try { r = await fetch('/api/' + path, { method: body ? 'POST' : 'GET', body: body && JSON.stringify(body), signal: ctl.signal }); } finally { clearTimeout(to); }
          let j;
          // [10] ถ้าเซสชันหมดอายุ (ได้หน้า HTML แทน JSON) บอกให้โหลดหน้าใหม่ แทนข้อความแปลกๆ
          try { j = await r.json(); } catch { throw Error(r.ok ? 'เซิร์ฟเวอร์ตอบกลับไม่ถูกต้อง' : 'เซสชันอาจหมดอายุ ลองโหลดหน้านี้ใหม่'); }
          if (!r.ok) throw Error(j.error || 'ผิดพลาด');
          if (path === 'autopilot/skip' && body?.product_id) undoNext = { t: Date.now(), label: 'เลิกทำ', fn: () => undo([body.product_id]) };
          return j;
        } catch (e) {
          // [11] ยกเลิกคำขอที่ค้างเกิน 170 วินาทีและบอกสาเหตุ
          if (e.name === 'AbortError') throw Error('รอนานเกินไป ลองใหม่อีกครั้ง');
          // [12] ดึงข้อมูล (GET) ลองใหม่อัตโนมัติ 1 ครั้งเมื่อเน็ตสะดุด (ไม่ลองซ้ำการบันทึก จึงไม่เกิดรายการซ้ำ)
          if (e instanceof TypeError && !body && n < 1) { await sleep(800); continue; }
          // [13] ข้อความเมื่อเน็ตหลุดชัดเจน แยกออฟไลน์ออกจากเซิร์ฟเวอร์ล่ม
          if (e instanceof TypeError) throw Error(navigator.onLine ? 'เชื่อมต่อเซิร์ฟเวอร์ไม่ได้' : 'ออฟไลน์อยู่ ตรวจอินเทอร์เน็ตแล้วลองใหม่');
          throw e;
        }
      }
    } finally { busy(-1); }
  };
  // [14] ปุ่มที่กำลังทำงานแสดงวงหมุนและกันกดซ้ำ
  window.act = async (button, fn) => {
    if (button.disabled) return;
    button.disabled = true; button.setAttribute('aria-busy', 'true');
    try { await fn(); } catch (e) { say(e.message); }
    button.disabled = false; button.removeAttribute('aria-busy');
  };
  async function undo(ids) {
    try { data = await api('autopilot/restore', { product_ids: ids }); render(true); say('คืนรายการแล้ว'); } catch (e) { say(e.message); }
  }

  // ---------- small utilities ----------
  async function copy(text, ok = 'คัดลอกแล้ว') {
    try { await navigator.clipboard.writeText(text); } catch {
      const t = Object.assign(document.createElement('textarea'), { value: text }); t.style.cssText = 'position:fixed;opacity:0';
      document.body.append(t); t.select(); const done = document.execCommand('copy'); t.remove();
      if (!done) return say('คัดลอกไม่ได้ ลองกดค้างที่ข้อความแล้วคัดลอกเอง');
    }
    say(ok);
  }
  // [15] ไฟล์ CSV กันสูตรแฝง (เซลล์ที่ขึ้นต้นด้วย = + - @ ถูกกัน) และใส่ BOM ให้ Excel อ่านภาษาไทยได้
  const cell = v => { let s = v == null ? '' : String(v); if (/^[=+\-@\t\r]/.test(s)) s = "'" + s; return /[",\n\r]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s; };
  const toCsv = (head, rows) => [head, ...rows].map(r => r.map(cell).join(',')).join('\r\n');
  const stamp = () => new Date(Date.now() + 7 * 3600e3).toISOString().slice(0, 10);
  function download(name, text, type = 'text/csv') {
    const a = Object.assign(document.createElement('a'), { href: URL.createObjectURL(new Blob(['\ufeff' + text], { type: type + ';charset=utf-8' })), download: name });
    document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 4000);
  }
  function ago(s) {
    const m = Math.round((Date.now() - parseUtc(s)) / 60000);
    if (!(m >= 0)) return '';
    if (m < 1) return 'เมื่อสักครู่';
    if (m < 60) return m + ' นาทีที่แล้ว';
    const h = Math.floor(m / 60);
    return h < 24 ? h + ' ชั่วโมงที่แล้ว' : Math.floor(h / 24) + ' วันที่แล้ว';
  }
  const openFold = (id, scroll = true) => { const d = $(id); if (!d || d.hidden) return; d.open = true; if (scroll) d.scrollIntoView({ behavior: 'smooth', block: 'start' }); };
  const go = tab => { location.hash = '#' + tab; };
  const goal = () => (data.times.length || data.per_day);

  // ---------- extra markup ----------
  const hero = document.querySelector('#dashboard .hero');
  const stats = document.querySelector('#dashboard .stats');

  // [16] ช่องค้นหาในรายการทั้งหมดของแดชบอร์ด (สินค้ารอลิงก์ รอโพสต์ โพสต์แล้ว) กด / เพื่อโฟกัส
  const qrow = document.createElement('div'); qrow.className = 'qrow rv in';
  const q = E('input', '', qrow); q.id = 'q'; q.type = 'search'; q.placeholder = 'ค้นหาสินค้าในรายการ (กด / )'; q.setAttribute('aria-label', 'ค้นหาสินค้าในรายการ'); q.autocomplete = 'off';
  const qmeta = E('div', '', qrow, 'qmeta');
  E('small', '', qmeta).id = 'q-note';
  const upd = E('small', '', qmeta); upd.id = 'upd';
  // [17] ปุ่มขยาย/พับทุกกล่องในหน้าเดียว
  const foldAll = E('button', 'ขยายทั้งหมด', qmeta, 'linklike'); foldAll.type = 'button';
  const foldNone = E('button', 'พับทั้งหมด', qmeta, 'linklike'); foldNone.type = 'button';
  hero.after(qrow);
  foldAll.onclick = () => { for (const d of document.querySelectorAll('#' + curTab() + ' details.fold')) if (!d.hidden) d.open = true; };
  foldNone.onclick = () => { for (const d of document.querySelectorAll('#' + curTab() + ' details.fold')) d.open = false; };

  // [18] รายการคำแนะนำอัจฉริยะใต้หัวข้อ บอกสิ่งที่ควรทำถัดไป
  const tips = E('ul', '', hero); tips.id = 'tips'; tips.className = 'tips';

  // [19] ปุ่มรีเฟรชข้อมูลที่แถบบน (หมุนระหว่างโหลด)
  const rf = E('button', '↻', document.querySelector('header.top'), 'icon'); rf.id = 'rf'; rf.type = 'button'; rf.title = 'รีเฟรช (กด r)'; rf.setAttribute('aria-label', 'รีเฟรชข้อมูล');
  async function refreshAll() {
    rf.classList.add('spin');
    try { await refresh(true); if (curTab() === 'analysis') await loadAnalysis(true); await loadStats(true); say('อัปเดตแล้ว'); } catch (e) { say(e.message); }
    rf.classList.remove('spin');
  }
  rf.onclick = refreshAll;

  // [20] ลิงก์ข้ามไปเนื้อหาหลักสำหรับคนใช้คีย์บอร์ดหรือโปรแกรมอ่านหน้าจอ
  const skip = Object.assign(document.createElement('a'), { className: 'skip', href: '#app', textContent: 'ข้ามไปเนื้อหา' });
  skip.onclick = ev => { ev.preventDefault(); $('app').setAttribute('tabindex', '-1'); $('app').focus(); };
  document.body.prepend(skip);

  // [21] แบนเนอร์เตือนเมื่อออฟไลน์ และหายเองเมื่อกลับมาออนไลน์พร้อมรีเฟรช
  const net = E('div', 'ออฟไลน์อยู่ ข้อมูลที่เห็นอาจไม่ล่าสุด', document.body); net.id = 'net'; net.hidden = navigator.onLine;
  addEventListener('offline', () => { net.hidden = false; });
  addEventListener('online', () => { net.hidden = true; refresh(false).catch(() => {}); });

  // [22] ปุ่มกลับขึ้นบนสุดเมื่อเลื่อนลงไปไกล
  const top = E('button', '↑', document.body, 'icon'); top.id = 'totop'; top.type = 'button'; top.hidden = true; top.setAttribute('aria-label', 'กลับขึ้นบน');
  top.onclick = () => scrollTo({ top: 0, behavior: 'smooth' });
  const pos = {}; let tab = curTab();
  addEventListener('scroll', () => { pos[tab] = scrollY; top.hidden = scrollY < 700; }, { passive: true });

  // ---------- sort / filter controls inside the existing folds ----------
  const SORTS_UI = [['', 'เรียงตามระบบ'], ['price-asc', 'ราคาน้อย → มาก'], ['price-desc', 'ราคามาก → น้อย'], ['comm-desc', 'ค่าคอมสูงสุดก่อน'], ['demand-desc', 'กระแสดีก่อน'], ['name', 'ชื่อ ก → ฮ']];
  const cmp = { '': (a, b) => a._i - b._i, 'price-asc': (a, b) => (a.price ?? 1e12) - (b.price ?? 1e12), 'price-desc': (a, b) => (b.price ?? -1) - (a.price ?? -1), 'comm-desc': (a, b) => (b.commission ?? -1) - (a.commission ?? -1), 'demand-desc': (a, b) => (b.demand ?? -1) - (a.demand ?? -1), name: (a, b) => a.name.localeCompare(b.name, 'th') };
  const sortSelects = [];
  function makeSelect(parent, id, label, options, value, onchange) {
    const s = E('select', '', parent); s.id = id; s.setAttribute('aria-label', label);
    for (const [v, t] of options) s.add(new Option(t, v));
    s.value = value; s.onchange = () => onchange(s.value);
    return s;
  }
  // [23] เรียงสินค้า (รอลิงก์/รอโพสต์) ตามราคา ค่าคอม กระแส หรือชื่อ และจำค่าที่เลือกไว้
  const onSort = v => { prefs.sort = v; savePrefs(); for (const s of sortSelects) s.value = v; render(true); };
  const bulk = document.createElement('div'); bulk.id = 'bulk'; bulk.className = 'fold-body';
  $('waiting').before(bulk);
  sortSelects.push(makeSelect(bulk, 'sort-waiting', 'เรียงสินค้ารอลิงก์', SORTS_UI, prefs.sort, onSort));
  const qbody = $('queued-box').querySelector('.fold-body');
  qbody.classList.add('actions');
  sortSelects.push(makeSelect(qbody, 'sort-queued', 'เรียงสินค้ารอโพสต์', SORTS_UI, prefs.sort, onSort));
  // [24] กรองสินค้ารอโพสต์ตามสถานะรูป/แคปชัน
  const qstate = makeSelect(qbody, 'qf-state', 'กรองตามสถานะ', [['', 'ทุกสถานะ'], ['photo', 'มีรูปแล้ว'], ['nophoto', 'ยังไม่มีรูป'], ['caption', 'มีแคปชันเอง'], ['nocaption', 'ให้ AI เขียนแคปชัน']], '', () => applyFilters());
  // [25] กรองโพสต์ที่เผยแพร่แล้วตามช่วงเวลา (วันนี้ / 7 วัน / 30 วัน)
  const rbody = $('results-box').querySelector('.fold-body');
  const rrange = makeSelect(rbody, 'rf-range', 'ช่วงเวลา', [['', 'ทุกช่วงเวลา'], ['1', 'วันนี้ (24 ชม.)'], ['7', '7 วันล่าสุด'], ['30', '30 วันล่าสุด']], '', () => applyFilters());
  // [26] ปุ่มล้างตัวกรองทั้งหมดในครั้งเดียว (ค้นหา หมวด สถานะ ช่วงเวลา)
  const clearF = E('button', 'ล้างตัวกรอง', qmeta, 'linklike'); clearF.type = 'button'; clearF.hidden = true;
  clearF.onclick = () => { q.value = ''; qstate.value = ''; rrange.value = ''; if (filter) { filter = ''; render(true); } applyFilters(); };

  const match = (kind, p, li) => {
    const needle = q.value.trim().toLowerCase();
    if (needle && !(li.dataset.k ||= li.textContent.toLowerCase()).includes(needle)) return false;
    if (kind === 'queued') {
      const s = qstate.value;
      if (s === 'photo' && !(p.photos.length || p.web.length || p.ai)) return false;
      if (s === 'nophoto' && (p.photos.length || p.web.length || p.ai)) return false;
      if (s === 'caption' && !p.caption) return false;
      if (s === 'nocaption' && p.caption) return false;
    }
    if (kind === 'results' && rrange.value && Date.now() - parseUtc(p.published_at) > Number(rrange.value) * 86400e3) return false;
    return true;
  };
  function applyFilters() {
    let shownN = 0, total = 0;
    for (const [id, kind, box] of [['waiting', 'waiting', 'waiting-box'], ['queued', 'queued', 'queued-box'], ['results', 'results', 'results-box']]) {
      let vis = 0;
      for (const li of $(id).children) {
        if (!li._p) continue;
        const ok = match(kind, li._p, li); li.hidden = !ok; total++; if (ok) { vis++; shownN++; }
      }
      // [27] พิมพ์ค้นหาแล้วกล่องที่มีผลลัพธ์เปิดให้เอง
      if (q.value.trim() && vis) $(box).open = true;
    }
    const active = !!(q.value.trim() || qstate.value || rrange.value || filter);
    clearF.hidden = !active;
    // [28] บอกจำนวนที่พบ "แสดง x จาก y" เมื่อมีตัวกรอง
    $('q-note').textContent = active ? 'แสดง ' + shownN + ' จาก ' + total + ' รายการ' : '';
  }
  q.oninput = applyFilters;

  // ---------- waiting list: bulk select ----------
  const sel = new Set();
  const bbar = E('div', '', bulk, 'bulkbar'); bbar.hidden = true;
  const allLabel = E('label', '', bbar, 'pickall'); const allBox = E('input', '', allLabel); allBox.type = 'checkbox'; E('span', 'เลือกทั้งหมด', allLabel);
  const selN = E('small', '', bbar);
  const waitingRows = () => [...$('waiting').children].filter(li => li._p && !li.hidden);
  const chosen = () => data.waiting.filter(p => sel.has(p.id));
  // [29] เลือกสินค้ารอลิงก์หลายรายการพร้อมกัน พร้อมปุ่มเลือกทั้งหมด
  allBox.onchange = () => { for (const li of waitingRows()) { allBox.checked ? sel.add(li._p.id) : sel.delete(li._p.id); const c = li.querySelector('.pick input'); if (c) c.checked = allBox.checked; } drawSel(); };
  function drawSel() {
    const n = chosen().length;
    selN.textContent = n ? 'เลือก ' + n + ' รายการ' : '';
    for (const b of bbar.querySelectorAll('button')) b.disabled = !n;
    allBox.checked = n > 0 && waitingRows().every(li => sel.has(li._p.id));
  }
  // [30] คัดลอกชื่อสินค้าที่เลือกเป็นรายการ
  const bCopy = E('button', 'คัดลอกชื่อ', bbar, 'quiet'); bCopy.onclick = () => copy(chosen().map((p, i) => (i + 1) + '. ' + p.name).join('\n'), 'คัดลอก ' + chosen().length + ' ชื่อแล้ว');
  // [31] คัดลอกลิงก์ค้นหา Shopee ของสินค้าที่เลือก ไว้เปิดหาลิงก์ affiliate ทีละอัน
  const bLinks = E('button', 'คัดลอกลิงก์ค้น Shopee', bbar, 'quiet'); bLinks.onclick = () => copy(chosen().map(p => p.name + '\nhttps://shopee.co.th/search?keyword=' + encodeURIComponent(p.name)).join('\n\n'), 'คัดลอกแล้ว');
  // [32] ข้ามสินค้าที่เลือกทีเดียวหลายรายการ พร้อมปุ่มเลิกทำ
  const bSkip = E('button', 'ข้ามที่เลือก', bbar, 'quiet');
  bSkip.onclick = () => act(bSkip, async () => {
    const ids = chosen().map(p => p.id);
    if (!confirm('ข้ามสินค้า ' + ids.length + ' รายการที่เลือก?')) return;
    data = await api('autopilot/bulk-skip', { product_ids: ids }); sel.clear(); render(true);
    say('ข้ามแล้ว ' + ids.length + ' รายการ', { label: 'เลิกทำ', fn: () => undo(ids) });
  });

  // ---------- insights (server stats) ----------
  let st = null, stAt = 0;
  const ins = document.createElement('details'); ins.id = 'insights'; ins.className = 'fold rv in'; ins.open = true;
  const insHead = E('summary', '', ins); E('span', 'สถิติการโพสต์', insHead); const streakB = E('b', '', insHead);
  const kpis = E('div', '', ins, 'kpis'); kpis.id = 'kpis';
  stats.after(ins);
  async function loadStats(force) {
    if (!force && Date.now() - stAt < 45000) return;
    stAt = Date.now();
    try { st = await api('autopilot/stats'); drawInsights(); drawTips(); } catch { /* optional panel: stay quiet */ }
  }
  function drawInsights() {
    if (!st || !data) return;
    kpis.replaceChildren();
    const g = goal();
    const tile = (label, value, sub, cls = '') => { const d = E('div', '', kpis, 'kpi ' + cls); E('small', label, d); E('strong', value, d); if (sub) E('small', sub, d, 'sub2'); return d; };
    // [33] ความคืบหน้าวันนี้ เทียบเป้าโพสต์ต่อวัน พร้อมแถบ
    const t = tile('วันนี้', st.today + ' / ' + g, st.today >= g ? 'ครบเป้าแล้ว' : 'เหลืออีก ' + (g - st.today) + ' โพสต์', st.today >= g ? 'ok' : '');
    E('i', '', E('div', '', t, 'bar')).style.width = Math.min(100, st.today * 100 / Math.max(1, g)) + '%';
    // [34] จำนวนวันที่โพสต์ต่อเนื่อง (streak)
    streakB.textContent = st.streak ? 'ต่อเนื่อง ' + st.streak + ' วัน' : ''; streakB.hidden = !st.streak;
    tile('ต่อเนื่อง', st.streak + ' วัน', st.streak ? 'โพสต์ทุกวัน' : 'วันนี้ยังไม่เริ่ม');
    // [35] เทียบ 7 วันล่าสุดกับ 7 วันก่อนหน้า
    const diff = st.prev7 ? Math.round((st.last7 - st.prev7) * 100 / st.prev7) : null;
    tile('7 วันล่าสุด', st.last7 + ' โพสต์', diff == null ? 'สัปดาห์ก่อนไม่มีโพสต์' : (diff >= 0 ? '▲ ' : '▼ ') + Math.abs(diff) + '% จากสัปดาห์ก่อน', diff != null && diff < 0 ? 'bad' : '');
    // [36] ค่าเฉลี่ยโพสต์ต่อวัน
    tile('เฉลี่ยต่อวัน', String(st.avg7), 'ใน 7 วันล่าสุด');
    // [37] คำนวณว่าสินค้าในคิวพอโพสต์อีกกี่วัน
    const days = data.queued.length / Math.max(1, g);
    tile('คิวพอโพสต์อีก', days >= 10 ? '10+ วัน' : days.toFixed(1) + ' วัน', data.queued.length + ' สินค้า ที่มีลิงก์พร้อม', days < 2 ? 'bad' : '');
    // [38] อัตราโพสต์สำเร็จใน 7 วัน
    const tot = st.post_ok + st.post_fail;
    tile('โพสต์สำเร็จ', tot ? Math.round(st.post_ok * 100 / tot) + '%' : '-', tot ? st.post_ok + ' จาก ' + tot + ' ครั้ง (7 วัน)' : 'ยังไม่มีข้อมูล', tot && st.post_ok / tot < .7 ? 'bad' : '');
    // [39] กราฟแท่งโพสต์ย้อนหลัง 14 วัน
    const sp = E('div', '', kpis, 'kpi wide'); E('small', 'โพสต์ย้อนหลัง 14 วัน', sp);
    const row = E('div', '', sp, 'spark'); const mx = Math.max(1, ...st.days.map(d => d.n));
    for (const d of st.days) { const c = E('i', '', row); c.style.height = Math.max(4, d.n * 100 / mx) + '%'; c.title = d.d + ': ' + d.n + ' โพสต์'; if (!d.n) c.className = 'zero'; }
    // [40] สัดส่วนหมวดสินค้าที่โพสต์ใน 30 วัน
    if (st.by_cat.length) {
      const cb = E('div', '', kpis, 'kpi wide'); E('small', 'หมวดที่โพสต์ (30 วัน)', cb);
      const top = st.by_cat[0].n;
      for (const c of st.by_cat.slice(0, 5)) { const r = E('div', '', cb, 'catrow'); E('span', c.cat, r); E('b', String(c.n), r); E('i', '', E('div', '', r, 'bar')).style.width = c.n * 100 / top + '%'; }
    }
  }

  // ---------- smart tips ----------
  function tip(text, label, fn, cls = '') { const li = E('li', '', tips, 'tip ' + cls); E('span', text, li); if (label) { const b = E('button', label, li, 'quiet'); b.type = 'button'; b.onclick = fn; } }
  function drawTips() {
    tips.replaceChildren();
    if (!data) return;
    const g = goal(), bkkHour = new Date(Date.now() + 7 * 3600e3).getUTCHours();
    // [41] เตือนเมื่อมีสินค้ารอลิงก์แต่คิวโพสต์ว่าง (ระบบจะไม่มีอะไรโพสต์)
    if (data.enabled && !data.queued.length && data.waiting.length) tip('คิวว่าง: มีสินค้ารอลิงก์ ' + data.waiting.length + ' รายการ ใส่ลิงก์เพื่อให้ระบบมีของโพสต์', 'ไปใส่ลิงก์', () => openFold('waiting-box'), 'warn');
    // [42] เตือนเมื่อคิวเหลือน้อยกว่า 2 วัน
    else if (data.enabled && data.queued.length && data.queued.length / g < 2) tip('คิวเหลือพอโพสต์ไม่ถึง 2 วัน (' + data.queued.length + ' รายการ) ควรเพิ่มสินค้า', 'หาสินค้า', () => { $('cat-pick').scrollIntoView({ behavior: 'smooth', block: 'center' }); }, 'warn');
    // [43] เตือนเมื่อสินค้ารอลิงก์สะสมมากเกิน 10 รายการ
    if (data.waiting.length >= 10) tip('มีสินค้ารอลิงก์สะสม ' + data.waiting.length + ' รายการ เลือกอันที่ไม่สนใจแล้วกด "ข้ามที่เลือก" เพื่อเคลียร์', 'ดูรายการ', () => openFold('waiting-box'));
    // [44] เตือนเมื่อโพสต์ล้มเหลวบ่อยใน 7 วัน
    if (st && st.post_fail >= 3 && st.post_fail / (st.post_ok + st.post_fail) >= .3) tip('โพสต์ล้มเหลว ' + st.post_fail + ' ครั้งใน 7 วัน ตรวจ Page Token และ Log', 'เปิด Log', () => { go('service'); setTimeout(() => openFold('logs-box'), 100); }, 'bad');
    // [45] เตือนเมื่อโควตา Meta ใกล้เต็ม
    const u = data.usage && ['app', 'buc', 'page'].map(k => data.usage[k]).filter(Boolean).map(v => Math.max(v.call_count, v.total_time, v.total_cputime));
    if (u?.length && Math.max(...u) >= 60) tip('โควตา Meta ใช้ไป ' + Math.round(Math.max(...u)) + '% ลดจำนวนโพสต์ต่อวันหรือรอสักพัก', '', null, 'warn');
    // [46] เตือนเมื่อเลยหนึ่งทุ่มแล้ววันนี้ยังไม่มีโพสต์เลย ทั้งที่ระบบเปิดและมีของในคิว
    if (data.enabled && st && st.today === 0 && data.queued.length && bkkHour >= 18) tip('วันนี้ยังไม่มีโพสต์เลย ตรวจที่ Service หรือกด "โพสต์เลย"', '', null, 'warn');
    // [47] แจ้งสถานะยังตั้งค่าไม่ครบพร้อมปุ่มพาไปแก้
    if (!data.ready.facebook) tip('ยังไม่ได้เชื่อมเพจ Facebook ระบบจึงโพสต์ไม่ได้', 'เชื่อมเพจ', () => { go('service'); }, 'bad');
    tips.hidden = !tips.children.length;
  }

  // [48] แสดงเวลาโพสต์ 3 รอบถัดไปจากตารางเวลาที่ตั้งไว้ใต้ตัวนับถอยหลัง
  function drawSlots() {
    let s = $('slots'); if (!s) { s = E('small', '', $('next-why').parentElement); s.id = 'slots'; }
    const now = new Date(Date.now() + 7 * 3600e3), mins = now.getUTCHours() * 60 + now.getUTCMinutes();
    const m = data.times.map(t => t.split(':').map(Number)).map(([h, n]) => h * 60 + n).filter(Number.isFinite).sort((a, b) => a - b);
    const p = x => String(Math.floor(x / 60)).padStart(2, '0') + ':' + String(x % 60).padStart(2, '0');
    const list = [...m.filter(x => x > mins).map(x => 'วันนี้ ' + p(x)), ...m.map(x => 'พรุ่งนี้ ' + p(x))].slice(0, 3);
    s.textContent = list.length ? 'รอบถัดไป: ' + list.join(' · ') : '';
  }

  // ---------- render hook ----------
  const _render = window.render, _renderAnalysis = window.renderAnalysis;
  let catRestored = false;
  $('cat-pick').addEventListener('change', () => ls.set('cat', $('cat-pick').value));
  let lastKey = '', seen = null, lastPub = null, lastFilter = ls.get('filter', '');
  filter = lastFilter;
  function presort() {
    for (const list of [data.waiting, data.queued]) list.forEach((p, i) => { p._i ??= i; });
    if (filter && !data.categories.includes(filter)) filter = '';
    const c = cmp[prefs.sort] || cmp[''];
    data.waiting.sort(c); data.queued.sort(c);
  }
  window.render = function (force) {
    presort();
    // [49] ข้ามการวาดหน้าใหม่ถ้าข้อมูลไม่เปลี่ยน (ลื่นขึ้น ไม่รบกวนตอนกำลังพิมพ์)
    const key = JSON.stringify({ ...data, now: 0 });
    if (!force && key === lastKey) { stampUpdated(); return; }
    lastKey = key;
    const built = { w: force || !$('waiting').contains(document.activeElement), q: force || !$('queued').contains(document.activeElement) };
    _render(force);
    enhance(built);
  };
  const tag = (ul, items) => { [...ul.children].forEach((li, i) => { if (items[i]) li._p = items[i]; else delete li._p; }); };
  function stampUpdated() {
    // [50] แสดงเวลาที่ข้อมูลอัปเดตล่าสุด
    upd.textContent = 'อัปเดต ' + new Date().toLocaleTimeString('th-TH', { hour: '2-digit', minute: '2-digit', second: '2-digit' });
  }
  function enhance(built) {
    if (built.w) tag($('waiting'), data.waiting);
    if (built.q) tag($('queued'), shown(data.queued));
    tag($('results'), shown(data.results));
    stampUpdated();

    // [51] ไฮไลต์สินค้าที่เพิ่งเข้ามาใหม่ และเปิดกล่องรอลิงก์ให้เอง
    const ids = new Set(data.waiting.map(p => p.id));
    if (seen && built.w) {
      let fresh = 0;
      for (const li of $('waiting').children) if (li._p && !seen.has(li._p.id)) { li.classList.add('fresh'); fresh++; }
      if (fresh) $('waiting-box').open = true;
    }
    seen = ids;
    for (const id of [...sel]) if (!ids.has(id)) sel.delete(id);

    if (built.w) for (const li of $('waiting').children) {
      if (!li._p) continue;
      const lab = Object.assign(document.createElement('label'), { className: 'pick' });
      const cb = E('input', '', lab); cb.type = 'checkbox'; cb.checked = sel.has(li._p.id); cb.setAttribute('aria-label', 'เลือก ' + li._p.name);
      cb.onchange = () => { cb.checked ? sel.add(li._p.id) : sel.delete(li._p.id); drawSel(); };
      li.prepend(lab);
    }
    bbar.hidden = !data.waiting.length; $('bulk').hidden = !data.waiting.length; drawSel();

    if (built.q) for (const li of $('queued').children) {
      const p = li._p; if (!p) continue;
      const row = E('div', '', li, 'actions mini');
      // [52] ปุ่มคัดลอกลิงก์ affiliate ของสินค้าในคิว
      const cl = E('button', 'คัดลอกลิงก์', row, 'quiet'); cl.onclick = () => copy(p.link);
      // [53] ปุ่มคัดลอกแคปชันที่เขียนไว้
      if (p.caption) { const cc = E('button', 'คัดลอกแคปชัน', row, 'quiet'); cc.onclick = () => copy(p.caption); }
      // [54] ทางลัดเปิดค้นชื่อสินค้านี้บน Shopee เพื่อเช็กราคาก่อนโพสต์
      const a = E('a', 'เช็กราคาบน Shopee', row); a.href = 'https://shopee.co.th/search?keyword=' + encodeURIComponent(p.name); a.target = '_blank'; a.rel = 'noopener noreferrer';
    }
    for (const li of $('results').children) {
      const p = li._p; if (!p) continue;
      // [55] เวลาโพสต์แบบ "x นาทีที่แล้ว" พร้อมเวลาจริงเมื่อชี้/กดค้าง
      const s = li.querySelector('small'); if (s) { const abs = s.textContent; s.title = abs; s.textContent = ago(p.published_at) + ' · ' + abs; }
      // [56] ปุ่มคัดลอกลิงก์โพสต์บน Facebook
      if (p.post_url) { const b = E('button', 'คัดลอกลิงก์', li, 'quiet small'); b.onclick = () => copy(p.post_url); }
    }
    data.logs.forEach((l, i) => {
      const s = $('logs').children[i]?.querySelector('small'); if (s) s.title = s.textContent, s.textContent += ' · ' + ago(l.created_at);
    });
    // [57] ปุ่มลัดตอนรายการว่าง พาไปหาสินค้าด้วย AI
    const qe = $('queued').querySelector('li.mute');
    if (qe && !qe.querySelector('button')) { const b = E('button', 'ให้ AI หาสินค้า', qe, 'quiet'); b.onclick = () => $('cat-pick').scrollIntoView({ behavior: 'smooth', block: 'center' }); }

    // [58] ป้ายตัวเลขสินค้ารอลิงก์บนแท็บ Dashboard และจุดแดงบนแท็บ Service เมื่อระบบมีปัญหา
    const nav = [...document.querySelectorAll('nav a')];
    const badge = (a, text) => { let b = a.querySelector('.nbadge'); if (!text) return b?.remove(); b ||= E('b', '', a, 'nbadge'); b.textContent = text; };
    badge(nav[0], data.waiting.length ? String(data.waiting.length) : '');
    badge(nav[2], !data.enabled || !data.ready.ai || !data.ready.facebook ? '!' : '');
    slide(); // the pill under the active tab follows the tab's new width
    // [59] ชื่อแท็บเบราว์เซอร์แสดงจำนวนที่ต้องทำ เช่น (3) NOAR Affiliate
    document.title = (data.waiting.length ? '(' + data.waiting.length + ') ' : '') + 'NOAR Affiliate';

    // [60] แจ้งเตือนบนเดสก์ท็อปเมื่อมีโพสต์ใหม่ขึ้นเพจ (เปิดเองในตั้งค่า ใช้ได้ขณะเปิดหน้านี้ไว้)
    if (lastPub != null && data.published > lastPub && prefs.notify && 'Notification' in window && Notification.permission === 'granted') {
      try { new Notification('NOAR: โพสต์ขึ้นเพจแล้ว', { body: data.results[0]?.name || '', tag: 'noar-post' }); } catch { /* ignore */ }
    }
    lastPub = data.published;
    if (filter !== lastFilter) { lastFilter = filter; ls.set('filter', filter); }

    // [61] ภาพทั้งหมดถอดรหัสแบบไม่บล็อกหน้าจอ (decoding=async) ให้เลื่อนลื่นขึ้น
    for (const i of document.querySelectorAll('img:not([decoding])')) i.decoding = 'async';
    // [62] จำหมวดที่เลือกไว้ในช่อง "ให้ AI หาสินค้า" ครั้งล่าสุด
    if (!catRestored) { catRestored = true; const c = ls.get('cat', ''); if (c && [...$('cat-pick').options].some(o => o.value === c)) $('cat-pick').value = c; }
    _clean();
    decorateInputs();
    drawSlots(); drawTips(); drawInsights(); applyFilters();
    loadStats(false);
  }

  // ---------- inputs ----------
  const SHOPEE = /(^|\.)(shopee\.co\.th|shopee\.com|shp\.ee|shope\.ee)$/i;
  function checkUrl(inp) {
    const v = inp.value.trim(), h = inp._h; if (!h) return;
    let msg = '', cls = '';
    if (v) {
      try { const u = new URL(v); if (u.protocol !== 'https:') throw 0; msg = SHOPEE.test(u.hostname) ? 'ลิงก์ Shopee ถูกต้อง' : 'ลิงก์ใช้ได้ (ไม่ใช่โดเมน Shopee)'; cls = 'okmsg'; }
      catch { msg = 'ลิงก์ไม่ถูกต้อง ต้องขึ้นต้นด้วย https://'; cls = 'badmsg'; }
    }
    inp.setAttribute('aria-invalid', cls === 'badmsg' ? 'true' : 'false');
    h.firstChild.textContent = msg; h.firstChild.className = cls;
  }
  function autogrow(t) { t.style.height = 'auto'; t.style.height = Math.min(t.scrollHeight + 2, 420) + 'px'; }
  function counter(t) {
    if (!t._c) { t._c = document.createElement('small'); t._c.className = 'counter'; t.after(t._c); }
    const v = t.value; t._c.textContent = v ? fmt(v.length) + ' ตัวอักษร · ' + (v.match(/#\S+/g) || []).length + ' แฮชแท็ก' : '';
  }
  function decorateInputs() {
    for (const inp of document.querySelectorAll('input[type=url]')) {
      if (inp._h) continue;
      const h = document.createElement('div'); h.className = 'hint'; E('span', '', h);
      // [63] ปุ่ม "วางจากคลิปบอร์ด" ใต้ช่องลิงก์ทุกช่อง
      const b = E('button', 'วางจากคลิปบอร์ด', h, 'linklike'); b.type = 'button';
      b.onclick = async () => { try { inp.value = (await navigator.clipboard.readText()).trim(); inp.dispatchEvent(new Event('input', { bubbles: true })); inp.dispatchEvent(new Event('change', { bubbles: true })); } catch { say('วางอัตโนมัติไม่ได้ ลองกดค้างที่ช่องแล้ววาง'); } };
      inp.after(h); inp._h = h; checkUrl(inp);
    }
    // [64] ช่องข้อความยาว (แคปชัน/ข้อมูลสินค้า) ขยายความสูงอัตโนมัติ และนับตัวอักษร/แฮชแท็ก
    for (const t of document.querySelectorAll('textarea')) { autogrow(t); if (t.id === 'm-caption' || t.closest('.edit')) counter(t); }
  }
  document.addEventListener('input', ev => {
    const t = ev.target;
    // [65] ตรวจลิงก์ทันทีขณะพิมพ์ แจ้งว่าเป็น Shopee หรือผิดรูปแบบ
    if (t.type === 'url') checkUrl(t);
    if (t.tagName === 'TEXTAREA') { autogrow(t); if (t._c) counter(t); }
    if (t.closest?.('#manual')) saveDraft();
  });
  document.addEventListener('change', ev => {
    const t = ev.target;
    // [66] ตัดช่องว่าง/ขึ้นบรรทัดใหม่รอบลิงก์ และถ้าวางมาหลายลิงก์ ใช้อันแรก
    if (t.type === 'url' && t.value) {
      const parts = t.value.trim().split(/\s+/);
      if (parts.length > 1) say('พบหลายลิงก์ ใช้ลิงก์แรก');
      t.value = parts[0]; checkUrl(t);
    }
    // [67] ช่องราคารับ ฿ , บาท แล้วแปลงเป็นตัวเลขให้เอง
    if (t.id === 'm-price' || t.getAttribute?.('aria-label')?.startsWith('ราคา')) t.value = t.value.replace(/฿|บาท|,|\s/g, '');
  });

  // [68] กด Enter ที่ช่องค้นหา/ช่องลิงก์ = กดปุ่มหลักของกล่องนั้น และ Ctrl/⌘+Enter ในช่องข้อความ = บันทึก
  document.addEventListener('keydown', ev => {
    if (ev.key !== 'Enter' || ev.isComposing) return;
    const t = ev.target;
    const primary = scope => [...scope.querySelectorAll('button')].filter(b => !b.classList.contains('quiet') && !b.classList.contains('linklike')).pop();
    let b = null;
    if (t.id === 'keyword') b = $('find');
    else if (t.closest?.('#manual') && (t.tagName === 'INPUT' || ev.ctrlKey || ev.metaKey)) b = $('m-save');
    else if (t.type === 'url' && t.closest('li.ask')) b = primary(t.closest('li'));
    else if (t.tagName === 'TEXTAREA' && (ev.ctrlKey || ev.metaKey) && t.closest('.edit')) b = primary(t.closest('.edit'));
    else if (t.id === 'times') b = $('times-save');
    if (b && !b.disabled) { ev.preventDefault(); b.click(); }
  });

  // [69] จำคำค้นหาสินค้า 8 คำล่าสุด แสดงเป็นตัวเลือกใต้ช่องพิมพ์
  const dl = E('datalist', '', document.body); dl.id = 'kw-list';
  const drawKw = () => { dl.replaceChildren(); for (const k of ls.get('kw', [])) dl.append(new Option(k)); };
  $('keyword').setAttribute('list', 'kw-list'); drawKw();
  $('find').addEventListener('click', () => { const k = $('keyword').value.trim(); if (k) { ls.set('kw', [k, ...ls.get('kw', []).filter(x => x !== k)].slice(0, 8)); drawKw(); } }, true);

  // [70] บันทึกร่างฟอร์ม "ทำเอง" อัตโนมัติ ปิดหน้าไปแล้วกลับมาไม่หาย
  const MF = ['m-name', 'm-cat', 'm-price', 'm-url', 'm-caption'];
  const saveDraft = () => { const d = Object.fromEntries(MF.map(i => [i, $(i).value])); if (['m-name', 'm-price', 'm-url', 'm-caption'].some(i => d[i])) ls.set('manual', d); else ls.del('manual'); };
  const draft = ls.get('manual', null);
  if (draft && ['m-name', 'm-price', 'm-url', 'm-caption'].every(i => !$(i).value)) {
    for (const i of MF) if (draft[i] != null) $(i).value = draft[i];
    $('manual').open = true;
    queueMicrotask(() => say('กู้คืนร่างที่ยังไม่ได้บันทึก', { label: 'ล้างร่าง', fn: () => { for (const i of ['m-name', 'm-price', 'm-url', 'm-caption']) $(i).value = ''; ls.del('manual'); } }));
  }
  // saving succeeded elsewhere (app.js empties the fields): drop the stored draft too
  const _clean = () => { if (!['m-name', 'm-price', 'm-url', 'm-caption'].some(i => $(i).value)) ls.del('manual'); };

  // [71] เตือนก่อนปิดหน้าถ้ามีข้อความที่พิมพ์ค้างและยังไม่ได้บันทึก
  addEventListener('beforeunload', ev => { if (Object.entries(typed).some(([k, v]) => typeof v === 'string' && v)) { ev.preventDefault(); ev.returnValue = ''; } });

  // [72] วางรูปจากคลิปบอร์ด (Ctrl+V) หรือลากรูปมาวาง ลงฟอร์ม "ทำเอง" ได้เลย
  const addShots = files => { const imgs = [...files].filter(f => f.type.startsWith('image/')); if (!imgs.length) return false; shots.push(...imgs); shots.length = Math.min(shots.length, 6); drawShots(); $('manual').open = true; say('เพิ่ม ' + imgs.length + ' รูปในฟอร์ม "ทำเอง"'); return true; };
  document.addEventListener('paste', ev => {
    const cd = ev.clipboardData; if (!cd) return;
    if (cd.files.length && !typing(ev.target) || (cd.files.length && ev.target.closest?.('#manual'))) { if (addShots(cd.files)) ev.preventDefault(); return; }
    // [73] วางลิงก์ https ตอนไม่ได้โฟกัสช่องไหน = เติมลงฟอร์ม "ทำเอง" ให้ทันที
    const text = cd.getData('text').trim();
    if (!typing(ev.target) && /^https:\/\/\S+$/.test(text)) {
      ev.preventDefault(); go('dashboard'); $('manual').open = true; $('m-url').value = text; $('m-url').dispatchEvent(new Event('input', { bubbles: true }));
      setTimeout(() => { $('manual').scrollIntoView({ behavior: 'smooth', block: 'start' }); $('m-name').focus({ preventScroll: true }); }, 60);
      say('วางลิงก์ลงฟอร์ม "ทำเอง" แล้ว ใส่ชื่อสินค้าต่อได้เลย');
    }
  });
  $('manual').addEventListener('dragover', ev => { if ([...(ev.dataTransfer?.items || [])].some(i => i.kind === 'file')) ev.preventDefault(); });
  $('manual').addEventListener('drop', ev => { if (addShots(ev.dataTransfer.files)) ev.preventDefault(); });

  // ---------- schedule helpers ----------
  const tb = $('times-save').parentElement;
  const presets = E('div', '', tb.parentElement, 'presets');
  tb.before(presets);
  // [74] ปุ่มสำเร็จรูปตั้งเวลาโพสต์ (เช้า-เย็น / 3 รอบ / ช่วงพีค / อัตโนมัติ)
  for (const [label, v] of [['เช้า-เย็น', '09:00, 19:00'], ['3 รอบ', '09:00, 13:00, 19:00'], ['ช่วงพีค', '12:00, 18:30, 20:30'], ['อัตโนมัติ', '']]) {
    const b = E('button', label, presets, 'quiet'); b.type = 'button';
    b.onclick = () => { $('times').value = v; $('times').dispatchEvent(new Event('input', { bubbles: true })); say('แตะ "บันทึกเวลา" เพื่อใช้เวลานี้'); };
  }
  const th = E('small', '', presets); th.id = 'times-hint';
  // [75] ตรวจรูปแบบเวลาขณะพิมพ์ (HH:MM) และบอกจำนวนรอบต่อวัน
  $('times').addEventListener('input', () => {
    const toks = $('times').value.split(/[,\s]+/).filter(Boolean), bad = toks.filter(x => !/^([01]?\d|2[0-3]):[0-5]\d$/.test(x));
    th.textContent = !toks.length ? 'เว้นว่าง = ระบบเลือกเวลาให้เอง' : bad.length ? 'รูปแบบเวลาไม่ถูกต้อง: ' + bad.join(', ') + ' (ใช้ เช่น 09:30)' : toks.length + ' รอบต่อวัน' + (toks.length > 6 ? ' (โพสต์ถี่มาก ระวังโควตา Meta)' : '');
    th.className = bad.length ? 'badmsg' : '';
  });

  // ---------- settings + tools folds (Service tab) ----------
  function mkFold(id, title, sub) {
    const d = document.createElement('details'); d.className = 'fold rv in'; d.id = id;
    const s = E('summary', '', d); E('span', title, s); if (sub) E('small', sub, s);
    const body = E('div', '', d, 'fold-body'); return [d, body];
  }
  const [prefsBox, pb] = mkFold('prefs-box', 'การแสดงผลและการใช้งาน', 'จำไว้ในเครื่องนี้');
  const row = (label, make) => { const r = E('label', label, pb, 'row'); make(r); };
  row('ธีม', r => makeSelect(r, 'p-theme', 'ธีม', [['auto', 'ตามเครื่อง'], ['light', 'สว่าง'], ['dark', 'มืด']], prefs.theme, v => { prefs.theme = v; savePrefs(); applyPrefs(); }));
  row('ขนาดตัวอักษร', r => makeSelect(r, 'p-font', 'ขนาดตัวอักษร', [['0.9', 'เล็ก'], ['1', 'ปกติ'], ['1.15', 'ใหญ่'], ['1.3', 'ใหญ่มาก']], String(prefs.font), v => { prefs.font = Number(v); savePrefs(); applyPrefs(); }));
  const toggle = (label, key, extra) => row(label, r => { const c = E('input', '', r); c.type = 'checkbox'; c.className = 'sw'; c.checked = prefs[key]; c.onchange = async () => { prefs[key] = c.checked; if (extra) await extra(c); savePrefs(); applyPrefs(); }; });
  toggle('กะทัดรัด', 'compact');
  toggle('ลดแอนิเมชัน', 'calm');
  toggle('คอนทราสต์สูง', 'contrast');
  toggle('แจ้งเตือนเมื่อมีโพสต์ใหม่ (ขณะเปิดหน้านี้)', 'notify', async c => {
    if (!c.checked) return;
    if (!('Notification' in window)) { c.checked = prefs.notify = false; return say('เบราว์เซอร์นี้ไม่รองรับการแจ้งเตือน'); }
    if (await Notification.requestPermission() !== 'granted') { c.checked = prefs.notify = false; say('ไม่ได้รับอนุญาตให้แจ้งเตือน เปิดได้ในตั้งค่าเบราว์เซอร์'); }
  });
  const pr = E('div', '', pb, 'actions');
  // [76] ส่งออก/นำเข้าการตั้งค่าการแสดงผล ย้ายไปใช้เครื่องอื่นได้
  const pex = E('button', 'ส่งออกการตั้งค่า', pr, 'quiet'); pex.onclick = () => download('noar-prefs.json', JSON.stringify(prefs, null, 2), 'application/json');
  const pim = E('button', 'นำเข้าการตั้งค่า', pr, 'quiet'); const pf = E('input', '', pr); pf.type = 'file'; pf.accept = '.json'; pf.hidden = true;
  pim.onclick = () => pf.click();
  pf.onchange = async () => { try { const j = JSON.parse(await pf.files[0].text()); for (const k of Object.keys(prefs)) if (k in j && typeof j[k] === typeof prefs[k]) prefs[k] = j[k]; savePrefs(); applyPrefs(); say('นำเข้าแล้ว โหลดหน้าใหม่เพื่อให้ครบ'); } catch { say('ไฟล์ตั้งค่าไม่ถูกต้อง'); } pf.value = ''; };
  // [77] ปุ่มรีเซ็ตการตั้งค่าการแสดงผลกลับค่าเริ่มต้น
  const prs = E('button', 'รีเซ็ตเป็นค่าเริ่มต้น', pr, 'quiet'); prs.onclick = () => { if (confirm('รีเซ็ตการตั้งค่าการแสดงผลทั้งหมด?')) { ls.del('prefs'); location.reload(); } };
  // [78] ปุ่มติดตั้งเป็นแอปบนหน้าจอหลัก (ขึ้นเมื่อเบราว์เซอร์รองรับ)
  let installEv = null;
  const ib = E('button', 'ติดตั้งเป็นแอป', pr); ib.hidden = true;
  addEventListener('beforeinstallprompt', ev => { ev.preventDefault(); installEv = ev; ib.hidden = false; });
  ib.onclick = async () => { if (!installEv) return; installEv.prompt(); await installEv.userChoice; installEv = null; ib.hidden = true; };

  const [toolsBox, tbd] = mkFold('tools-box', 'ส่งออกและสำรองข้อมูล', 'ไฟล์เปิดใน Excel ได้');
  tbd.classList.add('actions');
  const tool = (label, fn) => { const b = E('button', label, tbd, 'quiet'); b.onclick = () => act(b, async () => fn()); };
  const rows = (list, f) => list.map(f);
  // [79] ส่งออกโพสต์ที่เผยแพร่แล้วเป็น CSV
  tool('ดาวน์โหลดโพสต์แล้ว (CSV)', () => download('noar-published-' + stamp() + '.csv', toCsv(['ชื่อสินค้า', 'หมวด', 'เผยแพร่ (UTC)', 'ลิงก์โพสต์'], rows(data.results, r => [r.name, r.cat, r.published_at, r.post_url]))));
  // [80] ส่งออกสินค้ารอโพสต์เป็น CSV
  tool('ดาวน์โหลดคิวรอโพสต์ (CSV)', () => download('noar-queue-' + stamp() + '.csv', toCsv(['ชื่อสินค้า', 'หมวด', 'ราคา', 'ค่าคอมโดยประมาณ', 'ลิงก์ affiliate', 'แคปชัน'], rows(data.queued, p => [p.name, p.cat, p.price, p.commission, p.link, p.caption]))));
  // [81] ส่งออกสินค้ารอลิงก์เป็น CSV ไว้ไปหาลิงก์ทีเดียว
  tool('ดาวน์โหลดรอลิงก์ (CSV)', () => download('noar-waiting-' + stamp() + '.csv', toCsv(['ชื่อสินค้า', 'หมวด', 'ราคา', 'ลิงก์ค้น Shopee'], rows(data.waiting, p => [p.name, p.cat, p.price, 'https://shopee.co.th/search?keyword=' + encodeURIComponent(p.name)]))));
  // [82] ส่งออกตารางวิเคราะห์โพสต์เป็น CSV
  tool('ดาวน์โหลดผลวิเคราะห์ (CSV)', async () => { await loadAnalysis(true); download('noar-analysis-' + stamp() + '.csv', toCsv(['ชื่อสินค้า', 'เผยแพร่ (UTC)', 'วิว', 'เข้าถึง', 'รีแอคชัน', 'คอมเมนต์', 'แชร์', 'คลิกลิงก์', 'ลิงก์โพสต์'], rows(board.posts, r => [r.name, r.published_at, r.views, r.reach, r.reactions, r.comments, r.shares, r.link_clicks, r.post_url]))); });
  // [83] ดาวน์โหลด Log การทำงานเป็นไฟล์ข้อความ ไว้ส่งให้คนช่วยดูปัญหา
  tool('ดาวน์โหลด Log (TXT)', () => download('noar-log-' + stamp() + '.txt', data.logs.map(l => (l.ok ? 'OK  ' : 'ERR ') + l.created_at + ' ' + l.kind + ' ' + l.message).join('\n'), 'text/plain'));
  // [84] คัดลอกสรุปสถานะเป็นข้อความ ไว้ส่งแชตหรือจดบันทึก
  tool('คัดลอกสรุปวันนี้', () => copy(['NOAR สรุป ' + stamp(), 'โพสต์แล้ว (ที่เห็นในหน้านี้): ' + data.published, 'รอลิงก์: ' + data.waiting.length, 'รอโพสต์: ' + data.queued.length, st ? 'โพสต์วันนี้ ' + st.today + ' · 7 วัน ' + st.last7 + ' · ต่อเนื่อง ' + st.streak + ' วัน' : '', 'สถานะระบบ: ' + (data.enabled ? 'เปิด' : 'หยุด')].filter(Boolean).join('\n')));
  // [85] สำรองข้อมูลที่เห็นทั้งหมดเป็น JSON (ไม่รวมโทเค็นหรือรหัสผ่านใดๆ)
  tool('สำรองข้อมูลทั้งหมด (JSON)', () => { const { usage, page, ...safe } = data; download('noar-backup-' + stamp() + '.json', JSON.stringify(safe, null, 2), 'application/json'); });
  // [86] ปุ่มพิมพ์/บันทึกเป็น PDF ของหน้าปัจจุบัน (ซ่อนปุ่มและเมนูอัตโนมัติ)
  tool('พิมพ์หน้านี้ / บันทึก PDF', () => print());

  const logsFold = $('logs').closest('details'); logsFold.id = 'logs-box';
  logsFold.before(prefsBox, toolsBox);
  // [87] ช่องค้นหาใน Log และปุ่มแสดงเฉพาะรายการที่ผิดพลาด
  const lbody = logsFold.querySelector('.fold-body');
  const lq = E('input', '', lbody); lq.type = 'search'; lq.placeholder = 'ค้นหาใน Log'; lq.setAttribute('aria-label', 'ค้นหาใน Log');
  const lerr = makeSelect(lbody, 'log-kind', 'ชนิด Log', [['', 'ทั้งหมด'], ['bad', 'เฉพาะที่ผิดพลาด']], '', () => lf());
  const lf = () => { for (const li of $('logs').children) li.hidden = !!((lq.value && !li.textContent.toLowerCase().includes(lq.value.toLowerCase())) || (lerr.value === 'bad' && !li.classList.contains('bad'))); };
  lq.oninput = lf;
  new MutationObserver(lf).observe($('logs'), { childList: true });
  // [88] จำสถานะเปิด/ปิดของทุกกล่อง (drop-down) ไว้ในเครื่อง
  const foldKey = (d, i) => d.id || (d.id = 'fold-' + i);
  const folds = () => [...document.querySelectorAll('details.fold')];
  const fstate = ls.get('folds', {});
  folds().forEach((d, i) => { const k = foldKey(d, i); if (k in fstate) d.open = fstate[k]; });
  document.addEventListener('toggle', ev => { const d = ev.target; if (d.matches?.('details.fold') && d.id) { fstate[d.id] = d.open; ls.set('folds', fstate); } }, true);

  // [89] แตะตัวเลขสรุปด้านบนเพื่อเปิดรายการนั้นทันที
  const jump = ['results-box', 'waiting-box', 'queued-box'];
  stats.querySelectorAll('div').forEach((d, i) => {
    d.tabIndex = 0; d.setAttribute('role', 'button'); d.style.cursor = 'pointer';
    const go2 = () => (i === 1 && !data.waiting.length) ? say('ไม่มีสินค้ารอลิงก์ตอนนี้') : openFold(jump[i]);
    d.onclick = go2; d.onkeydown = ev => { if (ev.key === 'Enter' || ev.key === ' ') { ev.preventDefault(); go2(); } };
  });

  // ---------- analysis tab ----------
  const atools = $('a-tools');
  const aq = E('input', '', atools); aq.type = 'search'; aq.placeholder = 'ค้นหาชื่อสินค้า'; aq.setAttribute('aria-label', 'ค้นหาชื่อสินค้าในผลวิเคราะห์'); aq.id = 'a-q';
  atools.insertBefore(aq, $('a-note'));
  const abest = E('small', '', atools); abest.id = 'a-best'; atools.insertBefore(abest, $('a-note'));
  // [90] จำวิธีเรียงอันดับในแท็บ Analysis
  $('a-sort').value = ls.get('asort', 'views');
  $('a-sort').addEventListener('change', () => ls.set('asort', $('a-sort').value));
  window.renderAnalysis = function () {
    _renderAnalysis();
    const rows2 = sorted(), lis = [...$('a-list').children].filter(li => li.classList.contains('arow'));
    const avg = board.avg_views;
    lis.forEach((li, i) => {
      const r = rows2[i]; if (!r) return; li._r = r;
      // [91] ชิปเทียบกับค่าเฉลี่ย "สูงกว่าเฉลี่ย +x%" ในแต่ละโพสต์
      if (r.views != null && avg) { const d = Math.round((r.views - avg) * 100 / avg); const c = E('span', (d >= 0 ? 'สูงกว่าเฉลี่ย +' : 'ต่ำกว่าเฉลี่ย ') + d + '%', li.querySelector('.chips'), 'chip ' + (d >= 0 ? 'high' : 'thin')); c.title = 'เทียบกับวิวเฉลี่ยต่อโพสต์'; }
    });
    // [92] สรุปโพสต์ที่ทำวิวสูงสุด และอัตราปฏิสัมพันธ์เฉลี่ย
    const best = board.posts.filter(r => r.views != null).sort((a, b) => b.views - a.views)[0];
    const er = board.posts.map(r => r.engagement_rate).filter(v => v != null);
    abest.textContent = best ? 'โพสต์เด่นสุด: ' + best.name + ' (' + fmt(best.views) + ' วิว)' + (er.length ? ' · ปฏิสัมพันธ์เฉลี่ย ' + (er.reduce((a, b) => a + b, 0) / er.length * 100).toFixed(1) + '%' : '') : '';
    filterAnalysis();
  };
  // [93] ค้นหาชื่อสินค้าในตารางอันดับโพสต์
  function filterAnalysis() {
    const n = aq.value.trim().toLowerCase();
    for (const li of $('a-list').children) if (li._r) li.hidden = !!n && !li._r.name.toLowerCase().includes(n);
  }
  aq.oninput = filterAnalysis;

  // ---------- keyboard ----------
  let g = 0;
  function help() {
    let d = $('help');
    if (!d) {
      d = document.createElement('dialog'); d.id = 'help'; document.body.append(d);
      E('h2', 'คีย์ลัด', d);
      const dl2 = E('dl', '', d, 'keys');
      for (const [k, t] of [['/', 'ค้นหาในรายการ'], ['g แล้ว d / a / s', 'ไป Dashboard / Analysis / Service'], ['1 2 3', 'สลับแท็บ'], ['r', 'รีเฟรชข้อมูล'], ['n', 'เปิดฟอร์ม "ทำเอง"'], ['t', 'กลับขึ้นบน'], ['?', 'เปิดหน้านี้'], ['Esc', 'ปิด / ล้างช่องค้นหา'], ['Enter', 'ในช่องค้นหา/ลิงก์ = กดปุ่มหลัก'], ['Ctrl/⌘ + Enter', 'ในช่องข้อความ = บันทึก']]) { E('dt', k, dl2); E('dd', t, dl2); }
      E('small', 'ปัดซ้าย/ขวาบนมือถือเพื่อสลับแท็บ ดึงลงจากบนสุดเพื่อรีเฟรช', d);
      const c = E('button', 'ปิด', d); c.onclick = () => d.close();
    }
    d.showModal();
  }
  // [94] คีย์ลัดทั้งชุด: / ค้นหา, g+d/a/s ไปแท็บ, 1-3 สลับแท็บ, r รีเฟรช, n ฟอร์มทำเอง, t ขึ้นบน, ? ช่วยเหลือ, Esc ล้าง
  addEventListener('keydown', ev => {
    if (ev.ctrlKey || ev.metaKey || ev.altKey || ev.defaultPrevented) return;
    if (ev.key === 'Escape') { if ($('help')?.open) return; if (q.value) { q.value = ''; applyFilters(); } else document.activeElement?.blur?.(); return; }
    if (typing(ev.target)) return;
    if (g && Date.now() - g < 1200) { g = 0; const to = { d: 'dashboard', a: 'analysis', s: 'service' }[ev.key]; if (to) { ev.preventDefault(); go(to); } return; }
    const k = ev.key;
    if (k === 'g') g = Date.now();
    else if (k === '/') { ev.preventDefault(); go('dashboard'); setTimeout(() => q.focus(), 80); }
    else if (k === '?') help();
    else if (k === 'r') refreshAll();
    else if (k === 'n') { go('dashboard'); $('manual').open = true; setTimeout(() => { $('manual').scrollIntoView({ behavior: 'smooth' }); $('m-name').focus({ preventScroll: true }); }, 80); ev.preventDefault(); }
    else if (k === 't') scrollTo({ top: 0, behavior: 'smooth' });
    else if (['1', '2', '3'].includes(k)) go(TABS[Number(k) - 1]);
  });
  // [95] กดลูกศรซ้าย/ขวาที่เมนูแท็บเพื่อสลับแท็บ
  document.querySelector('nav').addEventListener('keydown', ev => {
    const d = { ArrowLeft: -1, ArrowRight: 1 }[ev.key]; if (!d) return;
    ev.preventDefault(); const t = TABS[(TABS.indexOf(curTab()) + d + 3) % 3]; go(t); document.querySelector('nav a[href="#' + t + '"]').focus();
  });

  // ---------- tabs: remember, restore scroll, swipe ----------
  // [96] จำแท็บล่าสุดที่เปิด และจำตำแหน่งเลื่อนของแต่ละแท็บ
  addEventListener('hashchange', () => {
    const y = pos[curTab()]; tab = curTab(); ls.set('tab', tab);
    if (y) setTimeout(() => scrollTo({ top: y, behavior: 'instant' }), 40);
    if (tab === 'dashboard') loadStats(false);
  });
  if (!location.hash && ls.get('tab', 'dashboard') !== 'dashboard') location.hash = '#' + ls.get('tab', 'dashboard');

  // [97] ปัดซ้าย/ขวาบนมือถือเพื่อสลับแท็บ (ไม่ทำงานบนช่องกรอกหรือแกลเลอรี)
  let sx = 0, sy = 0, st0 = 0, pullY = null;
  const ptr = E('div', 'ปล่อยเพื่อรีเฟรช', document.body); ptr.id = 'ptr'; ptr.hidden = true;
  addEventListener('touchstart', ev => {
    const t = ev.touches[0]; sx = t.clientX; sy = t.clientY; st0 = Date.now();
    pullY = scrollY <= 0 && !ev.target.closest('dialog') ? t.clientY : null;
  }, { passive: true });
  // [98] ดึงลงจากบนสุดเพื่อรีเฟรช (pull-to-refresh) พร้อมตัวบอก
  addEventListener('touchmove', ev => { if (pullY == null) return; ptr.hidden = ev.touches[0].clientY - pullY < 110; }, { passive: true });
  addEventListener('touchend', ev => {
    const t = ev.changedTouches[0], dx = t.clientX - sx, dy = t.clientY - sy;
    const pulled = pullY != null && dy > 130 && Math.abs(dx) < 60; ptr.hidden = true; pullY = null;
    if (pulled) return void refreshAll();
    if (Math.abs(dx) > 90 && Math.abs(dy) < 45 && Date.now() - st0 < 600 && !ev.target.closest('input,textarea,select,.gallery,.metric-grid,dialog,.spark')) {
      const i = TABS.indexOf(curTab()) + (dx < 0 ? 1 : -1); if (TABS[i]) go(TABS[i]);
    }
  }, { passive: true });

  // [99] กลับมาที่แท็บเบราว์เซอร์แล้วรีเฟรชข้อมูลให้เองถ้าเก่ากว่า 30 วินาที
  let hiddenAt = 0;
  document.addEventListener('visibilitychange', () => { if (document.hidden) hiddenAt = Date.now(); else if (Date.now() - hiddenAt > 30000) { refresh(false).catch(() => {}); loadStats(false); } });

  // ---------- PWA ----------
  // [100] ติดตั้งเป็นแอปได้ (manifest + ไอคอน) และเปิดหน้าเปลือกได้แม้ออฟไลน์ (service worker ไม่เก็บข้อมูล API)
  if ('serviceWorker' in navigator && (location.protocol === 'https:' || location.hostname === 'localhost')) navigator.serviceWorker.register('/sw.js').catch(() => {});

  // first paint of the extra panels once the first data arrives
  if (typeof data !== 'undefined' && data) window.render(true);
})();
