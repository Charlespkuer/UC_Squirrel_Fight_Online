@echo off
setlocal
set "PYTHONUTF8=1"
python "%~dp0release-online.py" %*
set "RC=%ERRORLEVEL%"
if not "%~1"=="" exit /b %RC%
if not "%RC%"=="0" (
  echo.
  echo [release-online] stopped with exit code %RC%.
  echo See out\release-online\release.log for details.
  echo Press any key to close this window.
  pause >nul
)
exit /b %RC%
