@echo off
rem  SSDZ Classic - restart the background sync service.
rem
rem  cmd.exe mis-parses UTF-8 Chinese INSIDE .cmd files, so this file stays ASCII-only.
rem
rem  Runs scripts\sync\sync.js restart:
rem    - re-reads scripts\sync\sync.config.json (token changes take effect),
rem    - re-registers the "SSDZ Sync" scheduled task (5-minute watchdog, survives logoff),
rem    - and picks up a newer scripts\sync\sync.js if you just received one.
rem
rem  Command line equivalent:  node scripts\sync\sync.js restart
rem
rem  chcp 65001 = let the console decode UTF-8 (node prints Chinese as UTF-8;
rem  without this the restart report shows up as mojibake).
setlocal
cd /d "%~dp0.."
chcp 65001 >nul 2>nul
where node >nul 2>nul
if errorlevel 1 (
  echo Node.js not found. Install it from https://nodejs.org first.
  pause
  exit /b 1
)
set "SYNCJS=%~dp0sync\sync.js"
if not exist "%SYNCJS%" set "SYNCJS=%~dp0tools\sync\sync.js"
node "%SYNCJS%" restart
echo.
echo Done. Press any key to close.
pause >nul
endlocal
