@echo off
setlocal
node "%~dp0studio.cjs" open 2b
if errorlevel 1 (
  echo See scripts\context-lab\STUDIO.md for local requirements.
  pause
  exit /b 1
)
endlocal
