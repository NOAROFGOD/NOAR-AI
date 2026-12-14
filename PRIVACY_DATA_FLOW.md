# Data flow
| ข้อมูล | ที่เก็บ | ลบเมื่อ |
|---|---|---|
| Open ID, ชื่อ, avatar URL | D1 `tiktok_accounts` | Disconnect |
| access/refresh token (เข้ารหัส) | D1 `tiktok_accounts` | Disconnect |
| publish ID, ขนาด, ชนิด, สถานะ | D1 `posting_jobs` | Disconnect |
| OAuth state | D1 `oauth_states` | ใช้แล้ว หรือหมดอายุใน 10 นาที (ลบรอบถัดไป) |
| hash ของ IP / Open ID | D1 `rate_limits` | หลัง 1 นาที (ลบรอบถัดไป) |
| ข้อมูลสินค้าที่กรอกในเครื่องมือสคริปต์ AI | ส่งไป Anthropic เพื่อสร้างสคริปต์ ไม่เก็บใน D1 เว้นแต่ผู้ใช้กด Save ผลลัพธ์แสดงในเบราว์เซอร์ | - |
| สคริปต์ที่ผู้ใช้กด Save (ชื่อ ภาษา ความยาว เนื้อหา) | D1 `saved_scripts` | ผู้ใช้กดลบ หรือ Disconnect (แก้ไข/ทำสำเนาเก็บในตารางเดิม ไม่มีข้อมูลเพิ่ม) |
| ไฟล์วิดีโอ | ไม่เก็บ ส่งผ่านไป TikTok | - |
| session, state cookie | เบราว์เซอร์ | 7 วัน / 10 นาที |
