// Offline checks before deploying.
import { readFileSync, readdirSync } from 'node:fs';
const root = new URL('../', import.meta.url);
const read = f => readFileSync(new URL(f, root), 'utf8');
const errors = [];
const toml = read('wrangler.toml');
const id = toml.match(/^database_id\s*=\s*"([^"]*)"/m)?.[1] || '';
if (!/^[0-9a-f]{8}-[0-9a-f-]{27}$/i.test(id)) errors.push('ยังไม่ได้ใส่ database_id จริงใน wrangler.toml');
if (/^\s*(ADMIN_TOKEN|FB_PAGE_TOKEN|TAVILY_API_KEY)\s*=/m.test(toml)) errors.push('พบ Secret ใน wrangler.toml ให้ลบและใช้ wrangler secret put');
readdirSync(new URL('migrations/', root)).sort().forEach((f, i) => {
  if (!f.startsWith(String(i + 1).padStart(4, '0') + '_')) errors.push('ลำดับ migration ไม่ต่อเนื่องที่ ' + f);
});
if (!read('.gitignore').split(/\r?\n/).includes('.dev.vars')) errors.push('.gitignore ไม่ได้กัน .dev.vars');
for (const e of errors) console.error('✗ ' + e);
if (errors.length) process.exit(1);
console.log('✓ preflight ผ่าน');
