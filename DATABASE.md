# ฐานข้อมูล (D1)
Schema จริงอยู่ใน migrations/ รันตามลำดับเลข และไม่แก้ไฟล์ที่รันแล้ว

| ตาราง | ใช้เก็บ |
|---|---|
| products | สินค้า |
| price_history | ประวัติราคา |
| research_results | ผลค้นเว็บ URL และเวลาที่ดึง |
| analyses | ผลวิเคราะห์ (JSON) |
| ai_usage | token และเวลาตอบของ AI |
| contents | คลังคอนเทนต์ |
| content_templates | เทมเพลต |
| image_designs | แบบภาพ (ไม่เก็บรูป) |
| affiliate_links | ลิงก์ Affiliate |
| drafts | โพสต์ร่างและที่เผยแพร่แล้ว |
| jobs | งานตามเวลา |
| job_logs | ล็อกงาน (200 รายการล่าสุด) |
| reports | ตัวเลขที่ผู้ใช้กรอก |
| rate_limits | ตัวนับคำขอ |
| autopilot | สถานะเปิด/ปิดระบบอัตโนมัติ (แถวเดียว) |
| autopilot_runs | ประวัติแต่ละรอบของ Autopilot (200 รายการล่าสุด) |
| audit_logs | บันทึกการเปลี่ยนแปลง |
| content_history | ประวัติแต่ละโพสต์: มุม Hook CTA เนื้อหา สไตล์ภาพ (กันซ้ำและเรียนรู้) |
| post_metrics | ตัวเลขล่าสุดของแต่ละโพสต์ NULL = ไม่มีข้อมูล |
| product_briefs | ผลวิเคราะห์สินค้าที่เก็บไว้ใช้ซ้ำ |
