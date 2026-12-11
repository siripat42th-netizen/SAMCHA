@echo off
chcp 65001 >nul
setlocal enabledelayedexpansion

REM ============================================================
REM  โปรเจกต์ SAMCHA APK -> force-push ขึ้น GitHub
REM  Repo: https://github.com/siripat42th-netizen/SAMCHA
REM
REM  วิธีใช้:
REM   1. แตกไฟล์ zip ให้ไฟล์ .bat นี้อยู่โฟลเดอร์เดียวกับ
REM      build.gradle.kts, settings.gradle.kts, โฟลเดอร์ app\ ฯลฯ
REM      (โฟลเดอร์หลักของโปรเจกต์)
REM   2. ดับเบิลคลิกไฟล์นี้ (หรือรันจาก cmd ก็ได้)
REM   3. ครั้งแรกที่ push อาจมีหน้าต่างเบราว์เซอร์เด้งขึ้นมาให้
REM      ล็อกอิน GitHub - เป็นเรื่องปกติ (Git Credential Manager)
REM      กดอนุญาตแล้วมันจะ push ต่อให้เอง
REM   4. ไฟล์นี้จะเขียนทับของเดิมบน branch main ของ repo ด้วย
REM      สิ่งที่อยู่ในโฟลเดอร์นี้ทั้งหมด
REM ============================================================

echo ============================================================
echo   โปรเจกต์ SAMCHA APK -^> force-push ขึ้น GitHub
echo   ปลายทาง: https://github.com/siripat42th-netizen/SAMCHA
echo ============================================================
echo.

where git >nul 2>nul
if errorlevel 1 (
    echo [ผิดพลาด] ไม่พบ Git ในเครื่องนี้
    echo กรุณาติดตั้ง "Git for Windows" จาก https://git-scm.com/download/win
    echo แล้วรันไฟล์นี้ใหม่อีกครั้ง
    echo.
    pause
    exit /b 1
)

REM ทำงานในโฟลเดอร์ที่ไฟล์ .bat นี้อยู่เสมอ ไม่ว่าจะดับเบิลคลิกจากที่ไหน
cd /d "%~dp0"
echo โฟลเดอร์ที่ทำงานอยู่: %cd%
echo.

if not exist ".git" (
    echo ยังไม่มี git repository ที่นี่ - กำลังสร้างใหม่...
    git init
    if errorlevel 1 (
        echo [ผิดพลาด] "git init" ไม่สำเร็จ ดูข้อความด้านบน
        pause
        exit /b 1
    )
)

REM ตั้งชื่อ branch เป็น "main" เสมอ ไม่ว่า "git init" บนเครื่องนี้
REM จะตั้งชื่อ default ไว้ว่าอะไรก็ตาม
git branch -M main

REM ป้องกันชื่อจริงและอีเมลส่วนตัวหลุดในประวัติ commit บน GitHub
git config user.name "SAMCHA"
git config user.email "siripat42th-netizen@users.noreply.github.com"

git remote get-url origin >nul 2>nul
if errorlevel 1 (
    echo กำลังเพิ่ม GitHub remote "origin"...
    git remote add origin https://github.com/siripat42th-netizen/SAMCHA.git
) else (
    echo Remote "origin" ถูกตั้งค่าไว้แล้ว:
    git remote get-url origin
)
echo.

echo กำลัง stage ไฟล์ทั้งหมดในโฟลเดอร์นี้ (รวมโฟลเดอร์ที่ขึ้นต้นด้วยจุด เช่น .github)...
git add -A
echo.

set "COMMITMSG="
set /p COMMITMSG=ข้อความ commit (กด Enter เพื่อใช้ข้อความ default):
if "%COMMITMSG%"=="" set "COMMITMSG=Update SAMCHA APK project"

git commit -m "%COMMITMSG%"
echo (ถ้าขึ้นว่า "nothing to commit" ไม่เป็นไร แปลว่าไม่มีไฟล์เปลี่ยนแปลงตั้งแต่ push ครั้งล่าสุด)
echo.

echo ------------------------------------------------------------
echo กำลังจะ FORCE-PUSH ไปที่:
echo   https://github.com/siripat42th-netizen/SAMCHA  (branch: main)
echo การกระทำนี้จะเขียนทับ branch นั้นบน GitHub ด้วยสิ่งที่อยู่ใน
echo โฟลเดอร์นี้ตอนนี้ ประวัติเดิมบน GitHub ที่ไม่ได้อยู่ใน commit
echo ของโฟลเดอร์นี้จะถูกแทนที่
echo ------------------------------------------------------------
echo กด Ctrl+C ตอนนี้เพื่อยกเลิก หรือ
pause

