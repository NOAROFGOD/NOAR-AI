# Deploy (Phase 13)

## ครั้งแรก (เครื่องที่มี Node 22+ หรือ Codespaces)
1. `npm install` และ `npx wrangler login`
2. `npx wrangler d1 create noar_storage_ai` แล้วใส่ database_id ใน wrangler.toml
3. `npm run db:remote`
4. `npx wrangler secret put ADMIN_TOKEN` (32 ตัวขึ้นไป), `TAVILY_API_KEY`, `FB_PAGE_TOKEN` (ถ้าจะโพสต์ Facebook)
5. `npm run deploy` (รันเทสต์และ preflight ก่อน)
6. `ADMIN_TOKEN=... npm run smoke -- https://URL-ของคุณ`

**ถ้าเคยรัน SQL เองใน D1 Console:** อย่ารัน `npm run db:remote` ทันที Wrangler ไม่รู้ว่าไฟล์ไหนรันแล้ว จะรันซ้ำและ Error ให้รันเฉพาะไฟล์ที่ยังขาดใน Console ต่อไป (ดู missing_tables จาก /api/health)

**ถ้า Deploy อัตโนมัติจาก GitHub:** ตั้ง Deploy command เป็น `npm run deploy` ไม่เช่นนั้นจะข้ามเทสต์และ preflight

## ตรวจด้วยมือหลัง Deploy (ส่วนนี้ใช้โควตาจริง)
- [ ] ค้นเว็บ 1 ครั้ง (Tavily)
- [ ] สร้างแคปชัน 1 ครั้ง (DeepSeek)
- [ ] สร้างงานอัตโนมัติ แล้วดู log หลังผ่านต้นชั่วโมง (Cron)
- [ ] เปิดบน iPhone และเปิด Cloudflare Access ซ้อน (ถ้าใช้ Access คำสั่ง smoke จะถูกบล็อก ให้รันก่อนเปิด)

## Rollback
- โค้ด: `npx wrangler rollback`
- ฐานข้อมูล: ก่อน migration จด bookmark ด้วย `npx wrangler d1 time-travel info noar_storage_ai` กู้ด้วย `npx wrangler d1 time-travel restore noar_storage_ai --bookmark=ID` (ข้อมูลหลังจุดนั้นหาย)
- การ rollback โค้ดไม่ย้อนฐานข้อมูล
