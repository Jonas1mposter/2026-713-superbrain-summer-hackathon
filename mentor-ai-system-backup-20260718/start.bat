@echo off
chcp 65001 >nul
setlocal

REM ============================================================
REM  AI Mentor Management System - LAN 一键上线
REM  自动打包前端 + 开防火墙 + 启动服务 + 显示最新局域网 IP
REM ============================================================

REM --- 1. 自动提权（防火墙需要管理员权限）---
NET SESSION >nul 2>&1
if %errorLevel% neq 0 (
    echo [请求管理员权限...]
    powershell -Command "Start-Process -FilePath '%~f0' -Verb RunAs"
    exit /b
)

title AI Mentor System - LAN 上线
cd /d "%~dp0"

set "PY=C:\Users\mmm\.workbuddy\binaries\python\versions\3.13.12\python.exe"
set "NODE=C:\Users\mmm\.workbuddy\binaries\node\versions\22.22.2\node.exe"
set "FE=%~dp0frontend"
set "BE=%~dp0backend"

echo ============================================================
echo   AI Mentor Management System - 局域网一键上线
echo ============================================================
echo.

REM --- 2. 打包前端（保证 dist 是最新代码）---
echo [1/5] 打包前端 (vite build, 约 1 分钟)...
cd /d "%FE%"
"%NODE%" .\node_modules\vite\bin\vite.js build >nul 2>&1
if %errorLevel% equ 0 ( echo   前端打包完成。) else ( echo   前端打包失败，请检查 node 环境。)
echo.

REM --- 3. 防火墙放行 5000（Flask 同时托管前端+接口，单端口即可）---
echo [2/5] 配置 Windows 防火墙 (端口 5000)...
netsh advfirewall firewall delete rule name="MentorAI-5000" >nul 2>&1
netsh advfirewall firewall add rule name="MentorAI-5000" dir=in action=allow protocol=TCP localport=5000 >nul 2>&1
echo   防火墙规则已添加。
echo.

REM --- 4. 启动后端（5000，已绑定 0.0.0.0 并托管前端）---
set "B_RUNNING=0"
for /f "tokens=*" %%a in ('netstat -ano 2^>nul ^| findstr /i ":5000" ^| findstr /i "LISTENING"') do set "B_RUNNING=1"
if "%B_RUNNING%"=="1" (
    echo [3/5] 后端已在 5000 运行，跳过。
) else (
    echo [3/5] 启动后端 API + 前端托管 (端口 5000)...
    start "MentorAI-Backend" cmd /k "cd /d %BE% && %PY% app.py"
)
timeout /t 4 >nul

REM --- 5. 取局域网 IP ---
echo [4/5] 检测本机局域网 IP...
for /f "delims=" %%i in ('%PY% -c "import socket; s=socket.socket(socket.AF_INET,socket.SOCK_DGRAM); s.connect(('8.8.8.8',80)); print(s.getsockname()[0])"') do set "LANIP=%%i"

echo.
echo ============================================================
echo   上线完成！访问地址：
echo.
echo   本机：      http://localhost:5000
echo.
echo   另一台电脑（同一 WiFi/局域网）：
echo     门户首页  http://%LANIP%:5000
echo     导师注册  http://%LANIP%:5000/register
echo     学员注册  http://%LANIP%:5000/student-register
echo     登录      http://%LANIP%:5000/login
echo     管理后台  http://%LANIP%:5000/dashboard
echo.
echo ============================================================
echo   说明：
echo   - 所有数据（注册/匹配/报名）存在同一数据库，多台电脑实时同步。
echo   - IP 是 DHCP 动态分配的，重启路由器或重连网络后可能变化；
echo     若另一台打不开，重跑本脚本即可显示最新 IP。
echo   - 两台电脑必须连同一个 WiFi / 局域网。
echo ============================================================
echo.
echo   正在为本机打开首页...
start "" "http://localhost:5000"
echo.
echo   按任意键关闭本窗口（服务会在后台继续运行）...
pause >nul
