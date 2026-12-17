# รายงานการทดสอบ (รันด้วย `npm test`)
ผล: **24 ผ่าน / 0 ไม่ผ่าน** (Node 22, SQLite ในหน่วยความจำ, DeepSeek/Tavily เป็น Mock)

เทสต์ 1-12: Phase 1-11 เดิม (Auth, สินค้า, ค้นเว็บ, วิเคราะห์, Agent, Content, Affiliate, Cron)
เทสต์ 13-24 (Phase 12): Security Headers, ล็อกเมื่อเดารหัส, Rate Limit, ขนาด/รูปแบบ Body, id ผิดรูป,
ข้อความ SQL/สคริปต์เป็นข้อมูล, DB ล่ม, AI Timeout, API Key ผิด, Audit Log, ล้าง Rate Limit, งาน Cron ซ้ำ

ตรวจว่าเทสต์จับได้จริง: ปิดการล็อก, ตรวจ id, จำกัดขนาด, จำกัดงานแพง ทีละอย่าง → เทสต์ที่เกี่ยวข้องล้มทุกครั้ง

ยังไม่ได้ทดสอบ: Cloudflare/DeepSeek/Tavily จริง, Cron จริง, หน้าจอมือถือ, ประสิทธิภาพภายใต้โหลด

## Phase 13 (16 ธ.ค. 2026)
- `npm test`: 25/25 (เพิ่มเทสต์ health)
- wrangler 4.174.0 `dev` + D1 local: migration 0001-0009 ผ่าน, smoke 4/4, เรียก cron ได้ 200, มี Security Headers ที่หน้าเว็บ
- preflight ไม่ผ่านตามคาดเมื่อ database_id ยังเป็นค่าตัวอย่าง
- ใช้ Key ปลอมในเครื่อง: ยังไม่ได้เรียก DeepSeek/Tavily จริง และยังไม่ได้ Deploy บน Cloudflare

## Agent tool calling (17 ธ.ค. 2026)
- `npm test`: 26/26 (DeepSeek/Tavily เป็น Mock)

## Phase 17 Autopilot
เทสต์ 37/37 ผ่าน (ใหม่ 10): เริ่ม/หยุด, เลือกสินค้าเอง, fallback เมื่อ AI ตอบนอกรายการ, หาสินค้าใหม่เฉพาะที่มีแหล่งอ้างอิง, ลิงก์จากเทมเพลต, แคปชันเสี่ยงไม่ถูกโพสต์, Facebook ล้มเหลว, โควตา/คูลดาวน์/ช่วงเวลา, กันรันซ้อน, หยุดเองเมื่อล้มเหลวติดกัน
ยังไม่ได้ทดสอบกับบริการจริง ทุกอย่างใช้ของจำลอง
