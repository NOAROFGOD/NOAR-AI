# สถาปัตยกรรม
Cloudflare Worker ตัวเดียว: เสิร์ฟ `public/` และ `/api/*`, ใช้ D1, เรียก DeepSeek และ Tavily, มี Cron ทุกชั่วโมง

| ไฟล์ | หน้าที่ |
|---|---|
| src/worker.js | Auth, routing, สินค้า, DeepSeek, Agent, health |
| src/search.js | Adapter ของ Tavily |
| src/studio.js, claims.js | คอนเทนต์ ภาพ และตรวจคำกล่าวอ้าง |
| src/posts.js | ลิงก์ Affiliate และโพสต์ (โพสต์เอง) |
| src/autopilot.js | ปุ่มเริ่มระบบ: เลือกสินค้า เขียน ตรวจ โพสต์ ตามจำนวนต่อวัน |
| src/auto.js | งานตามเวลา รายงาน สถิติ |
| src/marketing.js | วิเคราะห์สินค้า กลยุทธ์ เขียนแคปชัน กันซ้ำ API /api/marketing |
| src/diversity.js | ความคล้ายของข้อความ คำต้องห้าม |
| src/performance.js | ดึง/กรอกตัวเลข วิเคราะห์ผล ปรับสัดส่วน จัดอันดับโพสต์ (ranking) สำหรับแท็บ Analysis |
| src/visual.js, mktdb.js | แผนภาพและ Interface บริการภาพ, ตารางของ Marketing Engine |
| public/boost.js | ฟีเจอร์ช่วยจัดการฝั่งหน้าเว็บ (ครอบ render/api/say/act ของ app.js) ดู FEATURES.md |
| src/guard.js, fail.js | Rate limit, ขนาด body, headers, audit, error |

ลำดับคำขอ: ตรวจการล็อก → Bearer token → rate limit → handler → audit (เฉพาะการเปลี่ยนแปลงที่สำเร็จ)
