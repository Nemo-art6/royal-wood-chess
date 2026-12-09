@echo off
chcp 65001 >nul
title 木韻棋閣 · Royal Wood Chess Server
cd /d "%~dp0"
echo 正在啟動木韻棋閣線上對戰伺服器...
start "" http://localhost:3000
node server.js
pause
