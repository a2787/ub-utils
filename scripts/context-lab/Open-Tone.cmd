@echo off
setlocal
node "%~dp0prag_live.cjs" open 2b
if errorlevel 1 (
  echo See scripts\context-lab\PRAGMATICS.md for local requirements.
  pause
  exit /b 1
)
endlocal
