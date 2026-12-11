# รายงานปัญหาทั้งหมดที่เกิดขึ้น & สถานะล่าสุด — แก๊งสามช่า ท้าเดา v5.4.9

**วันที่สรุป:** 2026-12-11
**โปรเจกต์:** `https://github.com/siripat42th-netizen/SAMCHA`
**เว็บ GitHub Pages:** `https://siripat42th-netizen.github.io/SAMCHA/`
**แพ็กเกจล่าสุด:** `Gang_Sam_Cha_Thaa_Dao_Android_APK_GitHub_PARTY_v5.4.9_PUSH_FIXED_v9_3.zip`

---

## 1. ปัญหาเร่งด่วนที่ยังติดอยู่: กด `push_to_github.bat` แล้ว GitHub ไม่อัปเดตและไม่ขึ้น Actions

### อาการจริงที่พบ (ยืนยันจากภาพหน้าจอ)
1. หน้า GitHub Repository `siripat42th-netizen/SAMCHA` ค้างอยู่ที่ Commit เดิม **`3f6946a`** ("Update SAMCHA APK project", 1 Commit, 4 ชั่วโมงก่อนหน้า)
2. ไฟล์ใหม่ตั้งแต่ชุด HARDENED v9 (`HANDOFF/`, `QA/`, `THIRD_PARTY_LICENSES.md`, `MainActivity.kt` ตัวใหม่, `WebSwitch.js` ตัวใหม่, และชุดทดสอบใหม่ใน `tests/`) ยังไม่ถูกอัปขึ้น GitHub และแท็บ **Actions** ไม่รัน build รอบใหม่
3. ก่อนหน้านี้เมื่อกด `push_to_github.bat` รุ่นที่มีภาษาไทยในสคริปต์:
   - หน้าต่าง CMD แสดงแค่หัวข้อ + โฟลเดอร์ทำงาน แล้วกระโดดไป `Press any key to continue . . .` ทันทีโดยไม่รันคำสั่ง `git` เลย (สาเหตุจาก Windows CMD อ่านอักขระ UTF-8 ภาษาไทย/วงเล็บภายในบล็อก `if (...)` เพี้ยน)
   - เมื่อดับเบิลคลิกซ้ำ หน้าต่างโผล่แวบเดียวแล้วปิดหายไป
4. เมื่อเปลี่ยนเป็นไฟล์ `push_to_github.bat` ภาษาอังกฤษล้วนแล้ว หน้าเว็บ GitHub ก็ยังไม่อัปเดตจาก `3f6946a`

### สาเหตุที่เป็นไปได้ทั้งหมด (เรียงตามโอกาสเกิดจริง — สำหรับนักพัฒนา/AI รอบถัดไปตรวจเช็ก)
1. **GitHub ปฏิเสธการ push ไฟล์ `.github/workflows/build-apk.yml` (โอกาสสูงมาก):**
   - ชุด HARDENED v9 มีการแก้ไขไฟล์ `.github/workflows/build-apk.yml`
   - หากสิทธิ์ล็อกอิน Git ในเครื่อง Windows (Git Credential Manager หรือ Personal Access Token) ไม่มีสิทธิ์ **`workflow` scope** (หรือ Fine-grained PAT ไม่ได้เปิด **Workflows: Read and write**) GitHub จะปฏิเสธ `git push` ทั้งรอบทันทีด้วย error: `refusing to allow a Personal Access Token to create or update workflow '.github/workflows/build-apk.yml' without 'workflow' scope`
2. **ประวัติ Git ในโฟลเดอร์ที่แตกใหม่ชนกับ Commit เดิม (`3f6946a`) หรือค้าง Rebase/Merge:**
   - ในรุ่นก่อนหน้า (`v9`) ใช้ `git pull --rebase origin main >nul 2>nul` ซึ่งซ่อนข้อความ error ทั้งหมด ทำให้ไม่รู้ว่า rebase ชนกันและค้างอยู่
   - ในรุ่นใหม่ (`v9_2`) เปลี่ยนมาใช้ `git fetch origin main` + `git reset --mixed origin/main` และบันทึกผลทุกคำสั่งลงไฟล์ **`push_log.txt`** เพื่อให้เห็น error จริงทันที
3. **วางไฟล์ `push_to_github.bat` ผิดโฟลเดอร์ หรือรันจากในไฟล์ ZIP โดยยังไม่แตกไฟล์ / Windows SmartScreen บล็อก:**
   - ต้องแตกไฟล์ ZIP ออกมาก่อนและรันในโฟลเดอร์หลักที่มีไฟล์ `build.gradle.kts`, `docs/`, `app/` อยู่ด้วยกัน
