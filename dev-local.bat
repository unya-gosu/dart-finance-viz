@echo off
cd /d "%~dp0"
where npm.cmd >nul 2>&1 && (
  call npm.cmd run dev:local
) || (
  echo npm.cmd 을 찾을 수 없습니다. Node.js 설치 여부를 확인하세요.
  pause
  exit /b 1
)
