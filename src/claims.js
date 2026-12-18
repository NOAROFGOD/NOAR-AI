// Heuristic review aid: flags numbers and risky phrases that the source data does not contain.
// It cannot prove a text is truthful; the user still has to read it.
export const RISKY = ['ใช้แล้ว', 'ใช้มา', 'ลองแล้ว', 'จากที่ใช้', 'รีวิวจาก', 'การันตี', 'รับประกัน', 'ดีที่สุด', 'อันดับ 1', 'อันดับหนึ่ง', 'ขายดี', 'ส่วนลด', 'ลดราคา', 'ส่งฟรี', 'แถม', 'ของแท้', 'รักษา', 'หายขาด', 'จำนวนจำกัด'];

const normalize = s => String(s).replace(/[๐-๙]/g, d => '๐๑๒๓๔๕๖๗๘๙'.indexOf(d)).replace(/(\d),(?=\d{3})/g, '$1').toLowerCase();
const numbers = s => s.match(/\d+(\.\d+)?/g) || [];

export function checkClaims(text, source) {
  const src = normalize(source);
  // URLs and list markers ("1. ") are not claims
  const out = normalize(text).replace(/https?:\/\/\S+/g, ' ').replace(/^\s*\d+[.)]\s/gm, '');
  const known = new Set(numbers(src).map(Number));
  return [
    ...[...new Set(numbers(out))].filter(n => !known.has(Number(n))).map(n => `ตัวเลข ${n} ไม่มีในข้อมูลสินค้า`),
    ...RISKY.filter(w => out.includes(w) && !src.includes(w)).map(w => `คำว่า "${w}" ไม่มีแหล่งยืนยัน`)
  ];
}
