@echo off
chcp 65001 >nul
echo 正在启动暖星互助服务（需要 Node.js 22+）...
where node >nul 2>nul
if %errorlevel% neq 0 (
  echo [错误] 未检测到 node，请先安装 Node.js 22+ 并确保在 PATH 中。
  pause
  exit /b 1
)
node "%~dp0server\index.mjs"
pause
