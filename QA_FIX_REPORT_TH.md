# รายงานแก้ไขและทดสอบ — แก๊งสามช่า ท้าเดา v5.4.9 (Hardened & QA Closure)

## 1) เกมเศรษฐี (10 ข้อ, 15 วินาที, ไม่มีระบบตกรอบ)
- ปรับบันไดเงินรางวัลและจำนวนคำถามเป็น **10 ข้อ** (`MillionaireEngine.LADDER` 10 ขั้น, `TOTAL_QUESTIONS = 10`) และเวลาตอบข้อละ **15 วินาที**
- ตัดระบบตกรอบ (`elimination`) ออกทั้งหมดทั้งใน `PartyScoring.js`, `MillionaireEngine.js` และ `PlayerApp.js` (`PartyScoring.isEliminated()` คืนค่า `false` เสมอ) เพื่อให้ผู้เล่นทุกคนเล่นต่อได้ครบทุกข้อ
- พิธีกรสามารถกดเลือกคำตอบร่วมเล่นได้ในทุกเกม โดยระบบจะล็อกคำตอบพิธีกรไว้เงียบ ๆ (`hostChoiceIdx`) และ **ไม่เฉลยก่อนเวลาหมดเด็ดขาด** (`PartyHostOverlay.isRoundTimeRemaining()` บล็อกการเฉลยก่อนเวลาทั้งปุ่มกดและ auto-reveal)
- เพิ่ม regression test ใน `tests/test_millionaire_party.cjs` ตรวจรอบคำถาม การตอบของพิธีกรและผู้เล่น การป้องกันเฉลยก่อนเวลา การป้องกันบวกคะแนนซ้ำ และการล้าง timer/state ใน `cleanup()`

## 2) QR ผู้เล่นบน Android Host และ URL ตั้งค่าได้
- คงการ์ดตั้งค่า URL ในหน้า Settings (`#inp-party-web-base`, `#btn-save-party-web-base`, `#btn-clear-party-web-base`, `#party-web-base-status`)
- รองรับ URL GitHub Pages แบบ project site และใช้ Android LAN HTTP server (`http://<LAN-IP>:8787/player.html?room=<รหัสห้อง>`) เป็น fallback เมื่อไม่ได้กำหนด URL

## 3) Spyfall Online, จระเข้ (Hazard Online), ทายเพลง และโหมดทดลอง (Preview)
- **Spyfall Online:** ดึงผู้เล่นที่เชื่อมต่อห้องอยู่เข้า lobby อัตโนมัติ, รองรับพิธีกรร่วมเล่น (`toggle-spy-host-play`), แยกส่ง `spy_private` เฉพาะเจ้าของบทบาท ไม่เปิดเผย `isSpy` ใน `publicState`, บังคับคิวถาม 1 ข้อและโหวต 1 ครั้ง
- **วัดดวงงับ (Hazard Online):** ซิงก์กระดาน รูปภาพ และคิวตาเล่นไปยัง `player.html` (`hazard_state` / `hazard_press`) โดยรวมพิธีกรในรอบหมุนคิว
- **ทายเพลง:** ส่งท่อนฮุค 3 วิ และท่อนเฉลย 7 วิ ไปเล่นบนเครื่องผู้เล่น (`song_audio`) พร้อมปุ่มปิด/เปิดเสียงฝั่งพิธีกรที่ล็อกสิทธิ์ไม่ให้ผู้เล่นเปิดเสียงเองเมื่อพิธีกรสั่งปิด (`player_audio_policy`)
- **โหมดทดลอง (Preview):** เพิ่มปุ่มทดลอง 1 ข้อ/1 คำ/1 รูป/1 เพลง/1 รอบ ในทุกเกมและโหมดงานเลี้ยง โดยตั้งค่า `isPreview: true` เพื่อไม่บันทึกคะแนนหรือสถิติ

## 4) Security Hardening (Sprint 0) และ Asset Integrity (Sprint 1)
- **WebView & Bridge (`MainActivity.kt`):** เพิ่ม allowlist ใน `shouldOverrideUrlLoading()` อนุญาตเฉพาะ `https://appassets.androidplatform.net/assets/www/...` ใน WebView; เปิดลิงก์ `http(s)` ภายนอกด้วย browser ภายนอก; บล็อก `javascript:`, `file:`, `data:`, `content:` navigation; ลบ `AndroidBridge` ทันทีหากออกจาก trusted origin และตรวจ `verifyCallerOnTrustedOrigin()` ทุกเมธอดของ `AndroidBridge`; ปิด `allowFileAccess`, `allowFileAccessFromFileURLs`, `allowUniversalAccessFromFileURLs`
- **Backup & Token (`AndroidManifest.xml` & `WebSwitch.js`):** ตั้ง `android:allowBackup="false"` พร้อม `backup_rules.xml` และ `data_extraction_rules.xml` ยกเว้น `gsc_native_secure_prefs_v1.xml`; ใน Android APK เก็บ Fine-Grained PAT ใน Native SharedPreferences โดยไม่ส่งค่ากลับเข้า page JS; ในเว็บเบราว์เซอร์เก็บใน `sessionStorage` เท่านั้นและล้าง `localStorage` เดิมอัตโนมัติ
- **Fonts & Parity (`tokens.css` & CI):** ปรับ `@font-face` ใน `tokens.css` ให้ชี้ไปยังไฟล์ `NotoLoopedThai-*.ttf` ที่มีอยู่จริงใน `docs/fonts/` และ `app/src/main/assets/www/fonts/` ครบ 100% ลดปัญหา local font 404 เมื่อออฟไลน์ และเพิ่ม parity check ใน `.github/workflows/build-apk.yml`

## 5) ข้อจำกัดของสภาพแวดล้อมการตรวจนี้
- สภาพแวดล้อมนี้ไม่มี `node`, Android SDK/Gradle หรืออุปกรณ์มือถือจริง จึงรันการตรวจสอบเชิงโครงสร้าง, parity, syntax balance, security rules และ asset integrity ผ่าน Python และเตรียมชุดทดสอบ Node (`tests/*.cjs`) ให้ GitHub Actions รันอัตโนมัติก่อน `gradle assembleDebug`
- **ยังไม่มีไฟล์ APK ที่คอมไพล์แล้วใน ZIP นี้** ต้องกด push ขึ้น GitHub เพื่อรัน workflow **Build Android APK (Gang Sam Cha v5.4.9)**
