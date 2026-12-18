// Anti-repetition and wording rules. Pure functions, no database and no AI.

// Thai has no spaces, so similarity is measured on character trigrams (URLs, hashtags and punctuation removed first).
const clean = s => String(s || '').toLowerCase().replace(/https?:\/\/\S+/g, ' ').replace(/#\S+/g, ' ').replace(/[\s\p{P}\p{S}\p{Extended_Pictographic}]+/gu, '');
export function grams(s, n = 3) {
  const t = clean(s), out = new Set();
  if (t.length <= n) { if (t) out.add(t); return out; }
  for (let i = 0; i <= t.length - n; i++) out.add(t.slice(i, i + n));
  return out;
}
// 0 = nothing in common, 1 = same text. Swapping a few words keeps most trigrams, so a reworded copy still scores high.
export function similarity(a, b) {
  const x = grams(a), y = grams(b);
  if (!x.size || !y.size) return 0;
  let both = 0;
  for (const g of x) if (y.has(g)) both++;
  return both / (x.size + y.size - both);
}
export const maxSimilarity = (text, past) => past.reduce((m, t) => Math.max(m, similarity(text, t)), 0);
// first characters of a line: catches "same opening, different ending"
export const opening = (s, n = 8) => clean(s).slice(0, n);

export const HOOK_MAX_SIMILARITY = 0.5;
export const BODY_MAX_SIMILARITY = 0.4;

// Wording that must never reach a post: unprovable superlatives, fake urgency, the overused opener.
const BANNED = [
  ['ห้ามพลาด', 'ใช้คำว่า "ห้ามพลาด" ไม่ได้'], ['ถูกที่สุด', 'อ้าง "ถูกที่สุด" โดยไม่มีข้อมูลยืนยัน'], ['ราคาดีที่สุด', 'อ้าง "ราคาดีที่สุด" โดยไม่มีข้อมูลยืนยัน'],
  ['ที่สุดในโลก', 'คำกล่าวอ้างเกินจริง'], ['ดีที่สุด', 'อ้างว่า "ดีที่สุด" โดยไม่มีข้อมูลยืนยัน'], ['อันดับ 1', 'อ้างอันดับโดยไม่มีข้อมูลยืนยัน'], ['การันตี', 'คำกล่าวอ้างเกินจริง'], ['รับประกัน', 'คำกล่าวอ้างเกินจริง'],
  ['วันนี้เท่านั้น', 'ความเร่งด่วนปลอม'], ['เหลือน้อย', 'ความเร่งด่วนปลอม'], ['ใกล้หมด', 'ความเร่งด่วนปลอม'], ['ก่อนหมด', 'ความเร่งด่วนปลอม'], ['เหลือไม่กี่', 'ความเร่งด่วนปลอม'],
  ['รีบ', 'ความเร่งด่วนปลอม'], ['ด่วน', 'ความเร่งด่วนปลอม'], ['ซื้อเลย', 'CTA แบบยัดเยียด'], ['สั่งเลย', 'CTA แบบยัดเยียด'], ['กดเลย', 'CTA แบบยัดเยียด']
];
export function lint(text) {
  const t = String(text || '').replace(/\s+/g, '');
  return BANNED.filter(([w]) => t.includes(w.replace(/\s+/g, ''))).map(([w, why]) => `"${w}": ${why}`);
}
export const emojiCount = s => (String(s).match(/\p{Extended_Pictographic}/gu) || []).length;
// keeps the first `max` emoji and removes the rest, so a post never looks cluttered
export function capEmoji(s, max = 6) {
  let n = 0;
  return String(s).replace(/\p{Extended_Pictographic}\uFE0F?/gu, m => ++n > max ? '' : m);
}
