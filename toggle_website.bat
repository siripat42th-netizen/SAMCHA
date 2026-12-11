@echo off
chcp 65001 >nul
setlocal enabledelayedexpansion

REM ============================================================
REM  สวิตช์เปิด-ปิดเว็บ SAMCHA ทั้งเว็บชั่วคราว (ไม่กระทบแอป APK)
REM  เว็บ: https://siripat42th-netizen.github.io/SAMCHA/
REM ============================================================

cd /d "%~dp0"

set "CFG1=docs\js\core\site-config.js"
set "CFG2=app\src\main\assets\www\js\core\site-config.js"

if not exist "%CFG1%" (
    echo [ผิดพลาด] ไม่พบไฟล์ %CFG1%
    echo กรุณาวางไฟล์ .bat นี้ไว้ในโฟลเดอร์หลักของโปรเจกต์
    echo.
    pause
    exit /b 1
)

:menu
cls
echo ============================================================
echo   สวิตช์เปิด-ปิดเว็บชั่วคราว (ไม่กระทบแอป APK)
echo   เว็บ: https://siripat42th-netizen.github.io/SAMCHA/
echo ============================================================
echo.

findstr /C:"webEnabled: false" "%CFG1%" >nul 2>nul
if %errorlevel%==0 (
    echo   สถานะปัจจุบันในเครื่อง: [ ปิดเว็บชั่วคราวอยู่ ]
) else (
    echo   สถานะปัจจุบันในเครื่อง: [ เปิดเว็บใช้งานปกติ ]
)

echo.
echo   เลือกการทำงาน:
echo     [1] เปิดเว็บ ^(ใช้งานได้ตามปกติ^)
echo     [2] ปิดเว็บชั่วคราว ^(ขึ้นหน้าปิดให้บริการทุกหน้า^)
echo     [0] ยกเลิก / ออก
echo.
set "CHOICE="
set /p CHOICE=พิมพ์ตัวเลขแล้วกด Enter ^(1, 2 หรือ 0^): 

if "%CHOICE%"=="1" (
    set "TARGET_VAL=true"
    set "STATUS_TH=เปิดเว็บใช้งานปกติ"
    set "COMMIT_MSG=Enable website"
    goto :apply
)
if "%CHOICE%"=="2" (
    set "TARGET_VAL=false"
    set "STATUS_TH=ปิดเว็บชั่วคราว"
    set "COMMIT_MSG=Disable website temporarily"
    goto :apply
)
if "%CHOICE%"=="0" exit /b 0

echo.
echo กรุณาพิมพ์ 1, 2 หรือ 0 เท่านั้น
timeout /t 2 >nul
goto :menu

:apply
echo.
echo กำลังปรับสถานะเป็น: %STATUS_TH% ...

powershell -NoProfile -ExecutionPolicy Bypass -Command ^
  "$files = @('%CFG1%', '%CFG2%');" ^
  "$utf8NoBom = New-Object System.Text.UTF8Encoding($false);" ^
  "foreach ($f in $files) {" ^
  "  if (Test-Path $f) {" ^
  "    $txt = [System.IO.File]::ReadAllText($f, [System.Text.Encoding]::UTF8);" ^
  "    $newTxt = [regex]::Replace($txt, 'webEnabled:\s*(true|false)', 'webEnabled: %TARGET_VAL%');" ^
  "    [System.IO.File]::WriteAllText($f, $newTxt, $utf8NoBom);" ^
  "  }" ^
  "}"

if errorlevel 1 (
    echo [ผิดพลาด] แก้ไขไฟล์ไม่สำเร็จ
    pause
    exit /b 1
)

findstr /C:"webEnabled: %TARGET_VAL%" "%CFG1%" >nul 2>nul
if errorlevel 1 (
    echo [ผิดพลาด] ตรวจสอบค่าหลังแก้ไขไม่ผ่าน
    pause
    exit /b 1
)

echo ปรับไฟล์ในเครื่องเรียบร้อยแล้ว: [ %STATUS_TH% ]
echo.

where git >nul 2>nul
if errorlevel 1 (
    echo [แจ้งเตือน] ไม่พบ Git ในเครื่องนี้ จึงอัปขึ้น GitHub อัตโนมัติไม่ได้
    echo กรุณาติดตั้ง Git หรือแก้ไฟล์บน GitHub ด้วยตนเอง
    echo.
    pause
    exit /b 0
)

if not exist ".git" (
    echo [แจ้งเตือน] โฟลเดอร์นี้ยังไม่เคยเชื่อมต่อกับ GitHub
    echo กรุณาดับเบิลคลิกไฟล์ push_to_github.bat ให้เสร็จก่อน 1 ครั้ง
    echo จากนั้นครั้งต่อไปไฟล์นี้จะกดเปิด-ปิดแล้วอัปขึ้นเว็บให้อัตโนมัติทันทีครับ
    echo.
    pause
    exit /b 0
)

echo กำลังอัปเดตสถานะขึ้น GitHub ...
git config user.name "SAMCHA"
git config user.email "siripat42th-netizen@users.noreply.github.com"

git add "%CFG1%"
if exist "%CFG2%" git add "%CFG2%"

git commit -m "%COMMIT_MSG%"
git push origin main
if errorlevel 1 (
    echo.
    echo [ผิดพลาด] ส่งขึ้น GitHub ไม่สำเร็จ
    echo สาเหตุที่พบบ่อย: ยังไม่ได้ล็อกอิน GitHub, ไม่มีเน็ต หรือไฟล์บน GitHub ใหม่กว่าเครื่องนี้
    echo แนะนำ: ลองดับเบิลคลิก push_to_github.bat เพื่อซิงก์โฟลเดอร์ใหม่ก่อนครับ
    echo.
    pause
    exit /b 1
)

echo.
echo ============================================================
echo   สำเร็จ! สถานะเว็บตอนนี้คือ: [ %STATUS_TH% ]
echo   รอประมาณ 1-2 นาที เว็บจะเปลี่ยนสถานะให้อัตโนมัติครับ
echo   ^(แอป APK ในมือถือยังเปิดเล่นได้ตามปกติเสมอ^)
echo ============================================================
echo.
pause
exit /b 0
