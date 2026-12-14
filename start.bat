@echo off
chcp 65001 >nul
cd /d "%~dp0"
title 拾光站点
node server.js
echo.
echo 服务已停止，按任意键关闭窗口。
pause >nul