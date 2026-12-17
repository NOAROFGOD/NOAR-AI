// Dashboard + scheduled research. Uses $, el, button, run, api from index.html.
async function autoLoad() {
  const [s, j] = await Promise.all([api('stats'), api('jobs')]), st = $('stats'), box = $('jobs');
  st.replaceChildren(); box.replaceChildren();
  const t = s.totals, show = v => v ?? 'ไม่มีข้อมูล';
  for (const [k, label] of [['researched', 'ผลค้นคว้า'], ['products', 'สินค้า'], ['watched', 'สินค้าที่ติดตาม'], ['links', 'ลิงก์ที่ใช้อยู่'], ['drafts', 'Draft'], ['published', 'เผยแพร่แล้ว'], ['ai_calls', 'เรียก AI (ครั้ง)'], ['ai_tokens', 'โทเคน AI']]) { const d = el('div', '', st); d.className = 'tile'; el('b', String(show(t[k])), d); el('span', label, d); }
  for (const r of s.reports) el('p', `${r.source} · คลิก ${show(r.clicks)} · Conversion ${show(r.conversions)} · รายได้ประมาณ ${show(r.estimated)} · ยืนยันแล้ว ${show(r.confirmed)} บาท`, st);
  el('small', 'ตัวเลขรายได้มาจากที่คุณกรอกเอง วันและแหล่งเดิมจะถูกแทนที่', st);
  const field = (parent, label, type) => { const i = el('input', '', el('label', label, parent)); i.type = type; return i; };
  const pick = (parent, label, rows) => { const e = el('select', '', parent); e.setAttribute('aria-label', label); for (const [v, x] of rows) el('option', x, e).value = v; return e; };
  const src = pick(st, 'แหล่งที่มา', [['shopee', 'Shopee'], ['lazada', 'Lazada'], ['tiktok', 'TikTok'], ['other', 'อื่น ๆ']]);
  const inputs = { day: field(st, 'วันที่', 'date'), clicks: field(st, 'คลิก', 'number'), conversions: field(st, 'Conversion', 'number'), estimated: field(st, 'รายได้ประมาณ (บาท)', 'number'), confirmed: field(st, 'รายได้ยืนยันแล้ว (บาท)', 'number') };
  button('บันทึกรายงาน', st, async () => { await api('reports', 'POST', { source: src.value, ...Object.fromEntries(Object.entries(inputs).map(([k, i]) => [k, i.value])) }); await autoLoad(); });

  const q = el('input', '', box); q.placeholder = 'คำค้นที่ให้ค้นอัตโนมัติ'; q.setAttribute('aria-label', q.placeholder);
  const every = pick(box, 'รอบเวลา', [[24, 'ทุกวัน'], [6, 'ทุก 6 ชม.'], [12, 'ทุก 12 ชม.'], [168, 'ทุกสัปดาห์']]);
  button('ตั้งงาน', box, async () => { await api('jobs', 'POST', { query: q.value, every_hours: Number(every.value) }); await autoLoad(); });
  for (const x of j.jobs) {
    const a = el('article', '', box);
    el('p', `${x.query} · ทุก ${x.every_hours} ชม. · รอบถัดไป ${x.next_run} UTC`, a);
    button('ลบงาน', a, async () => { await api('jobs/' + x.id, 'DELETE'); await autoLoad(); });
  }
  for (const l of j.logs) el('small', `${l.ok ? '✅' : '❌'} ${l.created_at} UTC · ${l.query} · ${l.message}`, el('div', '', box));
}
