# CHANGELOG — แก๊งสามช่า ท้าเดา v5.4.9 (Hardening & QA Closure)

## Sprint 0 — Security Hardening
- **`app/src/main/java/com/gangsamcha/thaadao/MainActivity.kt`**:
  - เพิ่ม `shouldOverrideUrlLoading()` allowlist อนุญาตเฉพาะ `https://appassets.androidplatform.net/assets/www/...` ใน WebView และส่งลิงก์ `http(s)` ภายนอกออก external browser (`openInExternalBrowser`) พร้อมบล็อก `javascript:`, `file:`, `data:`, `content:`
  - เพิ่ม `onCreateWindow()` รองรับ `window.open(..., '_blank')` ให้ออก external browser แทนการเปิดหน้าต่างซ้อนใน WebView
  - เพิ่ม `syncBridgeAttachmentForUrl()` และ `verifyCallerOnTrustedOrigin()` ป้องกัน untrusted origin/iframe เรียกใช้ `AndroidBridge`
  - ปิด `allowFileAccess = false`, `allowFileAccessFromFileURLs = false`, `allowUniversalAccessFromFileURLs = false`
  - เพิ่ม native-mediated GitHub PAT storage (`hasNativeGithubToken`, `saveNativeGithubToken`, `clearNativeGithubToken`, `githubRequestWithStoredToken`) และจำกัด `ALLOWED_GITHUB_API_URL` เฉพาะไฟล์ `site-config.js` ของโปรเจกต์
- **`app/src/main/AndroidManifest.xml`**, **`app/src/main/res/xml/backup_rules.xml`**, **`app/src/main/res/xml/data_extraction_rules.xml`**:
  - เปลี่ยน `android:allowBackup="false"` และเพิ่มกติกายกเว้น `gsc_native_secure_prefs_v1.xml`, database และ WebView files จากการสำรองข้อมูล
- **`docs/js/core/WebSwitch.js`** & **`app/src/main/assets/www/js/core/WebSwitch.js`**:
  - ยกเลิกการเก็บ PAT ใน `localStorage` (และล้าง key เก่า `gsc_gh_web_switch_token_v1` อัตโนมัติ)
  - ใช้ native-mediated token storage ใน Android APK และใช้ `sessionStorage` เท่านั้นเมื่อเปิดผ่านเว็บเบราว์เซอร์
- **`docs/js/core/HostGate.js`** & **`app/src/main/assets/www/js/core/HostGate.js`**:
  - ระบุขอบเขตความปลอดภัยชัดเจนว่าเป็น client-side UX deterrence gate สำหรับ static hosting
- **`docs/js/party/PartyTransport.js`** & **`app/src/main/assets/www/js/party/PartyTransport.js`**:
  - Pin `PEERJS_VERSION = '1.5.4'` เพิ่ม `crossOrigin="anonymous"`, `referrerPolicy="no-referrer"`, รองรับ local vendor bundle (`js/vendor/peerjs.min.js`) และ optional SRI

## Sprint 1 — Asset Integrity & Regression Tests
- **`docs/css/tokens.css`** & **`app/src/main/assets/www/css/tokens.css`**:
  - เปลี่ยน `@font-face` ของ `GSCCuteLocal` และ `GSCDisplayLocal` ให้ชี้ไปยังไฟล์ `NotoLoopedThai-*.ttf` ที่มีอยู่จริงในโปรเจกต์ แก้ปัญหา local font 404 เมื่อปิดอินเทอร์เน็ต
- **`tests/test_millionaire_party.cjs`**, **`tests/test_webview_security.cjs`**, **`tests/test_asset_integrity.cjs`**:
  - เพิ่มชุดทดสอบอัตโนมัติสำหรับ Millionaire 10 ข้อ/ไม่ตกรอบ/ล็อกคำตอบพิธีกร/ไม่เฉลยก่อนเวลา, ความปลอดภัย WebView/PAT และ parity + local asset check
- **`QA_FIX_REPORT_TH.md`**:
  - อัปเดตรายละเอียดเกมเศรษฐี (10 ข้อ, 15 วิ, ไม่ตกรอบ) และรายการ hardening ให้ตรงกับโค้ดปัจจุบัน

## Sprint 3 — Release Discipline & Safe Git Push
- **`.github/workflows/build-apk.yml`**:
  - ลบคำสั่ง `curl ... || true` ที่ไม่ตรวจสอบผลออก และเพิ่มการรัน `test_asset_integrity.cjs`, `test_millionaire_party.cjs`, `test_webview_security.cjs` พร้อมบันทึกไฟล์ `.sha256` ของ APK
- **`push_to_github.bat`**:
  - เปลี่ยนจากการใช้ `git push --force` เป็น `git pull --rebase origin main` ตามด้วย `git push origin main` เพื่อไม่เขียนทับประวัติ remote


## Sprint 4 — GitHub Push Recovery (2026-12-11)
- **`push_to_github.bat`**:
  - เปลี่ยนจาก `git fetch origin main` เป็น `git fetch origin` เพื่อรองรับ Repository ว่างที่ยังไม่มี branch `main`
  - รองรับ remote branch `main`, `master` หรือยังไม่มี branch; เชื่อม ZIP snapshot เข้ากับ remote history โดยไม่ลบไฟล์ทำงานในโฟลเดอร์
  - ตรวจประวัติ local/remote; ถ้าแยกทางกันให้หยุดแทนการ force-push
  - เมื่อไม่มีไฟล์ใหม่ให้ commit จะยังสั่ง `git push` เพื่อลองส่ง commit ที่ค้างจากการ Push ครั้งก่อน
  - แยกข้อความผิดพลาดเรื่อง Workflow permission และบันทึกคำสั่งทั้งหมดไว้ใน `push_log.txt`
- **`PUSH_FIX_GUIDE_TH.md`**: เพิ่มขั้นตอนตรวจ `workflow` scope / `Workflows: Write`, การลงชื่อเข้าใช้ใหม่ และการอ่านผล log
- **`README_GITHUB_APK_TH.md`** และ **`HANDOFF/ALL_ISSUES_AND_UPLOAD_DIAGNOSIS_TH.md`**: อัปเดตวิธี Push และผลตรวจล่าสุด
