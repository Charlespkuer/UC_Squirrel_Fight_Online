@echo off
setlocal
set "PYTHONUTF8=1"
python "%~dp0release-online.py" %*
set "release_status=%ERRORLEVEL%"
if "%~1"=="" pause
exit /b %release_status%
