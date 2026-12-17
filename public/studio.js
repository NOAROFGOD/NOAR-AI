// Content Studio + Image Studio. Uses $, el, button, run, say, api, all from index.html.
const SIZES = { '1:1': [1080, 1080], '4:5': [1080, 1350], '9:16': [1080, 1920], '16:9': [1920, 1080] };
const LAYOUT = {
  feed: { ratio: '1:1', bg: '#0b1533', textTop: false },
  story: { ratio: '9:16', bg: '#0b1533', textTop: true },
  promo: { ratio: '4:5', bg: '#15224a', textTop: false },
  discount: { ratio: '1:1', bg: '#3a0d1e', textTop: true },
  highlight: { ratio: '4:5', bg: '#101010', textTop: false, note: 'ลิงก์ Affiliate' }
};
let photo = null;

function options(select, rows, empty, label) {
  const old = select.value;
  select.replaceChildren();
  el('option', empty, select).value = '';
  for (const r of rows) el('option', label(r), select).value = r.id;
  select.value = [...select.options].some(o => o.value === old) ? old : '';
}

async function studioLoad() {
  const [templates, library, designs] = await Promise.all([api('content/templates'), api('content/library'), api('images/designs')]);
  options($('c-product'), all, 'เลือกสินค้า', p => p.name);
  options($('i-product'), all, 'เลือกสินค้า (ไม่บังคับ)', p => p.name);
  options($('c-template'), templates, 'ไม่ใช้เทมเพลต', t => t.name);

  $('library').replaceChildren();
  if (!library.length) el('small', 'ยังไม่มีเนื้อหาที่บันทึก', $('library'));
  for (const c of library) {
    const a = el('article', '', $('library'));
    el('small', [c.product_name, c.kind, c.created_at + ' UTC'].filter(Boolean).join(' · '), a);
    el('p', c.body, a);
    button('คัดลอก', a, () => navigator.clipboard.writeText(c.body));
    if (c.product_id) button('ส่งไป Draft', a, async () => { await api(`products/${c.product_id}/drafts`, 'POST', { caption: c.body }); await load(); });
    button('ลบ', a, async () => { if (!confirm('ลบเนื้อหานี้?')) return; await api('content/library/' + c.id, 'DELETE'); await studioLoad(); });
  }

  $('designs').replaceChildren();
  if (!designs.length) el('small', 'ยังไม่มีแบบที่บันทึก', $('designs'));
  for (const d of designs) {
    const a = el('article', '', $('designs'));
    el('p', (d.spec.headline || '(ไม่มีหัวข้อ)') + ' · ' + d.spec.ratio, a);
    button('เปิดแบบนี้', a, async () => {
      for (const [k, v] of Object.entries(d.spec)) if ($('i-' + k)) $('i-' + k).value = v;
      $('i-product').value = d.product_id ?? '';
      draw();
    });
    button('ลบ', a, async () => { await api('images/designs/' + d.id, 'DELETE'); await studioLoad(); });
  }
}

// Thai has no spaces between words, so wrap by segmenter.
function wrap(ctx, text, width, maxLines) {
  const parts = [...new Intl.Segmenter('th', { granularity: 'word' }).segment(text)].map(s => s.segment);
  const lines = [''];
  for (const part of parts) {
    const i = lines.length - 1;
    if (lines[i] && ctx.measureText(lines[i] + part).width > width) lines.push(part.trimStart());
    else lines[i] += part;
  }
  if (lines.length > maxLines) { lines.length = maxLines; lines[maxLines - 1] += '…'; }
  return lines;
}

function draw() {
  const c = $('i-canvas'), ctx = c.getContext('2d'), t = LAYOUT[$('i-template').value];
  const [w, h] = SIZES[$('i-ratio').value];
  c.width = w; c.height = h;
  const pad = 64, color = $('i-color').value;
  ctx.fillStyle = t.bg; ctx.fillRect(0, 0, w, h);

  const font = (size, weight = 700) => { ctx.font = `${weight} ${size}px system-ui, sans-serif`; };
  font(72); const head = $('i-headline').value ? wrap(ctx, $('i-headline').value, w - pad * 2, 3) : [];
  font(44, 400); const sub = $('i-sub').value ? wrap(ctx, $('i-sub').value, w - pad * 2, 2) : [];
  const textH = head.length * 96 + sub.length * 64 + pad * 2;
  const footH = 90;
  const textY = t.textTop ? 0 : h - textH - footH;
  const box = { x: 0, y: t.textTop ? textH : 0, w, h: h - textH - footH };

  if (photo) {
    const scale = Math[$('i-fit').value === 'cover' ? 'max' : 'min'](box.w / photo.width, box.h / photo.height);
    ctx.save(); ctx.beginPath(); ctx.rect(box.x, box.y, box.w, box.h); ctx.clip();
    ctx.drawImage(photo, box.x + (box.w - photo.width * scale) / 2, box.y + (box.h - photo.height * scale) / 2, photo.width * scale, photo.height * scale);
    ctx.restore();
  } else {
    font(40, 400); ctx.fillStyle = '#a9b3d6'; ctx.textAlign = 'center';
    ctx.fillText('ยังไม่ได้เลือกรูปสินค้า', w / 2, box.y + box.h / 2);
  }

  ctx.textAlign = 'left'; ctx.textBaseline = 'top';
  let y = textY + pad;
  ctx.fillStyle = color; ctx.fillRect(pad, textY + 28, 120, 10);
  font(72); ctx.fillStyle = '#fff';
  for (const line of head) { ctx.fillText(line, pad, y); y += 96; }
  font(44, 400); ctx.fillStyle = '#d5dcf5';
  for (const line of sub) { ctx.fillText(line, pad, y); y += 64; }

  const badge = $('i-badge').value;
  if (badge) {
    font(52);
    const bw = Math.min(ctx.measureText(badge).width + 56, w - pad * 2);
    const by = box.y + 32;
    ctx.fillStyle = color; ctx.beginPath(); ctx.roundRect(w - pad - bw, by, bw, 96, 48); ctx.fill();
    ctx.fillStyle = '#fff'; ctx.textBaseline = 'middle'; ctx.fillText(badge, w - pad - bw + 28, by + 50, bw - 56);
  }
  font(32, 400); ctx.textBaseline = 'middle'; ctx.fillStyle = '#a9b3d6';
  ctx.fillText($('i-brand').value, pad, h - footH / 2);
  if (t.note) { ctx.textAlign = 'right'; ctx.fillText(t.note, w - pad, h - footH / 2); ctx.textAlign = 'left'; }
}

