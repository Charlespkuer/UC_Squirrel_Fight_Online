@echo off
setlocal DisableDelayedExpansion
if not defined QWEN4_HOME set "QWEN4_HOME=E:\AI\Qwen4-35B-A3B"
if not exist "%QWEN4_HOME%\Tools\workspace.ps1" (
  >&2 echo Qwen4 workspace launcher missing under "%QWEN4_HOME%". Set QWEN4_HOME to the installation directory.
  exit /b 1
)
for %%I in ("%~dp0..") do set "SSDZ_QWEN4_ROOT=%%~fI"
pushd "%TEMP%" || exit /b 1
if not defined QWEN4_WORKSPACE_CTX set "QWEN4_WORKSPACE_CTX=32768"
powershell.exe -NoProfile -ExecutionPolicy Bypass -File "%QWEN4_HOME%\Tools\workspace.ps1" -Root "%SSDZ_QWEN4_ROOT%" %*
set "SSDZ_QWEN4_EXIT=%ERRORLEVEL%"
popd
exit /b %SSDZ_QWEN4_EXIT%