4. **เงื่อนไข `paths-ignore` ใน `.github/workflows/build-apk.yml`:**
   - Workflow ตั้งค่า `paths-ignore: ['docs/js/core/site-config.js']` หากมีการแก้เฉพาะไฟล์เปิด-ปิดเว็บ (`toggle_website.bat`) Actions จะไม่รัน build APK ใหม่ (แต่กรณีนี้ไฟล์อื่น ๆ ยังไม่ขึ้น GitHub ด้วย จึงเป็นปัญหาที่ขั้น `git push` ไม่ผ่านก่อนถึง Actions)

### แนวทางตรวจพิสูจน์ใน 1 นาที (ในชุด `v9_2` นี้)
- แตก ZIP ใหม่ลงโฟลเดอร์สะอาดแล้วดับเบิลคลิก `push_to_github.bat`
- สคริปต์รุ่น `v9_2` เป็น **Pure ASCII 100%** และจะสร้างไฟล์ **`push_log.txt`** ไว้ในโฟลเดอร์เดียวกัน พร้อมแสดงเนื้อหาทั้งหมดบนหน้าจอหากขั้นตอนใดล้มเหลว
- นำข้อความใน `push_log.txt` มาดูจะรู้สาเหตุ 100% ทันที (เช่น ถ้าติดสิทธิ์ `workflow` ให้เปิดสิทธิ์ Workflows หรือล็อกอิน Git Credential Manager ใหม่แบบเบราว์เซอร์)

---

## 2. สรุปปัญหาอื่น ๆ ที่พบและแก้ไขไปแล้วในซอร์สโค้ดชุดนี้ (รออัปขึ้น GitHub)

| หัวข้อ | ปัญหาเดิม | สถานะใน ZIP `v9_2` |
| :--- | :--- | :--- |
| **หน้า Host บนเว็บ** | ใครเข้าลิงก์เว็บก็เป็น Host ได้ | เพิ่มหน้าล็อกรหัสผ่าน `005161` (เข้ารหัส SHA-256, ผิด 10 ครั้งล็อก 48 ชม.) เฉพาะบนเว็บ; แอป APK เข้าได้ทันที *(หมายเหตุ: เป็น client-side UX gate เท่านั้น)* |
| **เกมเศรษฐี** | เฉลยแล้วพิธีกรแพ้ ไม่ไปข้อถัดไป, มีระบบตกรอบ, มี 15 ข้อ | แก้เป็น **10 ข้อ**, เวลา **15 วินาที**, ตัดระบบตกรอบออกทั้งหมด, พิธีกรร่วมเล่นได้และไม่เฉลยก่อนเวลาเด็ดขาด |
| **ทายหน้าดารา** | เวลาเดิม 10 วิ | ปรับเป็น **12 วินาที** และพิธีกรร่วมเล่นได้โดยไม่เฉลยก่อนเวลา |
| **เกม SPY & จระเข้** | ไม่เชื่อมหน้าจอไปเครื่องผู้เล่น | เชื่อมหน้าจอไป `player.html` ครบทั้งสองเกม พร้อมให้พิธีกรร่วมเล่นได้ |
| **เสียงทายเพลงที่เครื่องผู้เล่น** | เสียงออกแค่จอใหญ่ และควบคุมการปิดเสียงไม่ได้ | ส่งเสียงท่อนฮุค/ท่อนเฉลยไปมือถือผู้เล่น พร้อมปุ่ม Mute/Unmute ทั้งฝั่งพิธีกรและผู้เล่น (ถ้าพิธีกรปิดเสียง ผู้เล่นเปิดเองไม่ได้) |
| **ปุ่มทดลอง (Preview)** | ไม่มีโหมดลองเล่นแบบไม่เก็บคะแนน | เพิ่มปุ่มทดลอง 1 ข้อ/1 คำ/1 รูป/1 เพลง/1 รอบ ในทุกเกมและโหมดงานเลี้ยง |
| **สวิตช์เปิด-ปิดเว็บชั่วคราว** | ปิดเว็บชั่วคราวไม่ได้จากมือถือ/เว็บ | เพิ่มปุ่ม 🌐 ในแอป APK และหน้าเว็บ + `toggle_website.bat` + `robots.txt` + `noindex` |
| **Security Hardening (Sprint 0)** | WebView ไม่มี allowlist, `allowFileAccess=true`, `allowBackup=true`, PAT เก็บใน `localStorage` | เพิ่ม allowlist เฉพาะ `appassets.androidplatform.net/assets/www/...`, แยก external browser, ตรวจ origin ใน `AndroidBridge`, ปิด `allowFileAccess` และ `allowBackup`, ย้าย PAT ใน APK ไป Native Prefs และในเว็บใช้ `sessionStorage` |
| **Local Font 404 (Sprint 1)** | `tokens.css` อ้าง Mali/Mitr ที่ไม่มีไฟล์ในเครื่อง | เปลี่ยน `@font-face` ชี้ไปยัง `NotoLoopedThai-*.ttf` ที่มีอยู่จริงครบ 100% |
| **CI Parity & Regression (Sprint 1 & 3)** | ไม่มี test เกมเศรษฐี/security/parity ใน workflow | เพิ่ม `tests/test_millionaire_party.cjs`, `tests/test_webview_security.cjs`, `tests/test_asset_integrity.cjs` ใน `.github/workflows/build-apk.yml` |

