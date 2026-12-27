@echo off
setlocal EnableExtensions
title li-crm launcher

rem ============================================================
rem  li-crm one-click launcher
rem  Starts the local Next.js service and the Cloudflare tunnel.
rem
rem  NOTE: keep this file ASCII-only. cmd.exe reads .bat files as
rem  GBK/CP936, so non-ASCII text here would be garbled.
rem ============================================================

rem ---- config -------------------------------------------------
set "PROJECT=%~dp0"
set "TUNNEL=li-crm"
set "PORT=3000"
set "PUBLIC_URL=https://crm.yangliomg.bond"
set "CFDIR=%USERPROFILE%\.cloudflared"

rem Program Files contains parentheses, which breaks parsing inside
rem if-blocks. Expand it once here at top level.
set "PF86=%ProgramFiles(x86)%"
set "PF=%ProgramFiles%"

echo ============================================================
echo   li-crm launcher
echo ============================================================
echo.

rem ---- 1. preflight checks ------------------------------------
if not exist "%PROJECT%package.json" (
  echo [ERROR] package.json not found in: %PROJECT%
  echo         Put this .bat in the project root, or edit PROJECT above.
  goto :fail
)

where npm >nul 2>&1
if errorlevel 1 (
  echo [ERROR] npm not found in PATH. Install Node.js first.
  goto :fail
)

set "CF="
if exist "%PF86%\cloudflared\cloudflared.exe" set "CF=%PF86%\cloudflared\cloudflared.exe"
if not defined CF if exist "%PF%\cloudflared\cloudflared.exe" set "CF=%PF%\cloudflared\cloudflared.exe"
if not defined CF (
  where cloudflared >nul 2>&1
  if not errorlevel 1 set "CF=cloudflared"
)
if not defined CF (
  echo [ERROR] cloudflared not found.
  echo         Install: winget install --id Cloudflare.cloudflared
  goto :fail
)

if not exist "%CFDIR%\cert.pem" (
  echo [ERROR] Cloudflare cert not found: %CFDIR%\cert.pem
  echo         Run once: cloudflared tunnel login
  goto :fail
)

if not exist "%CFDIR%\config.yml" (
  echo [ERROR] Tunnel config not found: %CFDIR%\config.yml
  goto :fail
)

set "HAVE_CURL=1"
where curl >nul 2>&1
if errorlevel 1 set "HAVE_CURL=0"

echo [OK] project     : %PROJECT%
echo [OK] cloudflared : %CF%
echo.

rem ---- 2. local service ---------------------------------------
netstat -ano | findstr /C:":%PORT% " | findstr /C:"LISTENING" >nul
if errorlevel 1 (
  echo [1/3] Starting local service on port %PORT% ...
  start "li-crm server" /D "%PROJECT%" cmd /k npm run start
) else (
  echo [1/3] Port %PORT% already in use - skipping local service.
)

if "%HAVE_CURL%"=="1" (
  echo       Waiting for http://localhost:%PORT%/login ...
  curl -s -o nul --connect-timeout 3 --retry 30 --retry-delay 2 --retry-connrefused --retry-max-time 60 "http://localhost:%PORT%/login"
  if errorlevel 1 (
    echo [WARN] Local service did not respond. Check the "li-crm server" window.
  ) else (
    echo [OK]  Local service is up.
  )
) else (
  echo [WARN] curl not found - skipping readiness check.
)
echo.

rem ---- 3. tunnel ----------------------------------------------
tasklist /FI "IMAGENAME eq cloudflared.exe" 2>nul | findstr /I "cloudflared.exe" >nul
if errorlevel 1 (
  echo [2/3] Starting Cloudflare tunnel "%TUNNEL%" ...
  start "li-crm tunnel" /D "%PROJECT%" "%CF%" tunnel run %TUNNEL%
) else (
  echo [2/3] cloudflared already running - skipping tunnel.
)

if "%HAVE_CURL%"=="1" (
  echo       Waiting for %PUBLIC_URL% ...
  curl -s -o nul --connect-timeout 5 --retry 20 --retry-delay 3 --retry-connrefused --retry-max-time 90 "%PUBLIC_URL%/login"
  if errorlevel 1 (
    echo [WARN] Public URL not reachable yet. Check the "li-crm tunnel" window.
  ) else (
    echo [OK]  Public URL is reachable.
  )
) else (
  echo [WARN] curl not found - skipping readiness check.
)
echo.

rem ---- 4. done ------------------------------------------------
echo [3/3] Done.
echo.
echo   Local : http://localhost:%PORT%
echo   Public: %PUBLIC_URL%
echo.
echo   Server and tunnel keep running in their own windows.
echo   Closing this window does NOT stop them.
echo.

if not defined NO_BROWSER start "" "%PUBLIC_URL%"

pause
exit /b 0

:fail
echo.
pause
exit /b 1
