# คู่มือแก้ปัญหา Push ไป GitHub — SAMCHA

## สิ่งที่ปรับปรุงในสคริปต์รุ่นนี้

1. ใช้ `git fetch origin` แทนการ fetch เฉพาะ `main` จึงไม่หยุดตั้งแต่ต้นเมื่อ Repository ยังไม่มี branch `main`
2. รองรับ Repository ที่มี `main` อยู่แล้ว, มีเพียง `master`, หรือยังไม่มี branch ใดเลย
3. ถ้าเป็นโฟลเดอร์ ZIP ที่ยังไม่มีประวัติ Git จะเชื่อมกับประวัติบน GitHub โดยเก็บไฟล์ในโฟลเดอร์ปัจจุบันไว้ แล้ว stage/commit เป็นการอัปเดตตามปกติ
4. ถ้าประวัติ local และ remote แยกทางกัน สคริปต์จะหยุดและแจ้งปัญหา ไม่บังคับเขียนทับประวัติ
5. ไม่ใช้ `git push --force`
6. บันทึกผลคำสั่งไว้ใน `push_log.txt` และแสดงข้อความผิดพลาดจาก Git เมื่อ Push ไม่สำเร็จ
7. ตรวจจับข้อความปฏิเสธการแก้ไข Workflow และแสดงสิทธิ์ที่ต้องตรวจสอบ

## วิธีใช้งาน

1. แตก ZIP ทั้งชุดลงในโฟลเดอร์บนเครื่อง Windows ก่อน ห้ามรันจากหน้าต่าง ZIP
2. ตรวจว่าไฟล์ `push_to_github.bat` อยู่ระดับเดียวกับ `build.gradle.kts` และโฟลเดอร์ `app`
3. ดับเบิลคลิก `push_to_github.bat`
4. หาก Git Credential Manager เปิดเบราว์เซอร์ ให้ลงชื่อเข้าใช้บัญชีที่มีสิทธิ์เขียน Repository `siripat42th-netizen/SAMCHA` และอนุญาตการเชื่อมต่อ
5. เมื่อเห็น `SUCCESS - GitHub accepted the push` ให้เปิด Repository และแท็บ Actions เพื่อตรวจ commit และผล Build

## กรณี GitHub ปฏิเสธไฟล์ Workflow

ถ้าใน `push_log.txt` พบข้อความใกล้เคียงกับ:

`refusing to allow a Personal Access Token to create or update workflow ... without 'workflow' scope`

หมายความว่า GitHub ยอมรับการเชื่อมต่อ แต่ token ที่ Git ใช้ไม่มีสิทธิ์แก้ไขไฟล์ใน `.github/workflows/` การเพิ่มสิทธิ์ในไฟล์ BAT ไม่สามารถทดแทนสิทธิ์จากบัญชี GitHub ได้

ให้ตรวจชนิด token ที่ Git Credential Manager ใช้อยู่:

- **Personal access token (classic):** ต้องมี scope `workflow` และ scope สำหรับเขียน Repository ที่เกี่ยวข้อง
- **Fine-grained personal access token:** เลือก Repository `SAMCHA` และให้สิทธิ์ Repository permissions อย่างน้อย `Contents: Read and write` และ `Workflows: Write`

หลังปรับสิทธิ์แล้ว ต้องให้ Git Credential Manager ใช้ credential/token ที่มีสิทธิ์ใหม่ หากยังใช้ credential เก่า GitHub จะยังปฏิเสธเหมือนเดิม หากไม่เปิดหน้าลงชื่อเข้าใช้ใหม่ ให้เปิด Windows Credential Manager → Windows Credentials แล้วลบเฉพาะ credential ของ `git:https://github.com` จากนั้นรัน `push_to_github.bat` และลงชื่อเข้าใช้อีกครั้ง สคริปต์จะ Push commit ที่ค้างอยู่ให้ แม้ไม่มีไฟล์ใหม่ให้ commit แล้ว อย่าวางหรือส่งค่า token ลงในแชตหรือไฟล์ log

เอกสาร GitHub: https://docs.github.com/en/enterprise-cloud@latest/apps/oauth-apps/building-oauth-apps/scopes-for-oauth-apps

## อ่านผลลัพธ์อย่างไร

- `SUCCESS - GitHub accepted the push`: GitHub รับ commit แล้ว แต่ยังต้องเข้า Actions ดูว่า workflow ผ่านหรือไม่
- หากไม่มีไฟล์เปลี่ยนแปลง สคริปต์ยังสั่ง Push เพื่อตรวจว่ามี commit ที่ค้างจากการ Push ครั้งก่อนหรือไม่ หากตรงกันหมด Git จะแจ้ง `Everything up-to-date` และจะไม่มี Actions รอบใหม่
- `Could not fetch from GitHub`: ตรวจอินเทอร์เน็ต, URL Repository และการลงชื่อเข้าใช้
- `Local and GitHub histories have diverged`: สคริปต์หยุดเพื่อป้องกันการเขียนทับประวัติ ให้ใช้โฟลเดอร์แตก ZIP ใหม่หรือจัดการประวัติ Git ก่อน
- `GitHub rejected an update to .github/workflows/build-apk.yml`: ตรวจสิทธิ์ `workflow` / `Workflows` ตามหัวข้อด้านบน

## ขอบเขตการทดสอบในแพ็กเกจนี้

- Regression tests ของโปรเจกต์ Node.js ทั้ง 5 ไฟล์ผ่านในสภาพแวดล้อมตรวจสอบ
- จำลอง Git push กับ bare remote ในเครื่องสำเร็จทั้งกรณี Repository ว่างและกรณีมี `main` อยู่แล้ว
- ไม่สามารถทดสอบการยืนยันตัวตนและ Push เข้าบัญชี GitHub จริงแทนเจ้าของบัญชีได้ จึงต้องยืนยันขั้นสุดท้ายจากเครื่อง Windows ที่ลงชื่อเข้าใช้ GitHub
