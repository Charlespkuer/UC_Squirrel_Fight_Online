@echo off
setlocal DisableDelayedExpansion
if not defined QWEN4_HOME set "QWEN4_HOME=E:\AI\Qwen4-35B-A3B"
if not exist "%QWEN4_HOME%\Tools\start-ollama.ps1" (
  >&2 echo Qwen service launcher not found under "%QWEN4_HOME%".
  exit /b 1
)
set "CLAUDE_EXE=%USERPROFILE%\.local\bin\claude.exe"
if not exist "%CLAUDE_EXE%" set "CLAUDE_EXE=%APPDATA%\npm\claude.cmd"
if not exist "%CLAUDE_EXE%" (
  >&2 echo Claude Code not found. Install from https://claude.ai/install.ps1
  exit /b 1
)
for %%I in ("%~dp0..") do set "QWEN_PROJECT=%%~fI"
pushd "%QWEN4_HOME%" || exit /b 1
powershell.exe -NoProfile -ExecutionPolicy Bypass -File "%QWEN4_HOME%\Tools\start-ollama.ps1" >nul
if errorlevel 1 (
  popd
  exit /b 1
)
set "ANTHROPIC_BASE_URL=http://127.0.0.1:11443"
set "ANTHROPIC_AUTH_TOKEN=ollama"
set "ANTHROPIC_API_KEY="
set "ANTHROPIC_DEFAULT_OPUS_MODEL=qwen4-35b-a3b-iq2s"
set "ANTHROPIC_DEFAULT_SONNET_MODEL=qwen4-35b-a3b-iq2s"
set "ANTHROPIC_DEFAULT_HAIKU_MODEL=qwen4-35b-a3b-iq2s"
set "CLAUDE_CODE_SUBAGENT_MODEL=qwen4-35b-a3b-iq2s"
set "CLAUDE_CODE_MAX_CONTEXT_TOKENS=65536"
set "CLAUDE_CODE_MAX_OUTPUT_TOKENS=8192"
set "QWEN_VISION_ROOT=%QWEN_PROJECT%"
call "%CLAUDE_EXE%" --settings "%~dp0claude-qwen-settings.json" --mcp-config "%~dp0claude-qwen-mcp.json" --model qwen4-35b-a3b-iq2s --add-dir "%QWEN_PROJECT%" --append-system-prompt "The project is in %QWEN_PROJECT%. Start with AGENTS.fast.md, then read the relevant sections of root AGENTS.md and applicable nested AGENTS.md before project changes. Read large files in focused ranges (normally 80-120 lines), search for relevant symbols first, and avoid repeating reads. Keep tool output concise. For screenshots, icons, diagrams, or other image contents, call the qwen-vision inspect_image MCP tool with a local image path and a focused question; the main model is text-only. Do not send images directly to the text model. If an image is pasted, obtain a local file path first. Keep the working directory outside the project." %*
set "QWEN_EXIT=%ERRORLEVEL%"
popd
exit /b %QWEN_EXIT%
