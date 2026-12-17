# ต้นทุน (ประมาณการ ยังไม่มีข้อมูลใช้งานจริง)
ราคา DeepSeek `deepseek-flash` ต่อ 1 ล้าน token จากเว็บบุคคลที่สาม (ค้นเมื่อ 16 ธ.ค. 2026) **ยังไม่ได้ยืนยันกับหน้าทางการ**

| | off-peak | peak |
|---|---|---|
| input (cache miss) | $0.15 | $0.30 |
| output | $0.60 | $1.20 |

ที่มา: https://spiritt.ai/resources/guides/deepseek-pricing , https://www.morphllm.com/deepseek-api

- เพดาน output ต่อครั้ง: สร้างคอนเทนต์และ prompt ภาพ 8,000 token (ค่า output สูงสุดประมาณ $0.0096) งานอื่น 4,000 token (ประมาณ $0.0048) คิดราคา peak ยังไม่รวม input
- ดูต้นทุนจริง (คิดราคา peak ทั้งหมด) ใน D1 Console:
  `SELECT SUM(tokens_in)*0.30/1e6 + SUM(tokens_out)*1.20/1e6 AS usd_max FROM ai_usage;`
  แถวที่ timeout ไม่มีจำนวน token จึงไม่ถูกนับ ให้เทียบกับยอดใน DeepSeek
- Cloudflare และ Tavily: ยังไม่ได้ตรวจราคา/โควตา ให้ดูในหน้าบัญชี
