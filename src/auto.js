// Scheduled research (cron) and analytics. Report figures are typed in by the user, never generated.
import { Fail } from './fail.js';

async function runJob(db, job, research) {
  try {
    const found = await research(job.query);
    await db.prepare('UPDATE jobs SET attempts=0 WHERE id=?').bind(job.id).run();
    await log(db, job.query, 1, `พบ ${found.length} รายการ`);
  } catch (e) {
    const n = job.attempts + 1;
    // retry in 1 hour, at most 3 tries, then wait for the normal interval
    if (n < 3) await db.prepare("UPDATE jobs SET attempts=?, next_run=datetime('now','+1 hour') WHERE id=?").bind(n, job.id).run();
    else await db.prepare('UPDATE jobs SET attempts=0 WHERE id=?').bind(job.id).run();
    await log(db, job.query, 0, `ครั้งที่ ${n}: ${e instanceof Fail ? e.message : 'ระบบขัดข้อง'}`);
  }
}
const log = async (db, query, ok, message) => {
  await db.prepare('INSERT INTO job_logs(query,ok,message) VALUES(?,?,?)').bind(query, ok, message).run();
  await db.prepare('DELETE FROM job_logs WHERE id <= (SELECT max(id) FROM job_logs) - 200').run();
};

export async function runDue(db, research) {
  const due = (await db.prepare('SELECT * FROM jobs WHERE active=1 AND next_run<=CURRENT_TIMESTAMP ORDER BY next_run LIMIT 3').all()).results;
  for (const job of due) {
    // claim first so an overlapping cron run cannot do the same job twice
    const mine = await db.prepare("UPDATE jobs SET next_run=datetime('now', '+' || every_hours || ' hours') WHERE id=? AND next_run=? RETURNING id").bind(job.id, job.next_run).first();
    if (mine) await runJob(db, job, research);
  }
}

export async function auto(db, m, res, id, action, body) {
  const all = async sql => (await db.prepare(sql).all()).results;
  if (res === 'jobs') {
    if (m === 'GET') return [{ jobs: await all('SELECT * FROM jobs ORDER BY id'), logs: await all('SELECT * FROM job_logs ORDER BY id DESC LIMIT 20') }];
    if (m === 'POST' && !id) {
      const b = await body(), query = String(b.query || '').trim().slice(0, 200), hours = Number(b.every_hours);
      if (!query || ![6, 12, 24, 168].includes(hours)) throw new Fail(400, 'ใส่คำค้นและรอบเวลาให้ถูกต้อง');
      if ((await db.prepare('SELECT count(*) AS n FROM jobs').first()).n >= 10) throw new Fail(400, 'ตั้งงานได้ไม่เกิน 10 งาน');
      await db.prepare('INSERT INTO jobs(query,every_hours) VALUES(?,?) ON CONFLICT(query) DO UPDATE SET every_hours=excluded.every_hours').bind(query, hours).run();
      return [{ ok: true }, 201];
    }
    if (m === 'DELETE' && id) { await db.prepare('DELETE FROM jobs WHERE id=?').bind(id).run(); return [{ ok: true }]; }
  }
  if (res === 'reports' && m === 'POST') {
    const b = await body();
    const day = String(b.day || ''), source = String(b.source || '');
    if (!/^\d{4}-\d{2}-\d{2}$/.test(day) || !['shopee', 'lazada', 'tiktok', 'other'].includes(source)) throw new Fail(400, 'ใส่วันที่และแหล่งที่มา');
    const v = ['clicks', 'conversions', 'estimated', 'confirmed'].map(k => {
      if (b[k] === '' || b[k] == null) return null;
      const n = Number(b[k]);
      if (!(n >= 0 && n <= 1e9)) throw new Fail(400, 'ตัวเลขไม่ถูกต้อง');
      return n;
    });
    await db.prepare('INSERT OR REPLACE INTO reports(source,day,clicks,conversions,estimated,confirmed) VALUES(?,?,?,?,?,?)').bind(source, day, ...v).run();
    return [{ ok: true }, 201];
  }
  if (res === 'stats' && m === 'GET') return [{
    totals: await db.prepare(`SELECT (SELECT count(*) FROM research_results) AS researched,
      (SELECT count(*) FROM products) AS products, (SELECT count(*) FROM products WHERE watch=1) AS watched,
      (SELECT count(*) FROM affiliate_links WHERE active=1) AS links,
      (SELECT count(*) FROM drafts WHERE status='draft') AS drafts, (SELECT count(*) FROM drafts WHERE status='published') AS published,
      (SELECT count(*) FROM ai_usage) AS ai_calls, (SELECT sum(tokens_in)+sum(tokens_out) FROM ai_usage) AS ai_tokens`).first(),
    reports: await all('SELECT source, sum(clicks) AS clicks, sum(conversions) AS conversions, sum(estimated) AS estimated, sum(confirmed) AS confirmed FROM reports GROUP BY source')
  }];
  return null;
}
