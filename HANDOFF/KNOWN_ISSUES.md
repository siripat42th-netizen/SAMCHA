# KNOWN ISSUES & LIMITATIONS — แก๊งสามช่า ท้าเดา v5.4.9

1. **Client-Side HostGate (`HostGate.js`):**
   - เว็บที่โฮสต์บน GitHub Pages เป็น static site 100% การตรวจรหัสผ่าน `005161` ฝั่ง client เป็นเพียงชั้นป้องกันการใช้งานทั่วไป (UX gate) หากต้องการความปลอดภัยระดับ server authorization ต้องใช้ Cloudflare Access หรือ reverse proxy auth
2. **PeerJS CDN & Optional SRI (`PartyTransport.js`):**
   - `PartyTransport.js` pin เวอร์ชัน `peerjs@1.5.4` และรองรับไฟล์ในเครื่อง `js/vendor/peerjs.min.js` แต่ในสภาพแวดล้อมออฟไลน์นี้ยังไม่ได้ดาวน์โหลดไฟล์ `peerjs.min.js` มาบันเดิลหรือคำนวณค่า SHA-384 SRI จริง หากต้องการบันเดิล 100% ให้วางไฟล์ `peerjs@1.5.4` ลงทั้ง `docs/js/vendor/peerjs.min.js` และ `app/src/main/assets/www/js/vendor/peerjs.min.js`
3. **WebRTC STUN-Only & Wi-Fi Client Isolation:**
   - การเชื่อมต่อระหว่าง Host กับ Player ใช้ PeerJS + Google STUN (`stun.l.google.com:19302`) ในเครือข่ายองค์กร/โรงแรมที่มี Symmetric NAT เข้มงวดหรือเปิด AP/Client Isolation อาจเชื่อมต่อ Peer-to-Peer ไม่สำเร็จ (ต้องใช้เน็ตมือถือ/Hotspot หรือเพิ่ม TURN server ในอนาคต)
4. **APK Compilation & Real-Device E2E Pending:**
   - ZIP นี้เป็นซอร์สโค้ดที่ผ่านการตรวจ static/unit ใน sandbox เท่านั้น ยังไม่มีไฟล์ `.apk` ที่คอมไพล์แล้ว และยังไม่ได้รัน E2E บนอุปกรณ์จริง (Sprint 2)
5. **ปัญหาการอัปโหลดขึ้น GitHub (`push_to_github.bat`):**
   - Repo `SAMCHA` ยังค้างอยู่ที่ commit `3f6946a` (ดูรายละเอียดสาเหตุทั้งหมดและวิธีเก็บล็อก `push_log.txt` ได้ใน `HANDOFF/ALL_ISSUES_AND_UPLOAD_DIAGNOSIS_TH.md`)
