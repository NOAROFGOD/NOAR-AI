# สิ่งที่ต้องเชื่อมต่อ

## จำเป็นตอนนี้
- [ ] GitHub repo เชื่อมกับ Cloudflare Workers (deploy อัตโนมัติ)
- [ ] D1 ชื่อ `noar`: ใส่ database_id ใน wrangler.toml (binding ชื่อ `DB`)
- [ ] รัน SQL ใน D1 Console ตามลำดับ: 0001 → 0002 → 0003 → 0004 → 0005 → 0006 → 0007 → 0008 → 0009 (ไฟล์ใน migrations/ ที่รันแล้วไม่ต้องรันซ้ำ)
- [ ] Secret `ADMIN_TOKEN`: ตั้งเอง ยาว 32 ตัวขึ้นไป
- [ ] Workers AI: binding `AI` (อยู่ใน wrangler.toml แล้ว) ต้องใช้แผน Workers Paid
- [ ] Secret `TAVILY_API_KEY`: ค้นเว็บและอ่านหน้าเว็บ (มีโควตา)
- [ ] ตรวจว่า `AI_MODEL` (-1214) มีใน Workers AI ถ้าไม่มีใช้ `-1017`
- [ ] Facebook: ใส่ `FB_PAGE_ID` ใน wrangler.toml, `npx wrangler secret put FB_PAGE_TOKEN` (Page Access Token สิทธิ์ pages_manage_posts) และตรวจ `FB_API_VERSION` กับเอกสาร Meta

ใส่ Secret ที่: Cloudflare → Workers & Pages → โปรเจกต์ → Settings → Variables and Secrets
ห้ามใส่ Key ลงใน GitHub

- ข้อมูลยอดขาย คะแนน รีวิว: ตอนนี้กรอกเอง (อัตโนมัติต้องมี Shopee API)

- [ ] (Autopilot) รัน migration 0010 (`npm run db:remote`)
- [ ] (Autopilot) ต่อ Facebook ให้ครบ ไม่งั้นระบบทำได้แค่เตรียม Draft

## แนะนำ
- [ ] Cloudflare Access หรือ Rate limiting (ซ้อนกับ Rate limit ในโค้ด)

## ใช้ใน Phase ถัดไป (ยังไม่ต้องทำ)
- [ ] Facebook Page และ Meta Developer App
- [ ] Shopee Affiliate API (ต้องได้รับสิทธิ์)
- [ ] บริการสร้างภาพ (ยังไม่ได้เลือก)
