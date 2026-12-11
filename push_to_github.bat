@echo off
setlocal enabledelayedexpansion

cd /d "%~dp0"
set "LOGFILE=%~dp0push_log.txt"
set "REPO_URL=https://github.com/siripat42th-netizen/SAMCHA.git"
set "REPO_PAGE=https://github.com/siripat42th-netizen/SAMCHA"
set "ACTIONS_PAGE=https://github.com/siripat42th-netizen/SAMCHA/actions"
set "CURRENT_REMOTE="
set "BASE_REF="

echo ============================================================
echo   SAMCHA - Safe GitHub Upload
echo   Target: %REPO_PAGE%
echo ============================================================
echo.
> "%LOGFILE%" echo SAMCHA GitHub push log - %DATE% %TIME%
>> "%LOGFILE%" echo Working folder: %CD%
>> "%LOGFILE%" echo Target: %REPO_URL%

where git >nul 2>nul
if errorlevel 1 goto :no_git

if not exist "build.gradle.kts" goto :wrong_folder
if not exist "app\src\main" goto :wrong_folder

if not exist ".git" (
    echo [1/6] Initializing local Git repository...
    git init >> "%LOGFILE%" 2>&1
    if errorlevel 1 goto :init_fail
)

git branch -M main >> "%LOGFILE%" 2>&1
if errorlevel 1 goto :branch_fail

git config user.name "SAMCHA" >> "%LOGFILE%" 2>&1
if errorlevel 1 goto :config_fail
git config user.email "siripat42th-netizen@users.noreply.github.com" >> "%LOGFILE%" 2>&1
if errorlevel 1 goto :config_fail

for /f "delims=" %%R in ('git remote get-url origin 2^>nul') do set "CURRENT_REMOTE=%%R"
if not defined CURRENT_REMOTE (
    git remote add origin "%REPO_URL%" >> "%LOGFILE%" 2>&1
    if errorlevel 1 goto :remote_fail
) else (
    if /I not "!CURRENT_REMOTE!"=="%REPO_URL%" (
        git remote set-url origin "%REPO_URL%" >> "%LOGFILE%" 2>&1
        if errorlevel 1 goto :remote_fail
    )
)

echo [2/6] Connecting to GitHub and checking remote branches...
git fetch origin >> "%LOGFILE%" 2>&1
if errorlevel 1 goto :fetch_fail

rem Support both existing main and older master branches. An empty remote is valid.
git rev-parse --verify refs/remotes/origin/main >nul 2>nul
if not errorlevel 1 set "BASE_REF=origin/main"
if defined BASE_REF goto :sync_remote

git rev-parse --verify refs/remotes/origin/master >nul 2>nul
if not errorlevel 1 set "BASE_REF=origin/master"
if defined BASE_REF goto :sync_remote

echo [3/6] No remote main/master branch found. Preparing the first push...
goto :stage_files

:sync_remote
echo [3/6] Checking local and remote history...
git rev-parse --verify HEAD >nul 2>nul
if errorlevel 1 goto :bootstrap_remote

git merge-base --is-ancestor !BASE_REF! HEAD >nul 2>nul
if not errorlevel 1 goto :stage_files

git merge-base --is-ancestor HEAD !BASE_REF! >nul 2>nul
if not errorlevel 1 (
    git reset --mixed !BASE_REF! >> "%LOGFILE%" 2>&1
    if errorlevel 1 goto :sync_fail
    goto :stage_files
)

goto :history_conflict

:bootstrap_remote
rem The ZIP has no local commit. Move only the branch/index to the remote tip;
rem keep the extracted project files in place so Git can compare and stage them.
git reset --mixed !BASE_REF! >> "%LOGFILE%" 2>&1
if errorlevel 1 goto :sync_fail

goto :stage_files

:stage_files
echo [4/6] Staging project files...
git add -A >> "%LOGFILE%" 2>&1
if errorlevel 1 goto :stage_fail

git diff --cached --quiet
if not errorlevel 1 goto :push_step

echo [5/6] Creating commit...
git commit -m "Update SAMCHA APK project" >> "%LOGFILE%" 2>&1
if errorlevel 1 goto :commit_fail

:push_step
echo [6/6] Pushing main to GitHub...
git push -u origin main >> "%LOGFILE%" 2>&1
if errorlevel 1 goto :push_fail

echo.
echo ============================================================
echo   SUCCESS - GitHub accepted the push.
echo   Repository: %REPO_PAGE%
echo   APK build:  %ACTIONS_PAGE%
echo ============================================================
echo.
echo Push command completed. Open the Repository and Actions page to verify.
echo Log saved to: %LOGFILE%
echo.
pause
exit /b 0

:no_git
echo [ERROR] Git is not installed or is not in PATH.
echo Install Git for Windows, then run this file again.
goto :fail

:wrong_folder
echo [ERROR] This is not the project root folder.
echo Keep this BAT beside build.gradle.kts and the app folder.
goto :fail

:init_fail
echo [ERROR] git init failed.
goto :fail

:branch_fail
echo [ERROR] Could not set the local branch to main.
goto :fail

:config_fail
echo [ERROR] Could not configure the local Git commit identity.
goto :fail

:remote_fail
echo [ERROR] Could not configure the origin remote.
goto :fail

:fetch_fail
echo.
echo [ERROR] Could not fetch from GitHub. Check the internet connection,
echo repository address, and GitHub sign-in. Details are in push_log.txt.
goto :fail

:sync_fail
echo [ERROR] Could not safely align the local branch with the remote branch.
goto :fail

:history_conflict
echo.
echo [ERROR] Local and GitHub histories have diverged.
echo No reset or force-push was performed. Use a fresh extraction of this ZIP,
echo or reconcile the local commits before trying again.
goto :fail

:stage_fail
echo [ERROR] Git could not stage the project files.
goto :fail

:commit_fail
echo [ERROR] Git could not create the commit.
goto :fail

:push_fail
findstr /I /C:"without 'workflow' scope" /C:"workflow file" /C:"workflows: write" /C:"resource not accessible by personal access token" "%LOGFILE%" >nul 2>nul
if not errorlevel 1 goto :workflow_permission

echo.
echo [ERROR] GitHub rejected the push. The exact response is shown below.
goto :fail

:workflow_permission
echo.
echo [ERROR] GitHub rejected an update to .github/workflows/build-apk.yml.
echo The sign-in token needs permission to update workflow files.
echo Classic PAT: enable the workflow scope and the required repository scope.
echo Fine-grained PAT: grant this repository Contents = Read and write,
echo and Workflows = Write. Then re-authenticate Git Credential Manager.
goto :fail

:fail
echo.
echo -------------------- PUSH LOG --------------------
if exist "%LOGFILE%" type "%LOGFILE%"
echo ---------------------------------------------------
echo.
echo Nothing was force-pushed. Do not paste any access token into this log.
echo Log saved to: %LOGFILE%
pause
exit /b 1
