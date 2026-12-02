@echo off
setlocal
set "PYTHONUTF8=1"
python "%~dp0release-online.py" %*
exit /b %ERRORLEVEL%
