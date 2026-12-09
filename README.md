# 木韻棋閣 · Royal Wood Chess

一款採用**典雅木質古典書房風格**打造的完整西洋棋網站，純 HTML / CSS / JavaScript 開發（零建置工具、零外部套件相依）。

## 主要特色

- **完整三種對戰模式**：
  - **人機對戰（AI）**：內建三段難度（初學雅客／書房棋手／古典大師），結合 Alpha-Beta 剪枝、靜態搜尋（Quiescence Search）、位置評分表與經典開局庫。
  - **本機雙人對戰**：同機輪流對弈，可開啟「每步自動翻轉視角」。
  - **線上開房即時對戰**：內建零相依 Node.js WebSocket 伺服器，支援建立 6 碼房間、一鍵複製邀請連結、同步計時、線上提和／悔棋／認輸／交換執子再戰與觀戰。
- **完整國際西洋棋規則**：
  - 合法步提示、王車易位（O-O / O-O-O）、吃過路兵（En Passant）、兵升變選單（后／車／象／馬）、將軍紅光警示。
  - 完整勝負與和棋判定：將死、逼和、子力不足、三次重複局面、五十步規則、超時。
- **典雅木質視覺與擬真互動**：
  - 三款實木棋盤配色切換：經典胡桃與楓木、皇家紅木與象牙、莊園橡木與橄欖。
  - 手工質感象牙白／黑檀黑 Staunton SVG 棋子與 Web Audio 擬真木質落子音效。
  - 支援**拖曳下棋**與**點擊落子**雙操作模式。
  - 羊皮紙風格標準代數記譜（SAN）棋譜冊，支援點擊任意步數覆盤、複製與匯出 `.pgn` 棋譜。
  - 支援多種棋鐘設定（不限時、3+0、3+2、5+0、10+0、15+10）。

## 啟動方式

### 方式一：內網（區域網路／同 Wi-Fi）多人對戰
1. 首次使用內網對戰時，對 `allow-lan-firewall.bat` 按右鍵 → **以系統管理員身分執行**（僅放行同區網 `LocalSubnet` 的 TCP 3000 埠，避免被 Windows 防火牆阻擋）。
2. 雙擊 `start-lan.bat`（或執行 `node server.js`），終端機會顯示您的區網網址（例如 `http://192.168.50.108:3000`）。
3. 在「線上開房」建立房間後，面板會自動顯示**內網連線網址**，點擊「複製邀請連結」傳給同 Wi-Fi 的手機或電腦即可立即開局！

### 方式二：外網即時連線（Cloudflare Tunnel，免費免部署）
1. 直接雙擊 `start-public.bat`（會自動啟動伺服器並呼叫 `cloudflared`）。
2. 複製視窗中顯示的 `https://xxxx.trycloudflare.com` 網址，切換到「線上開房」建立房間後，將邀請連結傳給外網朋友即可即時對戰！

### 方式三：雲端 24 小時免費部署（永久固定網址）
專案已內建 `package.json`、`render.yaml`、`Dockerfile` 與 `/health` 健康檢查端點，且無須安裝任何 npm 套件：
- **Render（推薦免費方案）**：將本專案上傳至 GitHub → 登入 [Render](https://render.com) → 點選 **New + → Blueprint**（或 **Web Service**）→ 選擇此儲存庫即可自動辨識 `render.yaml` 並完成部署，取得 `https://<您的名稱>.onrender.com` 永久網址（完整支援 WebSocket）。
- **Railway / Fly.io**：直接連結 GitHub 或以專案內的 `Dockerfile` 部署即可。

### 方式四：離線直接遊玩（人機對戰＋本機雙人）
直接雙擊開啟 `public/index.html`，免伺服器即可離線遊玩人機對戰與本機雙人模式！

## 專案結構

```text
chess-website/
├── server.js               # 零相依 Node.js HTTP + WebSocket 線上開房伺服器
├── start-server.bat        # Windows 一鍵啟動腳本
├── tests/
│   └── chess-engine.test.js # 棋規引擎、AI 與線上房伺服器自動化測試
└── public/
    ├── index.html          # 主頁面
    ├── css/styles.css      # 典雅木質古典風格樣式
    └── js/
        ├── chess-engine.js # 完整 FIDE 西洋棋規則引擎
        ├── chess-ai.js     # 多難度 AI 引擎
        ├── chess-pieces.js # 經典 Staunton 象牙／黑檀木 SVG 棋子
        ├── sound-engine.js # Web Audio 擬真木質音效合成器
        ├── online-client.js# WebSocket 線上開房連線模組
        └── app.js          # 互動棋盤、拖曳、計時器與棋譜控制器
```
