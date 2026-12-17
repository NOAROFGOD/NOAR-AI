// Affiliate links + post composer. Uses $, el, button, run, api from index.html.
async function postsLoad(products, drafts) {
  const links = await api('links'), box = $('drafts'), lb = $('links');
  box.replaceChildren(); lb.replaceChildren();
  el('small', 'Shopee: Not Connected · Facebook: ตรวจที่ /api/health (คัดลอกไปโพสต์เองได้เสมอ)', lb);
  const pick = (parent, label, rows) => { const s = el('select', '', parent); s.setAttribute('aria-label', label); for (const [v, t] of rows) el('option', t, s).value = v; return s; };
  const input = (parent, hint) => { const i = el('input', '', parent); i.placeholder = hint; i.setAttribute('aria-label', hint); return i; };
  if (products.length) {
    const prod = pick(lb, 'สินค้า', products.map(p => [p.id, p.name]));
    const src = pick(lb, 'แหล่งที่มา', [['shopee', 'Shopee'], ['lazada', 'Lazada'], ['tiktok', 'TikTok'], ['other', 'อื่น ๆ']]);
    const url = input(lb, 'ลิงก์ Affiliate (https://)'), camp = input(lb, 'แคมเปญ (ไม่บังคับ)');
    button('เพิ่มลิงก์', lb, async () => { await api('links', 'POST', { product_id: Number(prod.value), source: src.value, url: url.value, campaign: camp.value }); await postsLoad(products, drafts); });
  }
  for (const l of links) {
    const a = el('article', '', lb);
    el('p', [products.find(p => p.id === l.product_id)?.name, l.source, l.campaign, l.active ? '' : 'ปิดใช้แล้ว'].filter(Boolean).join(' · '), a);
    el('small', l.url, a);
    if (l.active) button('ปิดใช้ลิงก์', a, async () => { await api('links/' + l.id, 'DELETE'); await postsLoad(products, drafts); });
  }
  const reload = async () => postsLoad(products, await api('drafts'));
  if (!drafts.length) el('small', 'ยังไม่มีโพสต์ บันทึก Draft จากการ์ดสินค้าก่อน', box);
  for (const d of drafts) {
    const a = el('article', '', box), done = d.status === 'published';
    el('h3', d.name + (done ? ' · เผยแพร่แล้ว' : ' · Draft'), a);
    if (done) {
      el('p', d.caption, a); el('small', d.published_at + ' UTC ' + (d.post_url || ''), a);
    } else {
      const text = el('textarea', '', a); text.rows = 6; text.value = d.caption;
      const link = pick(a, 'ลิงก์ Affiliate', [['', 'ไม่ใส่ลิงก์'], ...links.filter(l => l.active && l.product_id === d.product_id).map(l => [l.id, l.source + ' ' + (l.campaign || l.url)])]);
      link.value = d.link_id || '';
      const out = el('p', '', a); out.style.whiteSpace = 'pre-wrap';
      const save = () => api('drafts/' + d.id, 'PATCH', { caption: text.value, link_id: Number(link.value) || null });
      let ready = '';
      button('บันทึกและดูตัวอย่าง', a, async () => {
        await save(); const r = await api(`drafts/${d.id}/preview`);
        ready = r.text; out.textContent = r.text + (r.warnings.length ? '\n\n⚠️ ' + r.warnings.join('\n⚠️ ') : '');
      });
      button('คัดลอก', a, async () => { await save(); ready = (await api(`drafts/${d.id}/preview`)).text; await navigator.clipboard.writeText(ready); });
      button('โพสต์ลง Facebook', a, async () => {
        if (!confirm('โพสต์นี้ลงเพจ Facebook ตอนนี้เลย?')) return;
        await save();
        try { await api(`drafts/${d.id}/facebook`, 'POST', { confirm: true }); }
        catch (e) { if (!/ตรวจพบข้อความเสี่ยง/.test(e.message) || !confirm(e.message + '\n\nโพสต์ต่อ?')) throw e; await api(`drafts/${d.id}/facebook`, 'POST', { confirm: true, force: true }); }
        await reload();
      });
      const where = input(a, 'ลิงก์โพสต์จริง (ไม่บังคับ)');
      button('ฉันโพสต์เองแล้ว', a, async () => {
        if (!confirm('ยืนยันว่าโพสต์นี้เผยแพร่แล้ว?')) return;
        await save(); await api(`drafts/${d.id}/published`, 'POST', { confirm: true, post_url: where.value }); await reload();
      });
    }
    button('ลบโพสต์', a, async () => { if (!confirm('ลบโพสต์นี้?')) return; await api('drafts/' + d.id, 'DELETE'); await reload(); });
  }
}
