# API
ทุกเส้นทางขึ้นต้น `/api/` และต้องมี `Authorization: Bearer ADMIN_TOKEN` ผิดพลาดตอบ `{"error": "..."}`
จำกัด 200 ครั้ง/นาที, งานที่ใช้ AI หรือค้นเว็บ 15 ครั้ง/นาที, body ไม่เกิน 10,000

| Method และ path | ข้อมูลที่ส่ง / หน้าที่ |
|---|---|
| GET health | สถานะตารางและ Secret |
| GET, POST products | name, price, commission_rate, facts, affiliate_url, category, rating, review_count, sales |
| PATCH, DELETE products/:id | price, watch |
| POST products/:id/caption | tone |
| POST products/:id/drafts | caption |
| GET research; POST research; POST research/read | query |
| POST agent | query |
| GET, POST analyses | query |
| POST content/generate | kind, tone, versions, product_id, template_id, text |
| GET, POST content/library; DELETE content/library/:id | product_id, kind, tone, body |
| GET, POST content/templates; DELETE content/templates/:id | name, instruction |
| POST images/prompt | product_id, ratio, style |
| GET, POST images/designs; DELETE images/designs/:id | template, ratio, headline, sub, badge, brand, color, fit, product_id |
| GET drafts | รายการโพสต์ |
| PATCH, DELETE drafts/:id | caption, link_id |
| GET drafts/:id/preview | ข้อความและคำเตือน |
| POST drafts/:id/published | confirm: true, post_url |
| GET, POST links; DELETE links/:id (ปิดใช้) | product_id, url, source, campaign |
| GET, POST jobs; DELETE jobs/:id | query, every_hours (6, 12, 24, 168) |
| POST reports | day, source, clicks, conversions, estimated, confirmed |
| GET stats, integrations, audit | สรุปและบันทึก |

## Facebook (ต้องตั้ง FB_PAGE_ID และ FB_PAGE_TOKEN)
- `POST /api/products/:id/autopost` body `{tone?, image_url?, confirm?, force?}` สร้างแคปชัน บันทึกร่าง ตรวจข้อความเสี่ยง ถ้าไม่ส่ง `confirm:true` จะหยุดที่ตัวอย่าง ถ้าส่งจะโพสต์ลงเพจ (ข้อความเสี่ยงโพสต์ไม่ได้ เว้นแต่ `force:true`)
- `POST /api/drafts/:id/facebook` body `{confirm:true, image_url?, force?}` โพสต์ร่างที่มีอยู่