$('c-generate').onclick = () => run(async () => {
  const req = { product_id: $('c-product').value || null, kind: $('c-kind').value, tone: $('c-tone').value,
    versions: $('c-versions').value, template_id: $('c-template').value || null, text: $('c-text').value };
  const r = await api('content/generate', 'POST', req);
  $('c-results').replaceChildren();
  for (const item of r.items) {
    const a = el('article', '', $('c-results'));
    const box = el('textarea', '', a); box.rows = 8; box.value = item.text; box.setAttribute('aria-label', 'ผลลัพธ์ (แก้ไขได้)');
    if (item.warnings.length) el('p', '⚠️ ตรวจก่อนใช้:\n• ' + item.warnings.join('\n• '), a);
    else el('small', 'ไม่พบตัวเลขหรือคำเสี่ยงที่ตรวจได้ โปรดอ่านทวนเองก่อนโพสต์', a);
    button('บันทึกลงคลัง', a, async () => { await api('content/library', 'POST', { product_id: req.product_id, kind: r.kind, tone: r.tone, body: box.value }); await studioLoad(); });
    button('คัดลอก', a, () => navigator.clipboard.writeText(box.value));
  }
}, $('c-generate'));
$('t-save').onclick = () => run(async () => { await api('content/templates', 'POST', { name: $('t-name').value, instruction: $('t-text').value }); $('t-name').value = $('t-text').value = ''; await studioLoad(); }, $('t-save'));
$('t-delete').onclick = () => run(async () => {
  if (!$('c-template').value) throw Error('เลือกเทมเพลตที่จะลบก่อน');
  if (!confirm('ลบเทมเพลตนี้?')) return;
  await api('content/templates/' + $('c-template').value, 'DELETE'); await studioLoad();
}, $('t-delete'));

$('i-file').onchange = () => run(async () => {
  const f = $('i-file').files[0];
  photo = null; draw();
  if (!f) return;
  if (!/^image\/(png|jpeg|webp)$/.test(f.type) || f.size > 10e6) throw Error('ใช้รูป PNG, JPEG หรือ WebP ไม่เกิน 10 MB');
  photo = await createImageBitmap(f).catch(() => { throw Error('เปิดรูปนี้ไม่ได้'); });
  draw();
});
for (const id of ['i-ratio', 'i-fit', 'i-color']) $(id).onchange = draw;
for (const id of ['i-headline', 'i-sub', 'i-badge', 'i-brand']) $(id).oninput = draw;
$('i-template').onchange = () => { $('i-ratio').value = LAYOUT[$('i-template').value].ratio; draw(); };
$('i-product').onchange = () => {
  const p = all.find(x => String(x.id) === $('i-product').value);
  if (p) { $('i-headline').value = p.name.slice(0, 80); $('i-sub').value = p.price == null ? '' : 'ราคา ' + p.price.toLocaleString('th-TH') + ' บาท'; }
  draw();
};
$('i-export').onclick = () => run(async () => {
  if (!photo) throw Error('เลือกรูปสินค้าก่อน');
  draw();
  const blob = await new Promise(r => $('i-canvas').toBlob(r, 'image/png'));
  const file = new File([blob], `noar-${$('i-ratio').value.replace(':', 'x')}.png`, { type: 'image/png' });
  // iPhone: the share sheet offers "Save Image"
  if (navigator.canShare?.({ files: [file] })) return navigator.share({ files: [file] }).catch(e => { if (e.name !== 'AbortError') throw e; });
  const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = file.name; a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 10000);
}, $('i-export'));
$('i-save').onclick = () => run(async () => {
  const spec = Object.fromEntries(['template', 'ratio', 'headline', 'sub', 'badge', 'brand', 'color', 'fit'].map(k => [k, $('i-' + k).value]));
  await api('images/designs', 'POST', { ...spec, product_id: $('i-product').value || null }); await studioLoad();
}, $('i-save'));
$('i-prompt').onclick = () => run(async () => {
  $('i-prompt-out').value = (await api('images/prompt', 'POST', { product_id: $('i-product').value || null, ratio: $('i-ratio').value, style: $('i-style').value })).prompt;
}, $('i-prompt'));
$('i-copy').onclick = () => run(() => navigator.clipboard.writeText($('i-prompt-out').value), $('i-copy'));
draw();
