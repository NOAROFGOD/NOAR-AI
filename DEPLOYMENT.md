# Deployment (Cloudflare Pages)
1. วาง `_worker.js` ชั้นนอกสุดของ repo (preset: None)
2. สร้าง D1 และเพิ่ม Binding ชื่อ `DB`
3. ตั้งตัวแปรและ Secret ตาม `.env.example` (สคริปต์ AI: ตั้ง `ENABLE_AI=true` และ Secret `ANTHROPIC_API_KEY`)
4. Retry deployment
5. ตรวจ: เปิดหน้า /, /terms, /privacy แล้วลองเชื่อม อัปโหลด สร้างสคริปต์ที่ /script และยกเลิกการเชื่อม

เปลี่ยน `TOKEN_ENCRYPTION_KEY` แล้วผู้ใช้ต้องเชื่อม TikTok ใหม่
