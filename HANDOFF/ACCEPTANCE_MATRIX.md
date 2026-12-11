# ACCEPTANCE MATRIX — แก๊งสามช่า ท้าเดา v5.4.9

| Sprint / หมวด | รายการตรวจสอบ (Acceptance Criteria) | ไฟล์ / ชุดทดสอบ | สถานะ |
| :--- | :--- | :--- | :---: |
| Sprint 0 | WebView allowlist เฉพาะ `appassets.androidplatform.net/assets/www/...` และเปิดลิงก์ภายนอกด้วย browser ภายนอก | `MainActivity.kt`, `tests/test_webview_security.cjs` | **PASS (Static)** |
| Sprint 0 | ป้องกัน untrusted iframe / external origin เรียก `AndroidBridge` | `MainActivity.kt`, `tests/test_webview_security.cjs` | **PASS (Static)** |
| Sprint 0 | ปิด `allowFileAccess` และตั้ง `android:allowBackup="false"` + backup exclusions | `MainActivity.kt`, `AndroidManifest.xml`, `res/xml/*.xml` | **PASS (Static)** |
| Sprint 0 | ยกเลิกเก็บ GitHub PAT ถาวรใน `localStorage` (APK ใช้ Native Prefs, Web ใช้ `sessionStorage`) | `WebSwitch.js`, `MainActivity.kt`, `tests/test_webview_security.cjs` | **PASS (Static)** |
| Sprint 0 | ระบุขอบเขต `HostGate.js` ว่าเป็น client-side UX gate เท่านั้น | `HostGate.js`, `tests/test_webview_security.cjs` | **PASS (Static)** |
| Sprint 1 | Millionaire 10 ข้อ, 15 วิ, ไม่ตกรอบ, พิธีกรร่วมเล่นได้, ไม่เฉลยก่อนเวลา, cleanup ล้าง state | `MillionaireEngine.js`, `PartyScoring.js`, `tests/test_millionaire_party.cjs` | **PASS (Static)** |
| Sprint 1 | อัปเดต `QA_FIX_REPORT_TH.md` ให้ตรงกับพฤติกรรมโค้ดปัจจุบัน | `QA_FIX_REPORT_TH.md` | **PASS** |
| Sprint 1 | แก้ `@font-face` ใน `tokens.css` ให้ไม่เกิด local font 404 เมื่อออฟไลน์ และตรวจ asset refs ทั้งหมด | `tokens.css`, `tests/test_asset_integrity.cjs` | **PASS (Static)** |
| Sprint 3 | Parity check `docs/` ↔ `app/src/main/assets/www/` และรัน tests ก่อน `assembleDebug` ใน CI | `.github/workflows/build-apk.yml`, `tests/test_asset_integrity.cjs` | **PASS (Config)** |
| Sprint 3 | เลิกใช้ `git push --force` ในสคริปต์อัปโหลดขึ้น GitHub | `push_to_github.bat` | **PASS** |
| Sprint 2 | ทดสอบ E2E บนอุปกรณ์จริง (Desktop Chrome, Android Host/Player, iPhone Player, Tilt, Audio, NAT) | อุปกรณ์จริง + Screenshots | **NOT VERIFIED** |
| Release | Build & Install APK จริงจาก GitHub Actions สำเร็จ | GitHub Actions Artifact | **NOT VERIFIED** |
