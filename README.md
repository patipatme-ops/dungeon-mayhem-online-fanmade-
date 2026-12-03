# Dungeon Mayhem Online — 1.0.0 GitHub/Render package

โปรเจกต์เกมการ์ดต่อสู้บนเว็บแบบแฟนเมด/ต้นแบบ ไม่ใช่เกมทางการของเจ้าของลิขสิทธิ์ Dungeon Mayhem

## ความสามารถ
- Solo Mode: ผู้เล่น 1 คนต่อสู้กับบอท 1–5 ตัว
- Online Room: สร้าง/เข้าห้องด้วยรหัส รองรับความจุ 2–6 คน
- Mixed Mode: เจ้าของห้องเพิ่มบอทในช่องที่เหลือก่อนเริ่มเกม
- เด็คต้นแบบ 4 แบบ: Berserker, Arcanist, Shadowblade และ Guardian
- ระบบเทิร์น, HP, เกราะ, โจมตีเดี่ยว/หมู่, ฟื้นฟู, AI บอท และผู้ชนะคนสุดท้าย
- แยกข้อมูลการ์ดในมือ ผู้เล่นจะได้รับเฉพาะมือของตัวเอง
- เจ้าของห้องเริ่มรอบใหม่ได้หลังจบเกม
- รองรับหน้าจอมือถือ และมีหน้า health check สำหรับ Render

กติกาและเอฟเฟกต์เป็นระบบต้นแบบที่สร้างขึ้นสำหรับโปรเจกต์นี้ ไม่ได้จำลองการ์ดทางการทุกใบ ภาพฮีโร่/การ์ดยังใช้ไอคอนและ CSS ไม่ใช่งานภาพประกอบเฉพาะ

## วิธีทดสอบในเครื่อง
ต้องติดตั้ง Node.js 20 ขึ้นไป

```bash
npm install
npm test
npm start
```

เปิด `http://localhost:3000` ในเบราว์เซอร์

## นำขึ้น GitHub ด้วย Android
1. แตกไฟล์ ZIP นี้ในโทรศัพท์
2. เปิด GitHub แล้วเข้า repository เดิมของเกม (หรือสร้าง repository ใหม่)
3. หากใช้ repository เดิม ให้เก็บสำเนา/ดาวน์โหลดไฟล์เก่าไว้ก่อน
4. อัปโหลดไฟล์และโฟลเดอร์ทั้งหมดจากภายใน `dungeon-mayhem-online` ไปที่ root ของ repository โดยต้องเห็น `package.json`, `server.js`, `render.yaml` และโฟลเดอร์ `public` อยู่ระดับบนสุด
5. Commit changes

อย่าอัปโหลดโฟลเดอร์ ZIP ซ้อนเข้าไปทั้งก้อน เพราะ Render ต้องเห็น `package.json` ที่ root ของ repository

## Deploy บน Render
1. เข้า Render และเลือก **New → Web Service**
2. เชื่อมต่อ GitHub แล้วเลือก repository นี้
3. Render จะอ่าน `render.yaml` หรือกำหนดค่าเองดังนี้:
   - Runtime: Node
   - Build Command: `npm install`
   - Start Command: `npm start`
   - Health Check Path: `/health`
4. กด Deploy แล้วรอจนสถานะเป็น Live
5. เปิด URL ของ Render และทดสอบสร้างห้องจากอุปกรณ์หนึ่ง จากนั้นใช้อีกอุปกรณ์เข้าด้วยรหัสห้อง

## หมายเหตุการใช้งาน
- Render ต้องรองรับ WebSocket/Socket.IO; อย่าปิด WebSocket ในการตั้งค่า proxy
- ข้อมูลห้องและเกมเก็บในหน่วยความจำ การรีสตาร์ตหรือ deploy ใหม่จะล้างห้องทั้งหมด
- ยังไม่มีบัญชีผู้ใช้, ฐานข้อมูลถาวร, ระบบจัดอันดับ, ระบบ reconnect และระบบป้องกันโกงระดับ production
- แนะนำให้ใช้เป็นรุ่นทดลองเล่นสาธารณะขนาดเล็กก่อน ไม่ควรใช้เก็บข้อมูลส่วนบุคคล
- `/health` ตอบ JSON เช่น `{ "ok": true, "service": "dungeon-mayhem-online", "rooms": 0 }`

## โครงสร้าง
```text
.
├── public/
│   ├── index.html
│   ├── app.js
│   └── style.css
├── test/
│   └── server.test.js
├── .gitignore
├── package.json
├── render.yaml
└── server.js
```
