# ความปลอดภัย (Master Phase 12)

## ที่มีในโค้ดและมีเทสต์ยืนยัน
| ด้าน | วิธีป้องกัน | เทสต์ |
|---|---|---|
| Admin API | ทุก Endpoint ต้องมี `Authorization: Bearer ADMIN_TOKEN` เทียบแบบเวลาคงที่ ถ้าไม่ตั้ง Secret จะปฏิเสธทั้งหมด | 1 |
| เดารหัส | ผิดครบ 10 ครั้งใน 15 นาที (ต่อ IP) ล็อกด้วย 429 ก่อนตรวจรหัส จึงเดารหัสถูกก็เข้าไม่ได้ระหว่างล็อก | 14 |
| Rate Limit | ทั้งระบบ 200 ครั้ง/นาที, งานที่กินโควตา (ค้นเว็บ AI) 15 ครั้ง/นาที ส่ง `Retry-After` | 15 |
| ขนาดข้อมูล | จำกัด 10,000 ไบต์ ตัดการอ่านทันทีเมื่อเกิน แม้ไม่มี Content-Length | 16 |
| SQL Injection | ใช้ Prepared Statement ทั้งหมด และ id ใน Path ต้องเป็นตัวเลข | 17, 18 |
| XSS | Frontend ใช้ `textContent` ไม่มี `innerHTML`/`eval` และมี CSP | 18 (ฝั่งข้อมูล) |
| Header | nosniff, X-Frame-Options DENY, no-referrer, HSTS, CSP (ไฟล์ `public/_headers`) | 13 |
| CORS | ไม่เปิด CORS ใช้ได้เฉพาะ Origin เดียวกัน | – |
| CSRF | ใช้ Bearer Token ใน Header ไม่ใช้ Cookie จึงไม่เข้าข่าย CSRF | – |
| SSRF | Worker ไม่ดึง URL ภายนอกเอง อ่านเว็บผ่าน Tavily เท่านั้น รับเฉพาะ https | 3, 5 |
| ความลับรั่ว | ข้อผิดพลาดจาก DB/DeepSeek ถูกแทนด้วยข้อความกลาง ไม่ส่ง Key หรือรายละเอียดกลับ | 19, 21 |
| Prompt Injection | เนื้อหาเว็บส่งเป็น JSON ข้อมูล, ผลวิเคราะห์ต้องอ้างแหล่งที่ส่งไปจริง, ข้อความ AI ถูกตรวจตัวเลข/คำเสี่ยง | 4, 9 |
| Human Approval | โพสต์ปกติ (`/autopost`, `/drafts/:id/facebook`) ยังต้องส่ง `confirm: true` เอง ส่วน Autopilot (Phase 17) โพสต์เองหลังกด "เริ่มระบบ" โดยไม่มีคนอนุมัติทีละโพสต์ ป้องกันด้วย: ตรวจคำเสี่ยง/ตัวเลขโดยไม่ใช้ `force`, จำกัดโพสต์/วัน, ไม่โพสต์สินค้าเดิมซ้ำ 14 วัน, ล้มเหลวเกิน 3 ครั้ง/วันหยุดวันนั้น, ล้มเหลวติดกัน 6 ครั้งหยุดระบบเอง, ปุ่มหยุดระบบ | 11, 23-32 |
| Autopilot Lock | มี Lock ใน D1 กันรันซ้อน (หมดอายุ 20 นาที) | 32 |
| Audit Log | บันทึก method + path + สถานะของการเปลี่ยนแปลงที่สำเร็จ ไม่บันทึกเนื้อหา ดูที่ `GET /api/audit` | 22 |

## ข้อจำกัดที่ยังเหลือ (ดู KNOWN_LIMITATIONS.md)
- CSP ยังต้องใช้ `'unsafe-inline'` เพราะหน้าเว็บมี Script/Style แบบ Inline
- Rate Limit ใช้ D1 นับแบบหน้าต่างคงที่ ไม่ละเอียดเท่า Cloudflare Rate Limiting Rules
- ADMIN_TOKEN ถูกพิมพ์ในหน้าเว็บ ควรเปิด Cloudflare Access ซ้อนอีกชั้น
- ยังไม่ได้ทดสอบกับ Cloudflare จริง ใช้ `cf-connecting-ip` ที่ Cloudflare ใส่ให้เท่านั้น
