// Post-deploy check. Usage: npm run smoke -- https://your-worker.example
// Calls no paid API.
const base = (process.argv[2] || '').replace(/\/+$/, '');
if (!base) { console.error('ใช้: npm run smoke -- https://URL'); process.exit(2); }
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
const health = await check('health (ฐานข้อมูลและ Secret)', '/api/health', 200);
if (health) console.log(await health.text());
await check('อ่านสินค้าจาก D1', '/api/products', 200);
process.exit(failed ? 1 : 0);
