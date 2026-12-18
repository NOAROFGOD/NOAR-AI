# Checkpoint: Master Phase 13 (เตรียมพร้อม Deploy แล้ว ยังไม่ได้ Deploy จริง)
- เพิ่ม: /api/health, scripts/preflight.mjs, scripts/smoke.mjs, DEPLOYMENT.md, COST_REPORT.md
- เทสต์ 26/26 ผ่าน, ทดสอบบน wrangler dev + D1 local ผ่าน
- ไม่มี migration ใหม่
## ถัดไป (ต้องใช้บัญชีของผู้ใช้)
1. ทำตาม DEPLOYMENT.md
2. ยืนยันชื่อโมเดลและราคากับเอกสารทางการ DeepSeek
3. เก็บผลจริงลง TEST_REPORT.md และ COST_REPORT.md
## ค้างอยู่
ตั้งเวลาโพสต์ (ไม่มี Facebook API), Shopee API
เอกสารใน Part 28 ครบแล้ว

# Checkpoint: UI redesign (Apple-style) + แฮชแท็กอัตโนมัติ
- หน้า Dashboard และ Service ออกแบบใหม่ทั้งหมด: มินิมอลสไตล์ apple.com/th (โหมดสว่าง/มืดตามเครื่อง), ข้อมูลทั้งหมดย่อเป็น drop-down, เลือกหมวดผ่านเมนูเดียวแทนปุ่ม 17 ปุ่ม
- ลูกเล่น: แถบแท็บเลื่อนลื่น, ตัวเลขนับขึ้น, fade-up ตอนเลื่อน, drop-down เปิดปิดนุ่ม, แสงตามนิ้วบนการ์ด (public/fx.js)
- เอา snow.js (ธีมคริสต์มาส) ออกแล้ว
- แฮชแท็กทุกโพสต์ (src/hashtags.js): แท็กกระแส Facebook + แท็กตามหมวด + แท็กเฉพาะสินค้า (AI คิดเพิ่ม, ถ้า AI ล้มใช้ชุดสำเร็จรูป) ตัดแท็กที่มีตัวเลข/คำเสี่ยงออกเพื่อไม่ให้ชนตัวตรวจแคปชัน; แคปชันที่ผู้ใช้เขียนเองก็ได้แท็กถ้ายังไม่มี #
- เทสต์ 47/47 ผ่าน, ไม่มี migration ใหม่
