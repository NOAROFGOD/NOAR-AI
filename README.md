# NOAR AFFILIATE AI

## ทำแล้ว (อยู่ใน `_worker.js`)
- หน้า Home, Terms, Privacy, Contact
- Dashboard แบบ SaaS (Phase 5): การ์ดบัญชี, การ์ดอัปโหลด, ประวัติอัปโหลดล่าสุด 10 รายการ (อ่านจาก `posting_jobs` ไม่มีข้อมูลเก็บเพิ่ม), รองรับมือถือและโหมดมืด, ยืนยันก่อน Disconnect
- เชื่อม / ยกเลิกการเชื่อม TikTok และต่ออายุ token
- เข้ารหัส token ด้วย AES-256-GCM
- **Phase 6:** เครื่องมือเขียนสคริปต์วิดีโอด้วย AI ที่ `/script` (ชื่อสินค้า/รายละเอียด/กลุ่มเป้าหมาย/โทน/ภาษาไทย-อังกฤษ/ความยาว 15-30-60 วิ → hook, ฉาก, caption, hashtag, ข้อความเปิดเผยว่าเป็นโฆษณา) เรียก Anthropic API, ต้องล็อกอิน TikTok, จำกัด 5 ครั้ง/นาที และ 40 ครั้ง/วัน/บัญชี, ไม่เก็บสิ่งที่กรอกและผลลัพธ์ เว้นแต่ผู้ใช้กดบันทึก
- **Phase 7:** บันทึกสคริปต์ (ปุ่ม Save ที่ `/script`), รายการที่ `/scripts`, ดู/ลบรายการ, สูงสุด 50 รายการต่อบัญชี, เห็นเฉพาะของตัวเอง, ลบเมื่อกดลบหรือ Disconnect
- **Phase 8:** จัดการสคริปต์ที่บันทึก — ค้นหา (`/scripts?q=` ค้นทั้งชื่อและเนื้อหา ไม่แยกตัวพิมพ์), แก้ไข (`/scripts/<id>/edit`: ชื่อ, hook, ฉากสูงสุด 8, caption, disclosure, hashtag; เว้น voiceover ว่างเพื่อลบฉาก), ทำสำเนา (นับรวมในโควตา 50 รายการ), ปุ่มคัดลอก 3 แบบที่หน้าดูสคริปต์ (ทั้งหมด / เฉพาะ voiceover / caption+hashtag), เพิ่มเมนู Saved ที่แถบนำทาง ไม่มีตารางหรือข้อมูลใหม่ — ใช้ `saved_scripts` เดิม เจ้าของเท่านั้น
- อัปโหลดวิดีโอเป็น Draft (ไม่เกิน 1 GB แบ่งส่วน, ความยาวตรวจที่เบราว์เซอร์) และเช็กสถานะ

ทดสอบกับ TikTok, Anthropic และฐานข้อมูลจำลองเท่านั้น **ยังไม่เคยทดสอบกับ TikTok, Anthropic หรือ Cloudflare จริง** (หน้า `/script`, `/scripts` และฟอร์มแก้ไข รวมถึงปุ่มคัดลอก ยังไม่เคยเปิดในเบราว์เซอร์จริง ตรวจได้แค่ไวยากรณ์ JS และการทำงานฝั่งเซิร์ฟเวอร์)

## ยังไม่ได้ทำ
- [ ] เสียงพากย์ AI (Phase ถัดไปที่เป็นไปได้), แชร์สคริปต์ที่บันทึก, ทดสอบ prompt กับ API จริงและปรับคุณภาพภาษาไทย
- [ ] ระบบผู้ใช้แบบอีเมล (ตาราง users) ตอนนี้ล็อกอินด้วย TikTok
- [x] ตาราง oauth_states ใช้ได้ครั้งเดียว
- [x] rate limit (เชื่อมบัญชีและอัปโหลด)
- [x] ตรวจลายเซ็นไฟล์ MP4/MOV/WebM (ไม่ได้ถอดรหัสวิดีโอ)
- [x] ตรวจความยาวและข้อมูลอื่นของวิดีโอ
- [x] อัปโหลดแบบแบ่งหลายส่วน สำหรับไฟล์เกิน 64 MB
- [ ] pull_by_url (ต้องยืนยันโดเมนก่อน)
- [ ] เก็บไฟล์ใน R2 และคลังเลือกวิดีโอ
- [x] โหมดทดลอง (development mode)
- [x] ดีไซน์ Dashboard แบบ SaaS (Phase 5) — ยังไม่มีเมนูด้านข้าง/หลายหน้า เพราะยังไม่มีฟีเจอร์อื่นให้ใส่
- [x] schema.sql และ .env.example
- [x] เอกสาร 4 ไฟล์ (ฉบับย่อ)
- [ ] ชุดทดสอบครบตามสเปก (Phase 5 ขยายแล้ว: Dashboard, escape ชื่อผู้ใช้, ตรวจ origin/token/เจ้าของงาน, Disconnect ลบข้อมูล, demo mode, ไฟล์ยืนยันโดเมน, rate limit — แต่ยังเป็นของจำลอง)
- [ ] ตรวจ Terms / Privacy ให้ตรงกับธุรกิจจริง (ควรให้ผู้รู้กฎหมายดู)

## รอ TikTok อนุมัติ
- Login Kit (`user.info.basic`)
- Content Posting API (`video.upload`)

## วิธีติดตั้ง
1. อัป `_worker.js` ไว้ชั้นนอกสุดของ repo แล้ว deploy ด้วย Cloudflare Pages (preset: None)
2. สร้าง D1 และเพิ่ม Binding ชื่อ `DB`
3. ตัวแปร: `ENABLE_AI=true` (เปิดสคริปต์ AI), `AI_MODEL` (ไม่บังคับ), `APP_SUPPORT_EMAIL`, `TIKTOK_CLIENT_KEY`, `TIKTOK_REDIRECT_URI`, `ENABLE_UPLOAD=true` (เปิดหลังเพิ่ม scope video.upload แล้ว)
4. Secret: `ANTHROPIC_API_KEY`, `TIKTOK_CLIENT_SECRET`, `TOKEN_ENCRYPTION_KEY` (สุ่มอย่างน้อย 32 ตัว)
5. Redirect URI: `https://<โดเมนของคุณ>/auth/tiktok/callback`
6. Retry deployment

ห้ามใส่ค่าลับจริงลงใน repo

โหมดทดลอง: ตั้ง `DEMO_MODE=true` แล้วเปิด `/dashboard?demo=1`
