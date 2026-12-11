@echo off
chcp 65001 >nul
setlocal enabledelayedexpansion

REM ============================================================
REM  เปิด GitHub Pages ให้เว็บปาร์ตี้ของ SAMCHA (โฟลเดอร์ docs\)
REM  -> https://siripat42th-netizen.github.io/SAMCHA/
REM
REM  ใช้ไฟล์นี้ได้ทุกครั้งที่ลิงก์ "เว็บสำหรับ QR" ใช้งานไม่ได้
REM  เช่น หลังจากกด "Unpublish site" ในหน้า Settings > Pages
REM  ไฟล์นี้ไม่แตะโค้ดหรือ push อะไรเลย แค่เปิดสวิตช์ Pages ให้เท่านั้น
REM
REM  ต้องมี: GitHub CLI ("gh") และล็อกอินแล้ว ถ้าไม่มีจะขึ้นขั้นตอน
REM  ทำเองให้แทน
REM ============================================================

echo ============================================================
echo   เปิด GitHub Pages ให้ SAMCHA
echo   Repo:    https://github.com/siripat42th-netizen/SAMCHA
echo   ตั้งค่า: branch "main", โฟลเดอร์ "/docs"
echo ============================================================
echo.

where gh >nul 2>nul
if errorlevel 1 (
    echo [แจ้งเตือน] ไม่พบ GitHub CLI ^(gh^) ในเครื่องนี้
    goto :manual
)

echo กำลังตรวจสอบการล็อกอิน GitHub CLI...
gh auth status >nul 2>nul
if errorlevel 1 (
    echo   ยังไม่ได้ล็อกอิน - กำลังเปิดหน้าล็อกอิน...
    gh auth login
    gh auth status >nul 2>nul
    if errorlevel 1 (
        echo [ผิดพลาด] ยังล็อกอินไม่สำเร็จ ลองรันคำสั่ง "gh auth login" เองก่อน แล้วค่อยรันไฟล์นี้ใหม่
        pause
        exit /b 1
    )
)
echo   ล็อกอินเรียบร้อย
echo.

REM สำคัญ: ต้องใส่ "build_type":"legacy" ด้วย ไม่งั้น GitHub จะค้างอยู่ที่
REM Source = "GitHub Actions" เหมือนเดิม ต่อให้ใส่ branch/path ไปแล้วก็ตาม
echo กำลังตั้งค่า Pages ให้ build_type=legacy, branch=main, path=/docs ...
> "%TEMP%\samcha_pages_body.json" echo {"build_type":"legacy","source":{"branch":"main","path":"/docs"}}

gh api repos/siripat42th-netizen/SAMCHA/pages -X POST --input "%TEMP%\samcha_pages_body.json" >"%TEMP%\samcha_pages_out.json" 2>"%TEMP%\samcha_pages_err.txt"
if errorlevel 1 (
    echo   ยังไม่เคยสร้าง Pages มาก่อน หรือสร้างไว้แล้ว - ลองอัปเดตแทน...
    gh api repos/siripat42th-netizen/SAMCHA/pages -X PUT --input "%TEMP%\samcha_pages_body.json" >"%TEMP%\samcha_pages_out.json" 2>"%TEMP%\samcha_pages_err.txt"
    if errorlevel 1 (
        echo.
        echo [ผิดพลาด] ตั้งค่า Pages ผ่าน API ไม่สำเร็จ ข้อความ error จาก GitHub:
        type "%TEMP%\samcha_pages_err.txt"
        echo.
        del "%TEMP%\samcha_pages_body.json" >nul 2>nul
        del "%TEMP%\samcha_pages_err.txt" >nul 2>nul
        goto :manual
    )
)
del "%TEMP%\samcha_pages_body.json" >nul 2>nul
del "%TEMP%\samcha_pages_err.txt" >nul 2>nul

echo.
echo กำลังตรวจสอบผลลัพธ์...
gh api repos/siripat42th-netizen/SAMCHA/pages >"%TEMP%\samcha_pages_verify.json" 2>nul
if errorlevel 1 goto :manual

findstr /c:"\"status\":\"built\"" "%TEMP%\samcha_pages_verify.json" >nul 2>nul
if errorlevel 1 (
    findstr /c:"\"status\":null" "%TEMP%\samcha_pages_verify.json" >nul 2>nul
    if not errorlevel 1 (
        echo   เปิดใช้งานแล้ว กำลังสร้างเว็บไซต์ครั้งแรก ^(อาจใช้เวลา 1-2 นาที^)
        echo   รอสักครู่แล้วลองเปิดลิงก์ด้านล่างอีกครั้ง
    )
) else (
    echo   เปิดใช้งานแล้ว และเว็บไซต์พร้อมใช้งานแล้ว
)
del "%TEMP%\samcha_pages_verify.json" >nul 2>nul

echo.
echo ============================================================
echo เสร็จแล้ว! เว็บปาร์ตี้ของคุณควรจะเข้าถึงได้ที่:
echo   https://siripat42th-netizen.github.io/SAMCHA/
echo นำลิงก์นี้ไปใส่ในช่อง "ลิงก์เว็บสำหรับ QR" ในแอป
echo ^(ถ้าเปิดแล้วขึ้น 404 ให้รอ 1-2 นาทีแล้วลองรีเฟรชอีกครั้ง
echo  GitHub Pages ใช้เวลาสักพักหลังเปิดใช้งานใหม่^)
echo ============================================================
echo.
pause
exit /b 0

:manual
echo.
echo ทำเองตามขั้นตอนนี้แทน ^(ใช้เวลาประมาณ 30 วินาที^):
echo   1. เปิด https://github.com/siripat42th-netizen/SAMCHA/settings/pages
echo   2. ที่หัวข้อ "Build and deployment" -^> Source: เลือก "Deploy from a branch"
echo   3. Branch: main   Folder: /docs   -^> กด Save
echo   4. เว็บไซต์จะขึ้นที่: https://siripat42th-netizen.github.io/SAMCHA/
echo      นำลิงก์นี้ไปใส่ในช่อง "ลิงก์เว็บสำหรับ QR" ในแอป
echo.
pause
exit /b 1
