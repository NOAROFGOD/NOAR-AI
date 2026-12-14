# TikTok setup
1. สร้างแอปที่ developers.tiktok.com
2. เพิ่ม Login Kit และ Content Posting API, scope `user.info.basic`, `video.upload`
3. Redirect URI: `https://<โดเมน>/auth/tiktok/callback`
4. URL ของ Terms: `/terms`, Privacy: `/privacy`
5. ยืนยันโดเมน: ตั้ง `TIKTOK_VERIFY_FILE` และ `TIKTOK_VERIFY_CONTENT`
6. ได้ scope `video.upload` แล้วจึงตั้ง `ENABLE_UPLOAD=true`

ข้อจำกัดตามเอกสาร TikTok: init ได้ 6 ครั้ง/นาที/token และมีวิดีโอค้างรอโพสต์ได้ไม่เกิน 5 รายการใน 24 ชั่วโมง
