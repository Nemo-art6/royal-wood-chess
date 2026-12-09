@echo off
chcp 65001 >nul
title 木韻棋閣 · 外網連線（一鍵啟動）
cd /d "%~dp0"

echo ============================================================
echo   ♛ 木韻棋閣 · Royal Wood Chess 外網連線啟動中
echo ============================================================
echo.
echo [1/2] 啟動本機西洋棋伺服器（埠號 3000）...
start "Royal Wood Chess Server" /min cmd /c "node server.js"
timeout /t 2 /nobreak >nul

echo [2/2] 建立免費 HTTPS 外網通道（支援 WebSocket）...
where cloudflared >nul 2>nul
if not errorlevel 1 (
  echo 嘗試使用 Cloudflare Tunnel...
  cloudflared tunnel --url http://localhost:3000 --protocol http2
  echo.
  echo Cloudflare Tunnel 已結束或目前限流，自動改用 localhost.run SSH 通道...
  echo.
)

echo 請複製下方出現的 https://xxxx.lhr.life 網址分享給朋友！
echo （保持此視窗開啟即可持續連線，按 Ctrl+C 可關閉外網通道）
echo.
ssh -T -o StrictHostKeyChecking=accept-new -o ServerAliveInterval=30 -R 80:localhost:3000 nokey@localhost.run
pause
