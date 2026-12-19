# NOAR Affiliate AI (แกนหลัก v0.1)

## ติดตั้งและ Deploy (ต้องใช้คอมพิวเตอร์หรือ Codespaces ที่มี Node 22+)
1. `npm install` แล้ว `npx wrangler login`
2. `npx wrangler d1 create noar_storage_ai` นำ database_id ไปใส่ใน wrangler.toml
3. `npm run db:remote`
4. `npx wrangler secret put ADMIN_TOKEN` (สุ่มยาว 32 ตัวอักษรขึ้นไป)
5. ตั้ง `AI_MODEL` ใน wrangler.toml (ใช้ Workers AI ผ่าน binding `AI` ไม่ต้องมี API Key) ต้องใช้แผน Workers Paid
6. `npx wrangler secret put TAVILY_API_KEY` (สมัครที่ app.tavily.com)
7. `npm run deploy`

ทดลองในเครื่อง: คัดลอก .dev.vars.example เป็น .dev.vars, `npm run db:local`, `npm run dev`
ก่อนใช้จริง ตรวจชื่อโมเดลและ URL กับเอกสารทางการของ DeepSeek

ขั้นตอนเต็ม การตรวจหลัง Deploy และ Rollback: ดู DEPLOYMENT.md

## ข้อจำกัด
- ยังไม่ได้ทดสอบกับ Cloudflare และ DeepSeek จริง (เทสต์ใช้ SQLite และ DeepSeek จำลอง)
- มี Rate Limit และล็อกเมื่อเดารหัสแล้ว (Phase 12, รัน migration 0009) แนะนำเปิด Cloudflare Access ซ้อนอีกชั้น

## ยังไม่ได้สร้าง (งานถัดไป)
Tool ของ Agent เพิ่มเติม, วิเคราะห์เทรนด์/คู่แข่ง,
Shopee API (ต้องมีสิทธิ์), Analytics, สร้างภาพอัตโนมัติ

## Phase
- Phase 1 แกนหลัก: เขียนแล้ว
- Phase 2 ค้นเว็บ: เขียนแล้ว (อัปเดตจาก v0.1 ให้รัน npm run db:remote อีกครั้ง)
- Phase 3 AI วิเคราะห์โอกาสสินค้า: เขียนแล้ว (รัน npm run db:remote อีกครั้ง)
- Phase 4 อ่านหน้าเว็บจริง: เขียนแล้ว
- Phase 5 Agent ค้น อ่าน วิเคราะห์ต่อเนื่อง: เขียนแล้ว
- Product Hunter พื้นฐาน (Master Phase 8): กรอง เรียง ติดตาม ประวัติราคา CSV
- Content Studio และ Image Studio (Master Phase 9): เขียนแล้ว เทสต์ด้วย AI จำลอง (รัน migration 0006)
- Phase 12 ความปลอดภัย ทดสอบ: เขียนแล้ว ดู SECURITY.md TEST_REPORT.md
- สิ่งที่ต้องเชื่อมต่อ: ดู CONNECT.md

## Phase 18: คิวลิงก์ + Autopilot
1. `npm run db:remote` (migration 0011 เปิดระบบอัตโนมัติให้เลย) แล้ว `npm run deploy`
2. ระบบเสนอชื่อสินค้าที่ Dashboard คุณวางลิงก์ affiliate (ลิงก์รูปใส่หรือไม่ก็ได้)
3. cron ทุก 15 นาทีโพสต์ให้เอง ช่วง 08:00-22:00 เวลาไทย ค่าเริ่มต้นวันละ 2 โพสต์ (ปรับได้ที่ Service)
ต้องมี Workers AI, TAVILY_API_KEY, FB_PAGE_ID, FB_PAGE_TOKEN ยังไม่ทำคลิปวิดีโอ
รูปที่ระบบหาเองมาจากเว็บ อาจไม่ตรงรุ่นหรือเป็นของผู้อื่น ควรใส่ลิงก์รูปที่คุณมีสิทธิ์ใช้

## Marketing Engine (อัปเกรดคอนเทนต์และการแปลงยอด)
วิเคราะห์สินค้า → เลือกกลยุทธ์ตามสัดส่วนเนื้อหา → เขียน Hook/แคปชัน/CTA → ตรวจและกันซ้ำ → วางแผนภาพ → เรียนรู้จากผลจริง ดู MARKETING_ENGINE.md
อัปเกรดจากเวอร์ชันเดิม: `npm run db:remote` (migration 0016) แล้ว `npm run deploy` ให้สิทธิ์ read_insights กับ Page Token ถ้าต้องการให้ดึงตัวเลขอัตโนมัติ

## แท็บ Analysis (จัดอันดับโพสต์ตามยอดวิว)
แท็บที่ 2 ในเมนูด้านล่าง/บน ใช้ `GET /api/marketing/ranking` แสดงทุกโพสต์ที่เผยแพร่แล้ว เรียงตามวิว (เปลี่ยนเป็นเข้าถึง ปฏิสัมพันธ์ คลิกลิงก์ หรือล่าสุดได้)
ใช้ตาราง post_metrics เดิม ไม่มี migration ใหม่ ช่องที่ไม่มีข้อมูลแสดง "ไม่มีข้อมูล" ไม่เดาเป็น 0 ปุ่ม "ดึงตัวเลขล่าสุด" เรียก `POST /api/marketing/sync` และกรอกตัวเลขเองได้ต่อโพสต์ (ต้องให้สิทธิ์ read_insights กับ Page Token)

## ฟีเจอร์ช่วยจัดการ (100 รายการ)
เพิ่มค้นหา/เรียง/กรอง เลือกหลายรายการ เลิกทำ คีย์ลัด สถิติและคำแนะนำอัจฉริยะ ส่งออก CSV ธีม/ขนาดตัวอักษร PWA และอื่นๆ ดูรายการเต็มที่ FEATURES.md ไม่มี migration ใหม่ กด ? บนหน้าเว็บเพื่อดูคีย์ลัด