---

## 3. รายการที่ยังค้าง (ยังไม่ผ่านการยืนยันจริง — ห้ามประกาศ Release Ready)

1. **GitHub Push & Actions Build (`NOT VERIFIED`):** ต้องอัปโค้ดชุด `v9_2` ขึ้น GitHub ให้สำเร็จ และให้ GitHub Actions รัน Node regression tests ทั้ง 5 ไฟล์ + `gradle assembleDebug` จนได้ไฟล์ `.apk` จริง
2. **Real-Device E2E & Screenshots (Sprint 2 — `BLOCKED`):** ยังไม่ได้ทดสอบบนอุปกรณ์จริง (Desktop Chrome, Android Host + Android Player, Android Host + iPhone Player, เสียงทายเพลง/Mute lock, Gyro Tilt, Wi-Fi Client Isolation / Symmetric NAT)
3. **จังหวะเสียงทายเพลงบนเครื่องผู้เล่น (`KNOWN LIMITATION`):** เพลงและท่อนตรงกัน 100% แต่แต่ละเครื่องโหลดไฟล์เองจึงอาจเหลื่อมกันราว 0.5–1.5 วินาที และเพลง MP3 ที่นำเข้าจากเครื่องพิธีกรเองยังออกเฉพาะเครื่องพิธีกร
4. **PeerJS Local Bundle & SRI (`KNOWN LIMITATION`):** `PartyTransport.js` pin เวอร์ชัน `peerjs@1.5.4` และรองรับ `js/vendor/peerjs.min.js` แต่ยังไม่ได้ดาวน์โหลดไฟล์ vendor มาใส่ในเครื่องออฟไลน์
5. **ตั้งค่าบัญชี GitHub ที่เจ้าของต้องทำเอง:** เปิด "Keep my email address private" ใน Settings → Emails, เปิด 2FA, และตรวจสอบสิทธิ์ Token ให้มี **Contents: Read and write** (สำหรับปุ่ม 🌐) และสิทธิ์อัปเดต Workflow (สำหรับ push `.github/workflows/build-apk.yml`)


---

## 4. ผลตรวจซ้ำและการแก้ไข Push ในแพ็กเกจ v9_2 ที่ปรับปรุงแล้ว

**วันที่ตรวจ:** 11/12/2569

### สิ่งที่ยืนยันได้จากการตรวจ
- หน้า Repository สาธารณะยังแสดงประวัติเพียง 1 commit ณ เวลาที่ตรวจ และไฟล์ `push_to_github.bat` บน GitHub ยังเป็นสคริปต์รุ่นเดิมที่มีคำสั่ง `git push --force origin main`
- สคริปต์ใน ZIP รุ่นที่นำมาตรวจเป็นอีกฉบับหนึ่ง ใช้ `git fetch origin main` และหยุดทันทีเมื่อ fetch ล้มเหลว ซึ่งไม่รองรับกรณี Repository ยังไม่มี branch `main`
- แพ็กเกจมีการแก้ไข `.github/workflows/build-apk.yml` ดังนั้นหาก Git ใช้ classic PAT ที่ไม่มี scope `workflow` หรือ fine-grained token ไม่มีสิทธิ์ `Workflows` การ Push ที่แก้ไฟล์ Workflow อาจถูก GitHub ปฏิเสธทั้งชุดได้ อย่างไรก็ดี ยังไม่มี `push_log.txt` จากเครื่องผู้ใช้ จึงยังยืนยันไม่ได้ว่านี่คือ error จริงที่เกิดบนเครื่อง

### การแก้ไขที่ทำในแพ็กเกจนี้
- เปลี่ยนเป็น `git fetch origin` เพื่อรองรับ remote ที่ยังไม่มี `main`
- รองรับ remote ที่มี `main`, มีเพียง `master`, หรือเป็น Repository ว่าง
- หาก local/remote มีประวัติแยกทางกัน จะหยุดโดยไม่ reset ประวัติและไม่ force-push
- ตรวจจับกรณี GitHub ปฏิเสธการเปลี่ยนแปลง Workflow และแสดงสิทธิ์ที่ต้องตรวจสอบ
- เก็บรายละเอียดคำสั่งใน `push_log.txt`

### ผลทดสอบ
- `tests/*.cjs` ทั้ง 5 ไฟล์: PASS
- จำลอง Git push กับ remote ว่าง: PASS
- จำลอง Git push กับ remote ที่มี `main` อยู่แล้ว: PASS
- การ Push ไปยัง GitHub จริงและการยืนยัน token: ยังต้องทดสอบจากเครื่อง Windows ของเจ้าของบัญชี

อ่านคู่มือใช้งานและตรวจสิทธิ์ได้ที่ `PUSH_FIX_GUIDE_TH.md`