git push --force origin main
if errorlevel 1 (
    echo.
    echo [ผิดพลาด] Push ไม่สำเร็จ สาเหตุที่พบบ่อย:
    echo   - ยกเลิกหรือปิดหน้าต่างล็อกอิน GitHub
    echo   - บัญชี GitHub นี้ไม่มีสิทธิ์ push เข้า repo นี้
    echo   - ไม่มีอินเทอร์เน็ต
    echo เลื่อนขึ้นไปดูข้อความ error ที่แท้จริงจาก git ด้านบน
    echo.
    pause
    exit /b 1
)

echo.
echo ============================================================
echo เสร็จแล้ว! Push สำเร็จ
echo ตรวจสอบการ build APK ได้ที่:
echo   https://github.com/siripat42th-netizen/SAMCHA/actions
echo ============================================================
echo.

REM ------------------------------------------------------------
REM โฟลเดอร์ docs\ (เว็บปาร์ตี้: player.html / mc.html ที่ใช้โดย
REM ฟีเจอร์เชิญผ่าน QR ของแอป) ต้องเปิด GitHub Pages ไว้ 1 ครั้ง
REM ถ้ามี GitHub CLI ("gh") และล็อกอินอยู่แล้ว จะลองเปิดให้อัตโนมัติ
REM ถ้าไม่มีจะพิมพ์ขั้นตอนทำเอง 4 ขั้นตอนให้แทน
REM ------------------------------------------------------------
echo กำลังตรวจสอบว่าเปิด GitHub Pages ไว้แล้วหรือยัง (สำหรับเว็บใน docs\)...
where gh >nul 2>nul
if errorlevel 1 goto :pages_manual

gh auth status >nul 2>nul
if errorlevel 1 goto :pages_manual

echo   พบ GitHub CLI และล็อกอินอยู่แล้ว - กำลังลองเปิด Pages ให้อัตโนมัติ...
REM สำคัญ: ต้องใส่ "build_type":"legacy" ด้วย ไม่งั้น GitHub จะค้างอยู่ที่
REM Source = "GitHub Actions" เหมือนเดิม ต่อให้ใส่ branch/path ไปแล้วก็ตาม
> "%TEMP%\samcha_pages_body.json" echo {"build_type":"legacy","source":{"branch":"main","path":"/docs"}}
gh api repos/siripat42th-netizen/SAMCHA/pages -X POST --input "%TEMP%\samcha_pages_body.json" >nul 2>"%TEMP%\samcha_pages_err.txt"
if errorlevel 1 (
    gh api repos/siripat42th-netizen/SAMCHA/pages -X PUT --input "%TEMP%\samcha_pages_body.json" >nul 2>"%TEMP%\samcha_pages_err.txt"
)
if errorlevel 1 (
    echo   ตั้งค่า Pages ผ่าน API ไม่สำเร็จ ข้อความ error จาก GitHub:
    type "%TEMP%\samcha_pages_err.txt"
    del "%TEMP%\samcha_pages_body.json" >nul 2>nul
    del "%TEMP%\samcha_pages_err.txt" >nul 2>nul
    goto :pages_manual
)
del "%TEMP%\samcha_pages_body.json" >nul 2>nul
del "%TEMP%\samcha_pages_err.txt" >nul 2>nul

gh api repos/siripat42th-netizen/SAMCHA/pages >nul 2>nul
if errorlevel 1 goto :pages_manual

echo   เปิด GitHub Pages สำเร็จ เว็บปาร์ตี้ของคุณควรจะพร้อมใช้งาน
echo   (ครั้งแรกอาจใช้เวลา 1-2 นาที) ที่:
echo     https://siripat42th-netizen.github.io/SAMCHA/
echo   นำลิงก์นี้ไปใส่ในช่อง "ลิงก์เว็บสำหรับ QR" ในแอป
goto :pages_done

:pages_manual
echo   ไม่สามารถตรวจสอบ/เปิด Pages ให้อัตโนมัติได้ ^(ไม่พบ GitHub CLI,
echo   ยังไม่ได้ล็อกอิน หรือเรียก API ไม่สำเร็จ^)
echo   หมายเหตุ: ถ้ามีปัญหา Pages อีกครั้ง ใช้ไฟล์ enable_github_pages.bat
echo   ที่แนบมาด้วยได้เลย ไม่ต้อง push โค้ดใหม่
echo   หรือทำเองตามขั้นตอนนี้ ^(ใช้เวลาประมาณ 30 วินาที^):
echo     1. เปิด https://github.com/siripat42th-netizen/SAMCHA/settings/pages
echo     2. ที่หัวข้อ "Build and deployment" -^> Source: เลือก "Deploy from a branch"
echo     3. Branch: main   Folder: /docs   -^> กด Save
echo     4. เว็บไซต์จะขึ้นที่: https://siripat42th-netizen.github.io/SAMCHA/
echo        นำลิงก์นี้ไปใส่ในช่อง "ลิงก์เว็บสำหรับ QR" ในแอป

:pages_done
echo.
pause
