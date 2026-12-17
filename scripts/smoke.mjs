// Post-deploy check. Usage: ADMIN_TOKEN=... npm run smoke -- https://your-worker.example
// Calls no paid API.
const base = (process.argv[2] || '').replace(/\/+$/, '');
const token = process.env.ADMIN_TOKEN;
if (!base || !token) { console.error('ใช้: ADMIN_TOKEN=... npm run smoke -- https://URL'); process.exit(2); }
if (!base.startsWith('https://') && !/^http:\/\/(localhost|127\.0\.0\.1)(:|$)/.test(base)) { console.error('ต้องใช้ https (ยกเว้น localhost)'); process.exit(2); }
let failed = 0;
async function check(name, path, want, headers) {
  try {
    const res = await fetch(base + path, { headers, signal: AbortSignal.timeout(15000) });
    const ok = res.status === want;
    if (!ok) failed++;
    console.log(`${ok ? '✓' : '✗'} ${name}: ${res.status}`);
    return res;
  } catch (e) { failed++; console.log(`✗ ${name}: ${e.message}`); }
}
await check('หน้าเว็บ', '/', 200);
await check('ปฏิเสธคนไม่มีรหัส', '/api/products', 401);
const auth = { authorization: 'Bearer ' + token };
const health = await check('health (ฐานข้อมูลและ Secret)', '/api/health', 200, auth);
if (health) console.log(await health.text());
await check('อ่านสินค้าจาก D1', '/api/products', 200, auth);
process.exit(failed ? 1 : 0);
