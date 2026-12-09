/**
 * Royal Wood Chess - Main Application Controller
 * Coordinates ChessEngine, ChessAI, SoundEngine, OnlineClient,
 * Pointer Drag-and-Drop + Click-to-Move, Clocks, Replay Ledger & Modals.
 */
(function () {
  'use strict';

  const { ChessEngine, ChessAI, ChessPieces, SoundEngine, OnlineClient } = window;

  const TIME_PRESETS = {
    none:    { baseMs: 0, incMs: 0, label: '不限時' },
    '3+0':   { baseMs: 3 * 60 * 1000, incMs: 0, label: '3+0 超快' },
    '3+2':   { baseMs: 3 * 60 * 1000, incMs: 2000, label: '3+2 閃電' },
    '5+0':   { baseMs: 5 * 60 * 1000, incMs: 0, label: '5+0 快棋' },
    '10+0':  { baseMs: 10 * 60 * 1000, incMs: 0, label: '10+0 經典' },
    '15+10': { baseMs: 15 * 60 * 1000, incMs: 10000, label: '15+10 慢棋' }
  };

  const AI_LABELS = {
    easy: '初學雅客 (AI)',
    medium: '書房棋手 (AI)',
    hard: '古典大師 (AI)'
  };

  // Application State
  const state = {
    engine: new ChessEngine(),
    ai: new ChessAI(),
    sound: new SoundEngine(),
    online: null,

    mode: 'ai', // 'ai' | 'local' | 'online'
    aiDifficulty: 'medium',
    aiColorPref: 'w',
    playerColor: 'w', // Used in AI & Online modes ('w' | 'b' | 'spectator')
    onlineColorPref: 'w',
    timeControl: '5+0',
    autoFlipLocal: false,
    showHints: true,
    showCoords: true,
    flipped: false,

    selected: null, // { row, col }
    legalTargets: [], // legal move objects for selected square
    pendingPromotion: null, // { from, to }
    aiThinking: false,
    aiTimerId: null,

    // Replay / history inspection (-1 = live board, 0 = initial pos, k = after k moves)
    viewPly: -1,

    // Clocks
    clocks: { w: 300000, b: 300000 },
    clockStarted: false,
    lastTickAt: null,
    clockInterval: null,
    lastLowTickSec: { w: -1, b: -1 },

    // Online state
    onlineStatus: 'idle', // 'idle' | 'waiting' | 'playing' | 'ended'
    onlinePlayers: { w: false, b: false },
    pendingOffer: null, // { kind: 'draw' | 'undo', from }
    lanUrls: [],
    publicUrl: null,
    isCloud: false,
    customLanUrl: 'http://192.168.50.108:3000',
    inviteNetMode: 'external', // 'external' | 'lan'
    qrCollapsed: false,
    clientId: null,
    chatMessages: [],

    // Pointer Drag state
    drag: null
  };

  // DOM References
  const dom = {
    board: document.getElementById('chessboard'),
    dragGhost: document.getElementById('drag-ghost'),
    toast: document.getElementById('toast'),

    modeTabs: document.querySelectorAll('.mode-tab'),
    panelAi: document.getElementById('panel-ai'),
    panelLocal: document.getElementById('panel-local'),
    panelOnline: document.getElementById('panel-online'),
    sectionStartLocal: document.getElementById('section-start-local'),

    aiDiffBtns: document.querySelectorAll('#ai-difficulty-group .seg-btn'),
    aiColorBtns: document.querySelectorAll('#ai-color-group .seg-btn'),
    onlineColorBtns: document.querySelectorAll('#online-color-group .seg-btn'),
    timeChips: document.querySelectorAll('#time-control-group .time-chip'),
    woodDots: document.querySelectorAll('.wood-dot'),

    optAutoFlip: document.getElementById('opt-auto-flip'),
    optShowHints: document.getElementById('opt-show-hints'),
    optShowCoords: document.getElementById('opt-show-coords'),

    btnNewGame: document.getElementById('btn-new-game'),
    btnSound: document.getElementById('btn-sound'),
    volumeSlider: document.getElementById('volume-slider'),
    volumeValue: document.getElementById('volume-value'),
    btnRules: document.getElementById('btn-rules'),
    btnCloseRules: document.getElementById('btn-close-rules'),
    rulesModal: document.getElementById('rules-modal'),

    // Online controls
    onlineOfflineNotice: document.getElementById('online-offline-notice'),
    onlineLobbyControls: document.getElementById('online-lobby-controls'),
    onlineRoomActive: document.getElementById('online-room-active'),
    btnCreateRoom: document.getElementById('btn-create-room'),
    btnJoinRoom: document.getElementById('btn-join-room'),
    inputRoomCode: document.getElementById('input-room-code'),
    displayRoomCode: document.getElementById('display-room-code'),
    onlineRoomStatus: document.getElementById('online-room-status'),
    onlineStatusDot: document.getElementById('online-status-dot'),
    btnCopyCode: document.getElementById('btn-copy-code'),
    btnCopyInvite: document.getElementById('btn-copy-invite'),
    btnLeaveRoom: document.getElementById('btn-leave-room'),
    netPills: document.querySelectorAll('.net-pill'),
    inviteUrlPreview: document.getElementById('invite-url-preview'),
    btnToggleQr: document.getElementById('btn-toggle-qr'),
    customLanRow: document.getElementById('custom-lan-row'),
    inputCustomLan: document.getElementById('input-custom-lan'),
    btnSaveCustomLan: document.getElementById('btn-save-custom-lan'),
    roomQrWrap: document.getElementById('room-qr-wrap'),
    roomQrBox: document.getElementById('room-qr-box'),
    inviteQrDesc: document.getElementById('invite-qr-desc'),
    btnZoomQr: document.getElementById('btn-zoom-qr'),
    qrModal: document.getElementById('qr-modal'),
    qrModalSvg: document.getElementById('qr-modal-svg'),
    qrModalDesc: document.getElementById('qr-modal-desc'),
    qrModalUrl: document.getElementById('qr-modal-url'),
    btnModalCopyCode: document.getElementById('btn-modal-copy-code'),
    btnModalCopyUrl: document.getElementById('btn-modal-copy-url'),
    btnCloseQr: document.getElementById('btn-close-qr'),
    chatMessages: document.getElementById('chat-messages'),
    chatCountBadge: document.getElementById('chat-count-badge'),
    chatForm: document.getElementById('chat-form'),
    chatInput: document.getElementById('chat-input'),
    chatQuickBtns: document.querySelectorAll('.chat-quick-btn'),

    onlineRequestBanner: document.getElementById('online-request-banner'),
    onlineRequestText: document.getElementById('online-request-text'),
    btnAcceptRequest: document.getElementById('btn-accept-request'),
    btnDeclineRequest: document.getElementById('btn-decline-request'),

    // Player plates & clocks
    plateTop: document.getElementById('plate-top'),
    plateBottom: document.getElementById('plate-bottom'),
    emblemTop: document.getElementById('emblem-top'),
    emblemBottom: document.getElementById('emblem-bottom'),
    nameTop: document.getElementById('name-top'),
    nameBottom: document.getElementById('name-bottom'),
    turnDotTop: document.getElementById('turn-dot-top'),
    turnDotBottom: document.getElementById('turn-dot-bottom'),
    capturedTop: document.getElementById('captured-top'),
    capturedBottom: document.getElementById('captured-bottom'),
    clockTop: document.getElementById('clock-top'),
    clockBottom: document.getElementById('clock-bottom'),

    // Action buttons
    btnUndo: document.getElementById('btn-undo'),
    btnFlip: document.getElementById('btn-flip'),
    btnDraw: document.getElementById('btn-draw'),
    btnResign: document.getElementById('btn-resign'),

    // Overlays
    promoOverlay: document.getElementById('promotion-overlay'),
    promoChoices: document.getElementById('promo-choices'),
    btnCancelPromo: document.getElementById('btn-cancel-promo'),
    gameoverOverlay: document.getElementById('gameover-overlay'),
    gameoverCrest: document.getElementById('gameover-crest'),
    gameoverTitle: document.getElementById('gameover-title'),
    gameoverReason: document.getElementById('gameover-reason'),
    btnRematch: document.getElementById('btn-rematch'),
    btnInspectBoard: document.getElementById('btn-inspect-board'),

    // Right panel
    statusBanner: document.getElementById('status-banner'),
    statusText: document.getElementById('status-text'),
    replayNotice: document.getElementById('replay-notice'),
    btnBackLive: document.getElementById('btn-back-live'),
    moveCountBadge: document.getElementById('move-count-badge'),
    moveList: document.getElementById('move-list'),
    btnNavStart: document.getElementById('btn-nav-start'),
    btnNavPrev: document.getElementById('btn-nav-prev'),
    btnNavNext: document.getElementById('btn-nav-next'),
    btnNavEnd: document.getElementById('btn-nav-end'),
    btnCopyPgn: document.getElementById('btn-copy-pgn'),
    btnDownloadPgn: document.getElementById('btn-download-pgn')
  };

  let toastTimer = null;
  function showToast(msg, duration = 2600) {
    dom.toast.textContent = msg;
    dom.toast.classList.remove('hidden');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => {
      dom.toast.classList.add('hidden');
    }, duration);
  }

  function formatClock(ms) {
    if (state.timeControl === 'none') return '∞';
    const clamped = Math.max(0, ms);
    const totalSec = Math.ceil(clamped / 1000);
    if (clamped < 10000 && clamped > 0) {
      const sec = Math.floor(clamped / 1000);
      const tenths = Math.floor((clamped % 1000) / 100);
      return `00:0${sec}.${tenths}`;
    }
    const mins = Math.floor(totalSec / 60);
    const secs = totalSec % 60;
    return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
  }

  function getActiveEngineForDisplay() {
    if (state.viewPly === -1 || state.viewPly >= state.engine.history.length) {
      return state.engine;
    }
    if (state.viewPly === 0) {
      return new ChessEngine();
    }
    const targetRecord = state.engine.history[state.viewPly - 1];
    return new ChessEngine(targetRecord.fenAfter);
  }

  function isViewingHistory() {
    return state.viewPly !== -1 && state.viewPly < state.engine.history.length;
  }

  function canHumanInteractNow() {
    if (isViewingHistory()) return false;
    if (state.pendingPromotion) return false;
    if (state.engine.getGameStatus().isGameOver) return false;

    if (state.mode === 'ai') {
      return !state.aiThinking && state.engine.turn === state.playerColor;
    }
    if (state.mode === 'local') {
      return true;
    }
    if (state.mode === 'online') {
      return (
        state.onlineStatus === 'playing' &&
        (state.playerColor === 'w' || state.playerColor === 'b') &&
        state.engine.turn === state.playerColor
      );
    }
    return false;
  }

  /* ==========================================================================
     Clock Management
     ========================================================================== */
  function resetClocks() {
    stopClockLoop();
    const preset = TIME_PRESETS[state.timeControl] || TIME_PRESETS['5+0'];
    state.clocks = { w: preset.baseMs, b: preset.baseMs };
    state.clockStarted = false;
    state.lastTickAt = null;
    state.lastLowTickSec = { w: -1, b: -1 };
    renderClocks();
  }

  function startClockLoop() {
    if (state.timeControl === 'none') return;
    if (state.clockInterval) return;
    state.lastTickAt = performance.now();
    state.clockInterval = setInterval(tickClock, 100);
  }

  function stopClockLoop() {
    if (state.clockInterval) {
      clearInterval(state.clockInterval);
      state.clockInterval = null;
    }
    state.lastTickAt = null;
  }

  function tickClock() {
    if (state.timeControl === 'none') return;
    const status = state.engine.getGameStatus();
    if (status.isGameOver) {
      stopClockLoop();
      return;
    }
    if (state.mode === 'online' && state.onlineStatus !== 'playing') {
      return;
    }
    if (!state.clockStarted) return;

    const now = performance.now();
    const delta = state.lastTickAt ? now - state.lastTickAt : 0;
    state.lastTickAt = now;

    const active = state.engine.turn;
    state.clocks[active] = Math.max(0, state.clocks[active] - delta);

    // Subtle tick under 12s for human side
    const secLeft = Math.ceil(state.clocks[active] / 1000);
    if (secLeft <= 12 && secLeft > 0 && state.lastLowTickSec[active] !== secLeft) {
      state.lastLowTickSec[active] = secLeft;
      if (state.mode !== 'ai' || active === state.playerColor) {
        state.sound.playTick();
      }
    }

    renderClocks();

    if (state.clocks[active] <= 0 && state.mode !== 'online') {
      stopClockLoop();
      const winner = active === 'w' ? 'b' : 'w';
      state.engine.setManualResult('timeout', winner, '超時判負');
      state.sound.playGameOver();
      renderAll();
      showGameOverModal();
    }
  }

  function applyClockIncrement(movedColor) {
    if (state.timeControl === 'none') return;
    const preset = TIME_PRESETS[state.timeControl];
    if (preset && preset.incMs > 0) {
      state.clocks[movedColor] += preset.incMs;
    }
  }

  /* ==========================================================================
     Game Lifecycle
     ========================================================================== */
  function startNewLocalOrAiGame() {
    clearTimeout(state.aiTimerId);
    state.aiThinking = false;
    state.selected = null;
    state.legalTargets = [];
    state.pendingPromotion = null;
    state.viewPly = -1;
    dom.promoOverlay.classList.add('hidden');
    dom.gameoverOverlay.classList.add('hidden');

    state.engine.reset();
    resetClocks();

    if (state.mode === 'ai') {
      if (state.aiColorPref === 'random') {
        state.playerColor = Math.random() < 0.5 ? 'w' : 'b';
      } else {
        state.playerColor = state.aiColorPref;
      }
      state.flipped = state.playerColor === 'b';
    } else if (state.mode === 'local') {
      state.playerColor = 'w';
      state.flipped = false;
    }

    renderAll();

    if (state.mode === 'ai' && state.playerColor === 'b') {
      scheduleAiMove();
    }
  }

  function scheduleAiMove() {
    if (state.mode !== 'ai') return;
    if (state.engine.getGameStatus().isGameOver) return;
    if (state.engine.turn === state.playerColor) return;

    state.aiThinking = true;
    renderStatus();

    clearTimeout(state.aiTimerId);
    state.aiTimerId = setTimeout(() => {
      const move = state.ai.getBestMove(state.engine, state.aiDifficulty);
      state.aiThinking = false;
      if (!move) {
        renderAll();
        return;
      }
      executeLocalMove(move.from, move.to, move.promotion);
    }, 320);
  }

  function playSoundForRecord(record, status) {
    if (status.isGameOver) {
      state.sound.playGameOver();
    } else if (record.isCheck) {
      state.sound.playCheck();
    } else if (record.promotion) {
      state.sound.playPromote();
    } else if (record.castling) {
      state.sound.playCastle();
    } else if (record.captured) {
      state.sound.playCapture();
    } else {
      state.sound.playMove();
    }
  }

  function executeLocalMove(from, to, promotion) {
    const movingColor = state.engine.turn;
    const record = state.engine.makeMove({ from, to, promotion });
    if (!record) return false;

    if (!state.clockStarted && state.timeControl !== 'none') {
      state.clockStarted = true;
      startClockLoop();
    } else {
      applyClockIncrement(movingColor);
    }

    state.selected = null;
    state.legalTargets = [];
    state.viewPly = -1;

    const status = state.engine.getGameStatus();
    playSoundForRecord(record, status);

    if (state.mode === 'local' && state.autoFlipLocal && !status.isGameOver) {
      state.flipped = state.engine.turn === 'b';
    }

    renderAll();

    if (status.isGameOver) {
      stopClockLoop();
      showGameOverModal();
    } else if (state.mode === 'ai' && state.engine.turn !== state.playerColor) {
      scheduleAiMove();
    }
    return true;
  }

  function attemptMove(from, to) {
    if (!canHumanInteractNow()) return false;

    const legal = state.engine.getLegalMovesForSquare(from.row, from.col);
    const matching = legal.filter((m) => m.to.row === to.row && m.to.col === to.col);
    if (matching.length === 0) return false;

    // Check if promotion is needed
    if (matching.some((m) => m.promotion)) {
      openPromotionModal(from, to, state.engine.turn);
      return true;
    }

    if (state.mode === 'online') {
      const fromSq = ChessEngine.coordsToAlgebraic(from.row, from.col);
      const toSq = ChessEngine.coordsToAlgebraic(to.row, to.col);
      state.selected = null;
      state.legalTargets = [];
      renderBoard();
      state.online.sendMove(fromSq, toSq);
      return true;
    }

    return executeLocalMove(from, to);
  }

  function openPromotionModal(from, to, color) {
    state.pendingPromotion = { from, to };
    dom.promoChoices.innerHTML = '';
    for (const type of ['q', 'r', 'b', 'n']) {
      const btn = document.createElement('button');
      btn.className = 'promo-btn';
      btn.innerHTML = `${ChessPieces.getPieceSVG(color, type)}<span>${ChessPieces.PIECE_NAMES_ZH[type]}</span>`;
      btn.addEventListener('click', () => {
        const pending = state.pendingPromotion;
        state.pendingPromotion = null;
        dom.promoOverlay.classList.add('hidden');
        if (!pending) return;

        if (state.mode === 'online') {
          const fromSq = ChessEngine.coordsToAlgebraic(pending.from.row, pending.from.col);
          const toSq = ChessEngine.coordsToAlgebraic(pending.to.row, pending.to.col);
          state.selected = null;
          state.legalTargets = [];
          state.online.sendMove(fromSq, toSq, type);
        } else {
          executeLocalMove(pending.from, pending.to, type);
        }
      });
      dom.promoChoices.appendChild(btn);
    }
    dom.promoOverlay.classList.remove('hidden');
  }

  function showGameOverModal() {
    const status = state.engine.getGameStatus();
    if (!status.isGameOver) return;

    if (status.winner === 'w') {
      dom.gameoverCrest.textContent = '♔';
      dom.gameoverTitle.textContent = '白方獲勝';
    } else if (status.winner === 'b') {
      dom.gameoverCrest.textContent = '♚';
      dom.gameoverTitle.textContent = '黑方獲勝';
    } else {
      dom.gameoverCrest.textContent = '½';
      dom.gameoverTitle.textContent = '雙方和棋';
    }
    dom.gameoverReason.textContent = status.reason || '對局結束';
    dom.btnRematch.textContent = state.mode === 'online' ? '請求再戰一局' : '再來一局';
    dom.gameoverOverlay.classList.remove('hidden');
  }

  /* ==========================================================================
     Online Multiplayer Sync
     ========================================================================== */
  function initOnlineClient() {
    state.online = new OnlineClient({
      onConnectionChange: (connected) => {
        if (!connected && state.mode === 'online' && state.onlineStatus !== 'idle') {
          showToast('與線上伺服器的連線已中斷');
        }
      },
      onMessage: handleOnlineMessage
    });

    if (!state.online.isServerAvailable()) {
      dom.onlineOfflineNotice.classList.remove('hidden');
    } else {
      if (!isPrivateOrLocalHost(window.location.hostname)) {
        state.publicUrl = window.location.origin.replace(/\/+$/, '');
      }
      fetch('/api/network-info')
        .then((res) => (res.ok ? res.json() : null))
        .then((data) => {
          if (data) {
            state.isCloud = Boolean(data.isCloud);
            if (Array.isArray(data.lanUrls)) state.lanUrls = data.lanUrls;
            if (data.publicUrl) state.publicUrl = data.publicUrl;
            if (!state.publicUrl && state.lanUrls.length > 0) {
              state.inviteNetMode = 'lan';
            }
            updateLanInviteDisplay();
          }
        })
        .catch(() => {});
    }
  }

  function isLocalhostOrigin() {
    const h = window.location.hostname;
    return h === 'localhost' || h === '127.0.0.1' || h === '[::1]';
  }

  function isPrivateOrLocalHost(hostname) {
    const h = String(hostname || '').toLowerCase();
    if (!h || h === 'localhost' || h === '127.0.0.1' || h === '[::1]') return true;
    if (h.startsWith('192.168.') || h.startsWith('10.')) return true;
    if (/^172\.(1[6-9]|2\d|3[0-1])\./.test(h)) return true;
    return false;
  }

  function normalizeLanUrl(raw) {
    let val = String(raw || '').trim().replace(/\/+$/, '');
    if (!val) return '';
    if (!/^https?:\/\//i.test(val)) {
      val = 'http://' + val;
    }
    return val;
  }

  function buildDualUrls() {
    const code = state.online && state.online.roomCode;
    const suffix = code ? `/?room=${code}` : '';
    const extBase = state.publicUrl || (!isPrivateOrLocalHost(window.location.hostname) ? window.location.origin.replace(/\/+$/, '') : '');
    const detectedLanBase =
      state.lanUrls.length > 0
        ? state.lanUrls[0]
        : (window.location.protocol === 'http:' && !isLocalhostOrigin() && isPrivateOrLocalHost(window.location.hostname)
            ? window.location.origin.replace(/\/+$/, '')
            : '');
    const usingCustomLan = !detectedLanBase;
    const lanBase = detectedLanBase || normalizeLanUrl(state.customLanUrl);
    // When on cloud pointing to a separate local LAN host, open the local homepage cleanly
    const lanSuffix = usingCustomLan ? '' : suffix;

    return {
      code,
      usingCustomLan,
      extUrl: extBase ? `${extBase}${suffix}` : '',
      lanUrl: lanBase ? `${lanBase}${lanSuffix}` : ''
    };
  }

  function getActiveInviteInfo() {
    const { code, usingCustomLan, extUrl, lanUrl } = buildDualUrls();
    const isExt = state.inviteNetMode === 'external';
    const url = isExt ? extUrl : lanUrl;
    const desc = isExt
      ? (extUrl
          ? '已套用外網永久網址，手機使用 4G/5G 或任何網路掃碼皆可直接連線。'
          : '尚未啟用外網穿透通道（可執行 start-public.bat），或切換至「內網區網連結」。')
      : (usingCustomLan
          ? '已套用自訂本機內網網址（需於電腦啟動 start-lan.bat；同 Wi-Fi 掃碼開啟本機內網版，也可於上方修改 IP）。'
          : (lanUrl
              ? '已套用內網區網網址，請確認手機連上相同 Wi-Fi 後掃碼即可直接入座。'
              : '尚未偵測到內網區網 IP，請透過伺服器啟動後重試。'));
    return { code, isExt, usingCustomLan, url, desc };
  }

  function updateLanInviteDisplay() {
    const { isExt, usingCustomLan, url, desc } = getActiveInviteInfo();

    // Always show both External and LAN pills
    dom.netPills.forEach((pill) => {
      pill.classList.remove('hidden');
      const active = pill.dataset.net === state.inviteNetMode;
      pill.classList.toggle('active', active);
      pill.setAttribute('aria-selected', String(active));
    });

    // Show inline custom LAN URL editor when on Cloud + LAN tab
    const showCustomEditor = !isExt && usingCustomLan;
    dom.customLanRow.classList.toggle('hidden', !showCustomEditor);
    if (showCustomEditor && document.activeElement !== dom.inputCustomLan) {
      dom.inputCustomLan.value = state.customLanUrl;
    }

    // URL preview
    dom.inviteUrlPreview.textContent = url || (isExt ? '尚未啟用外網通道' : '尚未偵測到內網網址');
    dom.inviteUrlPreview.title = url || '';

    // Collapse state
    dom.roomQrWrap.classList.toggle('hidden', state.qrCollapsed);
    dom.btnToggleQr.textContent = state.qrCollapsed ? '⊞ 顯示條碼' : '⊞ 收合條碼';
    dom.btnToggleQr.setAttribute('aria-expanded', String(!state.qrCollapsed));

    // Inline QR Card & Zoom Modal content
    dom.inviteQrDesc.textContent = desc;
    dom.qrModalDesc.textContent = desc;
    dom.qrModalUrl.textContent = url || (isExt ? '尚未偵測到外網網址' : '尚未偵測到內網網址');
    dom.btnCopyInvite.disabled = !url;
    dom.btnModalCopyUrl.disabled = !url;

    if (url && window.QRCodeGen) {
      const svg = window.QRCodeGen.toSVG(url);
      dom.roomQrBox.innerHTML = svg;
      dom.qrModalSvg.innerHTML = svg;
      dom.btnZoomQr.classList.remove('hidden');
    } else {
      dom.roomQrBox.innerHTML = '<span>尚無條碼</span>';
      dom.qrModalSvg.innerHTML = `<span>${isExt ? '尚未啟用外網通道' : '尚未偵測到內網 IP'}</span>`;
      dom.btnZoomQr.classList.add('hidden');
    }
  }

  function applyServerState(payload) {
    // Rebuild engine from move list so full history, SAN, & replay work identically!
    const prevLen = state.engine.history.length;
    state.engine.reset();
    if (Array.isArray(payload.moves)) {
      for (const m of payload.moves) {
        state.engine.makeMove({ from: m.from, to: m.to, promotion: m.promotion });
      }
    }
    if (payload.manualResult) {
      state.engine.setManualResult(
        payload.manualResult.status,
        payload.manualResult.winner,
        payload.manualResult.reason
      );
    }

    state.timeControl = payload.timeControl || '5+0';
    syncTimeChipsUI();

    if (payload.clocks) {
      state.clocks = { w: payload.clocks.w, b: payload.clocks.b };
    }

    state.onlineStatus = payload.roomStatus || 'waiting';
    state.onlinePlayers = payload.players || { w: false, b: false };
    state.clockStarted = Boolean(payload.clockStarted);
    if (Array.isArray(payload.chat)) {
      state.chatMessages = payload.chat;
      renderChatMessages();
    }

    if (state.onlineStatus === 'playing' && state.clockStarted && state.timeControl !== 'none') {
      startClockLoop();
    } else {
      stopClockLoop();
    }

    state.selected = null;
    state.legalTargets = [];
    state.viewPly = -1;

    const status = state.engine.getGameStatus();
    if (state.engine.history.length > prevLen) {
      const lastRec = state.engine.history[state.engine.history.length - 1];
      playSoundForRecord(lastRec, status);
    } else if (status.isGameOver && payload.manualResult) {
      state.sound.playGameOver();
    }

    updateOnlinePanelUI();
    renderAll();

    if (status.isGameOver) {
      showGameOverModal();
    } else {
      dom.gameoverOverlay.classList.add('hidden');
    }
  }

  function handleOnlineMessage(msg) {
    switch (msg.type) {
      case 'room_joined': {
        state.playerColor = msg.role; // 'w' | 'b' | 'spectator'
        if (msg.clientId) state.clientId = msg.clientId;
        state.flipped = msg.role === 'b';
        dom.displayRoomCode.textContent = msg.roomCode;
        dom.onlineLobbyControls.classList.add('hidden');
        dom.onlineRoomActive.classList.remove('hidden');
        dom.onlineOfflineNotice.classList.add('hidden');
        dom.onlineRequestBanner.classList.add('hidden');
        state.pendingOffer = null;

        // Update URL with room parameter for easy sharing
        try {
          const url = new URL(window.location.href);
          url.searchParams.set('room', msg.roomCode);
          window.history.replaceState({}, '', url.toString());
        } catch {}

        applyServerState(msg.state);
        updateLanInviteDisplay();
        const roleLabel = msg.role === 'w' ? '白方' : msg.role === 'b' ? '黑方' : '觀戰者';
        showToast(`已進入房間 ${msg.roomCode}（您是${roleLabel}）`);
        break;
      }

      case 'state_update': {
        dom.onlineRequestBanner.classList.add('hidden');
        state.pendingOffer = null;
        applyServerState(msg.state);
        break;
      }

      case 'offer_draw': {
        state.pendingOffer = { kind: 'draw' };
        dom.onlineRequestText.textContent = '對手提議和棋，是否接受？';
        dom.onlineRequestBanner.classList.remove('hidden');
        break;
      }

      case 'request_undo': {
        state.pendingOffer = { kind: 'undo' };
        dom.onlineRequestText.textContent = '對手請求悔棋一步，是否同意？';
        dom.onlineRequestBanner.classList.remove('hidden');
        break;
      }

      case 'chat_message': {
        if (msg.message) {
          state.chatMessages.push(msg.message);
          if (state.chatMessages.length > 80) state.chatMessages.shift();
          renderChatMessages();
          if (msg.message.senderId !== state.clientId) {
            state.sound.playTick();
          }
        }
        break;
      }

      case 'info': {
        showToast(msg.message);
        break;
      }

      case 'error': {
        showToast(msg.message || '操作失敗');
        break;
      }
    }
  }

  function updateOnlinePanelUI() {
    dom.onlineStatusDot.classList.remove('waiting', 'playing');
    if (state.onlineStatus === 'waiting') {
      dom.onlineRoomStatus.textContent = '等待對手掃碼或輸入邀請碼加入…';
      dom.onlineStatusDot.classList.add('waiting');
    } else if (state.onlineStatus === 'playing') {
      const myRole = state.playerColor === 'w' ? '您執白方' : state.playerColor === 'b' ? '您執黑方' : '觀戰模式';
      dom.onlineRoomStatus.textContent = `對局進行中 · ${myRole}`;
      dom.onlineStatusDot.classList.add('playing');
    } else if (state.onlineStatus === 'ended') {
      dom.onlineRoomStatus.textContent = '對局已結束，可點擊「再戰一局」重新開盤。';
    }
  }

  function leaveOnlineRoom() {
    state.online.leaveRoom();
    state.onlineStatus = 'idle';
    state.pendingOffer = null;
    state.chatMessages = [];
    renderChatMessages();
    dom.onlineRoomActive.classList.add('hidden');
    dom.onlineLobbyControls.classList.remove('hidden');
    dom.onlineRequestBanner.classList.add('hidden');
    dom.gameoverOverlay.classList.add('hidden');
    stopClockLoop();
    try {
      const url = new URL(window.location.href);
      url.searchParams.delete('room');
      window.history.replaceState({}, '', url.toString());
    } catch {}
    state.engine.reset();
    resetClocks();
    updateLanInviteDisplay();
    renderAll();
  }

  function formatChatTime(ts) {
    const d = new Date(ts || Date.now());
    const hh = String(d.getHours()).padStart(2, '0');
    const mm = String(d.getMinutes()).padStart(2, '0');
    return `${hh}:${mm}`;
  }

  function renderChatMessages() {
    if (!dom.chatMessages) return;
    const list = state.chatMessages;
    dom.chatCountBadge.textContent = `${list.length} 則`;

    if (list.length === 0) {
      dom.chatMessages.innerHTML =
        '<div class="chat-empty">尚未有留言，可輸入文字與對手交流。</div>';
      return;
    }

    dom.chatMessages.innerHTML = '';
    for (const msg of list) {
      const isMine = state.clientId && msg.senderId === state.clientId;
      const roleText =
        msg.role === 'w' ? '白方' : msg.role === 'b' ? '黑方' : '觀戰者';
      const senderLabel = isMine ? `您（${roleText}）` : `對手（${roleText}）`;

      const wrapper = document.createElement('div');
      wrapper.className = `chat-msg ${isMine ? 'mine' : 'theirs'}`;

      const meta = document.createElement('div');
      meta.className = 'chat-meta';
      meta.textContent = `${senderLabel} · ${formatChatTime(msg.timestamp)}`;

      const bubble = document.createElement('div');
      bubble.className = 'chat-bubble';
      bubble.textContent = msg.text;

      wrapper.appendChild(meta);
      wrapper.appendChild(bubble);
      dom.chatMessages.appendChild(wrapper);
    }

    dom.chatMessages.scrollTop = dom.chatMessages.scrollHeight;
  }

  /* ==========================================================================
     Rendering
     ========================================================================== */
  function renderAll() {
    renderBoard();
    renderPlayerPlates();
    renderClocks();
    renderStatus();
    renderMoveLedger();
    renderControlButtons();
  }

  function renderBoard() {
    const displayEngine = getActiveEngineForDisplay();
    const live = !isViewingHistory();
    const lastMove =
      state.viewPly === 0
        ? null
        : state.viewPly === -1
        ? state.engine.history[state.engine.history.length - 1]
        : state.engine.history[state.viewPly - 1];

    const kingInCheckColor = displayEngine.isInCheck(displayEngine.turn)
      ? displayEngine.turn
      : null;
    const checkedKingPos = kingInCheckColor ? displayEngine.findKing(kingInCheckColor) : null;

    // Map legal target squares for O(1) lookup
    const legalMap = new Map();
    if (live && state.showHints) {
      for (const m of state.legalTargets) {
        legalMap.set(`${m.to.row},${m.to.col}`, Boolean(m.captured));
      }
    }

    dom.board.innerHTML = '';

    for (let vr = 0; vr < 8; vr++) {
      for (let vc = 0; vc < 8; vc++) {
        const row = state.flipped ? 7 - vr : vr;
        const col = state.flipped ? 7 - vc : vc;

        const sq = document.createElement('div');
        const isLight = (row + col) % 2 === 0;
        sq.className = `square ${isLight ? 'light' : 'dark'}`;
        sq.dataset.row = row;
        sq.dataset.col = col;
        sq.setAttribute('role', 'gridcell');

        // Last move highlight
        if (lastMove) {
          if (lastMove.from.row === row && lastMove.from.col === col) {
            sq.classList.add('last-from');
          } else if (lastMove.to.row === row && lastMove.to.col === col) {
            sq.classList.add('last-to');
          }
        }

        // Selected highlight
        if (live && state.selected && state.selected.row === row && state.selected.col === col) {
          sq.classList.add('selected');
        }

        // King in check glow
        if (checkedKingPos && checkedKingPos.row === row && checkedKingPos.col === col) {
          sq.classList.add('in-check');
        }

        // Coordinates along left rank and bottom file
        if (vc === 0) {
          const rankSpan = document.createElement('span');
          rankSpan.className = 'coord-rank';
          rankSpan.textContent = ChessEngine.RANKS[row];
          sq.appendChild(rankSpan);
        }
        if (vr === 7) {
          const fileSpan = document.createElement('span');
          fileSpan.className = 'coord-file';
          fileSpan.textContent = ChessEngine.FILES[col];
          sq.appendChild(fileSpan);
        }

        // Legal move hint
        const key = `${row},${col}`;
        if (legalMap.has(key)) {
          const hint = document.createElement('span');
          hint.className = legalMap.get(key) ? 'hint-capture' : 'hint-dot';
          sq.appendChild(hint);
        }

        // Piece
        const piece = displayEngine.getPiece(row, col);
        if (piece) {
          if (live && canHumanInteractNow() && piece.color === displayEngine.turn) {
            sq.classList.add('has-piece');
          }
          const pieceEl = document.createElement('div');
          pieceEl.className = 'piece';
          pieceEl.innerHTML = ChessPieces.getPieceSVG(piece.color, piece.type);
          sq.appendChild(pieceEl);
        }

        dom.board.appendChild(sq);
      }
    }
  }

  function renderPlayerPlates() {
    const topSide = state.flipped ? 'w' : 'b';
    const bottomSide = state.flipped ? 'b' : 'w';

    const getName = (side) => {
      if (state.mode === 'ai') {
        if (side === state.playerColor) return side === 'w' ? '您（執白）' : '您（執黑）';
        return AI_LABELS[state.aiDifficulty] || '書房棋手 (AI)';
      }
      if (state.mode === 'local') {
        return side === 'w' ? '白方棋手' : '黑方棋手';
      }
      // Online
      if (state.playerColor === side) return side === 'w' ? '您（白方）' : '您（黑方）';
      if (state.onlineStatus === 'waiting' && !state.onlinePlayers[side]) return '等待對手加入…';
      return side === 'w' ? '對手（白方）' : '對手（黑方）';
    };

    const status = state.engine.getGameStatus();
    const activeTurn = status.isGameOver ? null : state.engine.turn;

    // Top plate
    dom.plateTop.dataset.side = topSide;
    dom.emblemTop.textContent = topSide === 'w' ? '♔' : '♚';
    dom.nameTop.textContent = getName(topSide);
    dom.plateTop.classList.toggle('active-turn', activeTurn === topSide);
    dom.turnDotTop.classList.toggle('active', activeTurn === topSide);

    // Bottom plate
    dom.plateBottom.dataset.side = bottomSide;
    dom.emblemBottom.textContent = bottomSide === 'w' ? '♔' : '♚';
    dom.nameBottom.textContent = getName(bottomSide);
    dom.plateBottom.classList.toggle('active-turn', activeTurn === bottomSide);
    dom.turnDotBottom.classList.toggle('active', activeTurn === bottomSide);

    // Captured pieces & material advantage
    const displayEngine = getActiveEngineForDisplay();
    const cap = displayEngine.getCapturedPieces();
    renderCapturedStrip(
      dom.capturedTop,
      topSide === 'w' ? cap.byWhite : cap.byBlack,
      topSide === 'w' ? 'b' : 'w',
      topSide === 'w' ? cap.whiteAdvantage : cap.blackAdvantage
    );
    renderCapturedStrip(
      dom.capturedBottom,
      bottomSide === 'w' ? cap.byWhite : cap.byBlack,
      bottomSide === 'w' ? 'b' : 'w',
      bottomSide === 'w' ? cap.whiteAdvantage : cap.blackAdvantage
    );
  }

  function renderCapturedStrip(container, pieces, capturedColor, advantage) {
    container.innerHTML = '';
    for (const type of pieces) {
      const span = document.createElement('span');
      span.className = 'captured-mini';
      span.innerHTML = ChessPieces.getPieceSVG(capturedColor, type);
      container.appendChild(span);
    }
    if (advantage > 0) {
      const pill = document.createElement('span');
      pill.className = 'advantage-pill';
      pill.textContent = `+${advantage}`;
      container.appendChild(pill);
    }
  }

  function renderClocks() {
    const topSide = state.flipped ? 'w' : 'b';
    const bottomSide = state.flipped ? 'b' : 'w';
    const status = state.engine.getGameStatus();
    const activeTurn = status.isGameOver ? null : state.engine.turn;

    dom.clockTop.textContent = formatClock(state.clocks[topSide]);
    dom.clockBottom.textContent = formatClock(state.clocks[bottomSide]);

    dom.clockTop.classList.toggle('active', activeTurn === topSide);
    dom.clockBottom.classList.toggle('active', activeTurn === bottomSide);

    const lowTop = state.timeControl !== 'none' && state.clocks[topSide] > 0 && state.clocks[topSide] <= 15000;
    const lowBottom = state.timeControl !== 'none' && state.clocks[bottomSide] > 0 && state.clocks[bottomSide] <= 15000;
    dom.clockTop.classList.toggle('low-time', lowTop);
    dom.clockBottom.classList.toggle('low-time', lowBottom);
  }

  function renderStatus() {
    const status = state.engine.getGameStatus();
    dom.statusBanner.classList.remove('in-check');

    if (state.mode === 'online' && state.onlineStatus === 'idle') {
      dom.statusText.textContent = '請建立新房間或輸入房號加入對局';
      return;
    }
    if (state.mode === 'online' && state.onlineStatus === 'waiting') {
      dom.statusText.textContent = '房間已就緒 · 等待對手加入';
      return;
    }

    if (status.isGameOver) {
      const resultText =
        status.winner === 'w' ? '白方獲勝' : status.winner === 'b' ? '黑方獲勝' : '雙方和棋';
      dom.statusText.textContent = `${resultText}（${status.reason}）`;
      return;
    }

    if (state.aiThinking) {
      dom.statusText.textContent = '電腦正在長考中…';
      return;
    }

    const turnName = state.engine.turn === 'w' ? '白方' : '黑方';
    if (status.status === 'check') {
      dom.statusBanner.classList.add('in-check');
      dom.statusText.textContent = `⚠ 將軍！輪到${turnName}應將`;
    } else {
      dom.statusText.textContent =
        state.engine.history.length === 0
          ? '白方先行 · 請落子'
          : `輪到${turnName}行棋`;
    }
  }

  function renderMoveLedger() {
    const history = state.engine.history;
    const fullMoves = Math.ceil(history.length / 2);
    dom.moveCountBadge.textContent = `第 ${fullMoves} 回合`;
    dom.replayNotice.classList.toggle('hidden', !isViewingHistory());

    if (history.length === 0) {
      dom.moveList.innerHTML =
        '<div class="empty-ledger">尚未落子，點擊或拖曳白方棋子開始對局。</div>';
      return;
    }

    const activePly = state.viewPly === -1 ? history.length : state.viewPly;
    dom.moveList.innerHTML = '';

    for (let i = 0; i < history.length; i += 2) {
      const row = document.createElement('div');
      row.className = 'move-row';

      const num = document.createElement('span');
      num.className = 'move-num';
      num.textContent = `${Math.floor(i / 2) + 1}.`;
      row.appendChild(num);

      const wBtn = document.createElement('button');
      wBtn.className = 'move-cell' + (activePly === i + 1 ? ' active' : '');
      wBtn.textContent = history[i].san;
      wBtn.addEventListener('click', () => goToPly(i + 1));
      row.appendChild(wBtn);

      if (history[i + 1]) {
        const bBtn = document.createElement('button');
        bBtn.className = 'move-cell' + (activePly === i + 2 ? ' active' : '');
        bBtn.textContent = history[i + 1].san;
        bBtn.addEventListener('click', () => goToPly(i + 2));
        row.appendChild(bBtn);
      } else {
        row.appendChild(document.createElement('span'));
      }

      dom.moveList.appendChild(row);
    }

    if (state.viewPly === -1) {
      dom.moveList.scrollTop = dom.moveList.scrollHeight;
    }
  }

  function renderControlButtons() {
    const isOver = state.engine.getGameStatus().isGameOver;
    const hasMoves = state.engine.history.length > 0;
    const onlinePlaying =
      state.mode === 'online' &&
      state.onlineStatus === 'playing' &&
      (state.playerColor === 'w' || state.playerColor === 'b');

    if (state.mode === 'online') {
      dom.btnUndo.disabled = !onlinePlaying || !hasMoves || isOver;
      dom.btnDraw.disabled = !onlinePlaying || isOver;
      dom.btnResign.disabled = !onlinePlaying || isOver;
    } else {
      dom.btnUndo.disabled = !hasMoves || state.aiThinking;
      dom.btnDraw.disabled = isOver || state.aiThinking;
      dom.btnResign.disabled = isOver || state.aiThinking;
    }
  }

  function goToPly(ply) {
    const total = state.engine.history.length;
    if (ply >= total) {
      state.viewPly = -1;
    } else {
      state.viewPly = Math.max(0, ply);
    }
    state.selected = null;
    state.legalTargets = [];
    renderAll();
  }

  function syncTimeChipsUI() {
    dom.timeChips.forEach((btn) => {
      btn.classList.toggle('active', btn.dataset.time === state.timeControl);
    });
  }

  /* ==========================================================================
     Pointer Drag-and-Drop & Click-to-Move Interaction
     ========================================================================== */
  function getSquareFromPoint(clientX, clientY) {
    const rect = dom.board.getBoundingClientRect();
    if (
      clientX < rect.left ||
      clientX > rect.right ||
      clientY < rect.top ||
      clientY > rect.bottom
    ) {
      return null;
    }
    const vc = Math.floor(((clientX - rect.left) / rect.width) * 8);
    const vr = Math.floor(((clientY - rect.top) / rect.height) * 8);
    if (vc < 0 || vc > 7 || vr < 0 || vr > 7) return null;
    const row = state.flipped ? 7 - vr : vr;
    const col = state.flipped ? 7 - vc : vc;
    return { row, col };
  }

  function selectSquare(row, col) {
    const piece = state.engine.getPiece(row, col);
    if (piece && piece.color === state.engine.turn) {
      state.selected = { row, col };
      state.legalTargets = state.engine.getLegalMovesForSquare(row, col);
      renderBoard();
      return true;
    }
    state.selected = null;
    state.legalTargets = [];
    renderBoard();
    return false;
  }

  dom.board.addEventListener('pointerdown', (e) => {
    if (e.button !== 0) return;
    if (!canHumanInteractNow()) return;

    const sq = getSquareFromPoint(e.clientX, e.clientY);
    if (!sq) return;

    const clickedPiece = state.engine.getPiece(sq.row, sq.col);
    const isOwnPiece = clickedPiece && clickedPiece.color === state.engine.turn;

    // If a piece is already selected and clicking a legal target -> move immediately
    if (state.selected) {
      const isTarget = state.legalTargets.some(
        (m) => m.to.row === sq.row && m.to.col === sq.col
      );
      if (isTarget) {
        attemptMove(state.selected, sq);
        return;
      }
    }

    if (!isOwnPiece) {
      state.selected = null;
      state.legalTargets = [];
      renderBoard();
      return;
    }

    // Select piece and prepare potential drag
    const wasAlreadySelected =
      state.selected && state.selected.row === sq.row && state.selected.col === sq.col;

    selectSquare(sq.row, sq.col);

    const sqSize = dom.board.getBoundingClientRect().width / 8;
    state.drag = {
      from: sq,
      piece: clickedPiece,
      startX: e.clientX,
      startY: e.clientY,
      active: false,
      wasAlreadySelected,
      sqSize,
      hoveredEl: null
    };

    dom.board.setPointerCapture(e.pointerId);
  });

  dom.board.addEventListener('pointermove', (e) => {
    if (!state.drag) return;
    const dx = e.clientX - state.drag.startX;
    const dy = e.clientY - state.drag.startY;

    if (!state.drag.active && Math.hypot(dx, dy) > 5) {
      state.drag.active = true;
      dom.dragGhost.innerHTML = ChessPieces.getPieceSVG(
        state.drag.piece.color,
        state.drag.piece.type
      );
      dom.dragGhost.style.width = `${state.drag.sqSize * 0.92}px`;
      dom.dragGhost.style.height = `${state.drag.sqSize * 0.92}px`;
      dom.dragGhost.classList.remove('hidden');

      const originSq = dom.board.querySelector(
        `.square[data-row="${state.drag.from.row}"][data-col="${state.drag.from.col}"] .piece`
      );
      if (originSq) originSq.classList.add('dragging-origin');
    }

    if (state.drag.active) {
      dom.dragGhost.style.left = `${e.clientX}px`;
      dom.dragGhost.style.top = `${e.clientY}px`;

      // Highlight hovered square
      if (state.drag.hoveredEl) {
        state.drag.hoveredEl.classList.remove('drag-over');
        state.drag.hoveredEl = null;
      }
      const target = getSquareFromPoint(e.clientX, e.clientY);
      if (target) {
        const el = dom.board.querySelector(
          `.square[data-row="${target.row}"][data-col="${target.col}"]`
        );
        if (el) {
          el.classList.add('drag-over');
          state.drag.hoveredEl = el;
        }
      }
    }
  });

  function finishDrag(e) {
    if (!state.drag) return;
    const drag = state.drag;
    state.drag = null;

    if (drag.hoveredEl) {
      drag.hoveredEl.classList.remove('drag-over');
    }
    dom.dragGhost.classList.add('hidden');
    dom.dragGhost.innerHTML = '';

    const originPiece = dom.board.querySelector('.piece.dragging-origin');
    if (originPiece) originPiece.classList.remove('dragging-origin');

    if (drag.active) {
      const dropSq = getSquareFromPoint(e.clientX, e.clientY);
      if (dropSq && (dropSq.row !== drag.from.row || dropSq.col !== drag.from.col)) {
        const moved = attemptMove(drag.from, dropSq);
        if (!moved) {
          renderBoard();
        }
      }
    } else if (drag.wasAlreadySelected) {
      // Clicking the already-selected piece toggles selection off
      state.selected = null;
      state.legalTargets = [];
      renderBoard();
    }
  }

  dom.board.addEventListener('pointerup', finishDrag);
  dom.board.addEventListener('pointercancel', finishDrag);

  /* ==========================================================================
     UI Event Listeners
     ========================================================================== */
  // Mode tabs
  dom.modeTabs.forEach((tab) => {
    tab.addEventListener('click', () => {
      const nextMode = tab.dataset.mode;
      if (nextMode === state.mode) return;

      if (state.mode === 'online' && state.onlineStatus !== 'idle') {
        leaveOnlineRoom();
      }

      state.mode = nextMode;
      dom.modeTabs.forEach((t) => {
        const active = t.dataset.mode === nextMode;
        t.classList.toggle('active', active);
        t.setAttribute('aria-selected', String(active));
      });

      dom.panelAi.classList.toggle('hidden', nextMode !== 'ai');
      dom.panelLocal.classList.toggle('hidden', nextMode !== 'local');
      dom.panelOnline.classList.toggle('hidden', nextMode !== 'online');
      dom.sectionStartLocal.classList.toggle('hidden', nextMode === 'online');

      if (nextMode === 'online') {
        clearTimeout(state.aiTimerId);
        state.aiThinking = false;
        state.engine.reset();
        resetClocks();
        renderAll();
      } else {
        startNewLocalOrAiGame();
      }
    });
  });

  // AI difficulty
  dom.aiDiffBtns.forEach((btn) => {
    btn.addEventListener('click', () => {
      state.aiDifficulty = btn.dataset.value;
      dom.aiDiffBtns.forEach((b) => b.classList.toggle('active', b === btn));
      renderPlayerPlates();
    });
  });

  // AI color
  dom.aiColorBtns.forEach((btn) => {
    btn.addEventListener('click', () => {
      state.aiColorPref = btn.dataset.value;
      dom.aiColorBtns.forEach((b) => b.classList.toggle('active', b === btn));
    });
  });

  // Online color preference
  dom.onlineColorBtns.forEach((btn) => {
    btn.addEventListener('click', () => {
      state.onlineColorPref = btn.dataset.value;
      dom.onlineColorBtns.forEach((b) => b.classList.toggle('active', b === btn));
    });
  });

  // Time control chips
  dom.timeChips.forEach((chip) => {
    chip.addEventListener('click', () => {
      state.timeControl = chip.dataset.time;
      syncTimeChipsUI();
      if (state.mode !== 'online' && state.engine.history.length === 0) {
        resetClocks();
      }
    });
  });

  // Board wood theme switcher
  dom.woodDots.forEach((dot) => {
    dot.addEventListener('click', () => {
      const theme = dot.dataset.theme;
      document.body.dataset.boardTheme = theme;
      dom.woodDots.forEach((d) => d.classList.toggle('active', d === dot));
      try {
        localStorage.setItem('royal-wood-theme', theme);
      } catch {}
    });
  });

  // Preferences
  dom.optAutoFlip.addEventListener('change', (e) => {
    state.autoFlipLocal = e.target.checked;
  });
  dom.optShowHints.addEventListener('change', (e) => {
    state.showHints = e.target.checked;
    renderBoard();
  });
  dom.optShowCoords.addEventListener('change', (e) => {
    state.showCoords = e.target.checked;
    document.body.classList.toggle('hide-coords', !state.showCoords);
  });

  // Volume & Mute control
  let lastNonZeroVolume = 75;

  function syncVolumeUI() {
    const pct = state.sound.enabled ? Math.round(state.sound.volume * 100) : 0;
    dom.volumeSlider.value = String(pct);
    dom.volumeSlider.style.setProperty('--vol-pct', `${pct}%`);
    dom.volumeValue.textContent = `${pct}%`;
    dom.btnSound.setAttribute('aria-pressed', String(pct > 0));
    const icon = pct === 0 ? '🔇' : pct <= 50 ? '🔉' : '🔊';
    dom.btnSound.querySelector('.btn-icon').textContent = icon;
  }

  function saveVolumePrefs() {
    try {
      localStorage.setItem('royal-wood-volume', String(Math.round(state.sound.volume * 100)));
      localStorage.setItem('royal-wood-muted', state.sound.enabled ? '0' : '1');
    } catch {}
  }

  dom.btnSound.addEventListener('click', () => {
    const isCurrentlyAudible = state.sound.enabled && state.sound.volume > 0;
    if (isCurrentlyAudible) {
      lastNonZeroVolume = Math.max(10, Math.round(state.sound.volume * 100));
      state.sound.setEnabled(false);
    } else {
      const restore = lastNonZeroVolume > 0 ? lastNonZeroVolume : 75;
      state.sound.setVolume(restore / 100);
      state.sound.setEnabled(true);
      state.sound.playMove();
    }
    syncVolumeUI();
    saveVolumePrefs();
  });

  dom.volumeSlider.addEventListener('input', (e) => {
    const pct = parseInt(e.target.value, 10) || 0;
    if (pct > 0) {
      lastNonZeroVolume = pct;
      state.sound.setVolume(pct / 100);
      state.sound.setEnabled(true);
    } else {
      state.sound.setVolume(0);
      state.sound.setEnabled(false);
    }
    syncVolumeUI();
    saveVolumePrefs();
  });

  dom.volumeSlider.addEventListener('change', () => {
    if (state.sound.enabled && state.sound.volume > 0) {
      state.sound.playMove();
    }
  });

  // Rules modal
  dom.btnRules.addEventListener('click', () => dom.rulesModal.classList.remove('hidden'));
  dom.btnCloseRules.addEventListener('click', () => dom.rulesModal.classList.add('hidden'));
  dom.rulesModal.addEventListener('click', (e) => {
    if (e.target === dom.rulesModal) dom.rulesModal.classList.add('hidden');
  });

  // Invite Card & QR Zoom Modal actions
  function openQrHub() {
    updateLanInviteDisplay();
    dom.qrModal.classList.remove('hidden');
  }

  async function copyRoomCode() {
    const code = state.online && state.online.roomCode;
    if (!code) return;
    try {
      await navigator.clipboard.writeText(code);
      showToast(`邀請碼已複製：${code}`);
    } catch {
      showToast(`邀請碼：${code}`);
    }
  }

  async function copyActiveInviteUrl() {
    const { isExt, url, code } = getActiveInviteInfo();
    if (!url) {
      showToast(isExt ? '尚未偵測到外網網址' : '尚未偵測到內網網址');
      return;
    }
    try {
      await navigator.clipboard.writeText(url);
      showToast(isExt ? '外網邀請連結已複製，任何網路皆可直接連線！' : '內網區網連結已複製，請傳給同 Wi-Fi 的朋友！');
    } catch {
      showToast(`房號：${code}`);
    }
  }

  dom.netPills.forEach((pill) => {
    pill.addEventListener('click', () => {
      const next = pill.dataset.net;
      if (next === 'external' || next === 'lan') {
        state.inviteNetMode = next;
        updateLanInviteDisplay();
      }
    });
  });

  dom.btnToggleQr.addEventListener('click', () => {
    state.qrCollapsed = !state.qrCollapsed;
    updateLanInviteDisplay();
  });

  function applyCustomLanUrl() {
    const normalized = normalizeLanUrl(dom.inputCustomLan.value);
    if (!normalized) {
      showToast('請輸入有效的內網網址（例如 http://192.168.50.108:3000）');
      return;
    }
    state.customLanUrl = normalized;
    try {
      localStorage.setItem('royal-wood-custom-lan-url', normalized);
    } catch {}
    updateLanInviteDisplay();
    showToast(`已更新本機內網網址：${normalized}`);
  }

  dom.btnSaveCustomLan.addEventListener('click', applyCustomLanUrl);
  dom.inputCustomLan.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      applyCustomLanUrl();
    }
  });

  dom.btnZoomQr.addEventListener('click', openQrHub);
  dom.roomQrBox.addEventListener('click', openQrHub);
  dom.roomQrBox.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      openQrHub();
    }
  });
  dom.btnCloseQr.addEventListener('click', () => dom.qrModal.classList.add('hidden'));
  dom.qrModal.addEventListener('click', (e) => {
    if (e.target === dom.qrModal) dom.qrModal.classList.add('hidden');
  });

  dom.btnCopyCode.addEventListener('click', copyRoomCode);
  dom.btnModalCopyCode.addEventListener('click', copyRoomCode);
  dom.btnModalCopyUrl.addEventListener('click', copyActiveInviteUrl);

  // New game
  dom.btnNewGame.addEventListener('click', () => {
    startNewLocalOrAiGame();
    showToast('已開始全新對局');
  });

  // Cancel promotion
  dom.btnCancelPromo.addEventListener('click', () => {
    state.pendingPromotion = null;
    dom.promoOverlay.classList.add('hidden');
  });

  // Game Over actions
  dom.btnRematch.addEventListener('click', () => {
    if (state.mode === 'online') {
      state.online.requestRematch();
      showToast('已送出再戰請求');
    } else {
      startNewLocalOrAiGame();
    }
  });
  dom.btnInspectBoard.addEventListener('click', () => {
    dom.gameoverOverlay.classList.add('hidden');
  });

  // Board action buttons
  dom.btnFlip.addEventListener('click', () => {
    state.flipped = !state.flipped;
    renderAll();
  });

  dom.btnUndo.addEventListener('click', () => {
    if (state.mode === 'online') {
      state.online.requestUndo();
      showToast('已向對手送出悔棋請求');
      return;
    }
    if (state.aiThinking || state.engine.history.length === 0) return;

    dom.gameoverOverlay.classList.add('hidden');
    if (state.mode === 'ai') {
      // Undo back to human player's turn
      state.engine.undo();
      if (state.engine.turn !== state.playerColor && state.engine.history.length > 0) {
        state.engine.undo();
      }
    } else {
      state.engine.undo();
      if (state.autoFlipLocal) {
        state.flipped = state.engine.turn === 'b';
      }
    }
    state.selected = null;
    state.legalTargets = [];
    state.viewPly = -1;
    state.sound.playMove();
    renderAll();
  });

  dom.btnDraw.addEventListener('click', () => {
    if (state.engine.getGameStatus().isGameOver) return;
    if (state.mode === 'online') {
      state.online.offerDraw();
      showToast('已向對手提議和棋');
      return;
    }
    stopClockLoop();
    state.engine.setManualResult('draw', null, '雙方協議和棋');
    state.sound.playGameOver();
    renderAll();
    showGameOverModal();
  });

  dom.btnResign.addEventListener('click', () => {
    if (state.engine.getGameStatus().isGameOver) return;
    if (state.mode === 'online') {
      state.online.resign();
      return;
    }
    stopClockLoop();
    const loser = state.mode === 'ai' ? state.playerColor : state.engine.turn;
    const winner = loser === 'w' ? 'b' : 'w';
    state.engine.setManualResult('resign', winner, loser === 'w' ? '白方認輸' : '黑方認輸');
    state.sound.playGameOver();
    renderAll();
    showGameOverModal();
  });

  // Online lobby buttons
  dom.btnCreateRoom.addEventListener('click', async () => {
    try {
      await state.online.createRoom({
        preferredColor: state.onlineColorPref,
        timeControl: state.timeControl
      });
    } catch {
      dom.onlineOfflineNotice.classList.remove('hidden');
      showToast('無法連線至線上對戰伺服器，請先啟動 server.js');
    }
  });

  dom.btnJoinRoom.addEventListener('click', async () => {
    const code = dom.inputRoomCode.value.trim().toUpperCase();
    if (!code) {
      showToast('請輸入房間代碼');
      return;
    }
    try {
      await state.online.joinRoom(code);
    } catch {
      dom.onlineOfflineNotice.classList.remove('hidden');
      showToast('無法連線至線上對戰伺服器，請先啟動 server.js');
    }
  });

  dom.inputRoomCode.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') dom.btnJoinRoom.click();
  });

  dom.btnCopyInvite.addEventListener('click', copyActiveInviteUrl);

  dom.btnLeaveRoom.addEventListener('click', () => {
    leaveOnlineRoom();
    showToast('已離開對戰房間');
  });

  // Online Room Chat
  dom.chatForm.addEventListener('submit', (e) => {
    e.preventDefault();
    const text = dom.chatInput.value.trim();
    if (!text) return;
    if (state.online.sendChat(text)) {
      dom.chatInput.value = '';
    }
  });

  dom.chatQuickBtns.forEach((btn) => {
    btn.addEventListener('click', () => {
      const text = btn.dataset.text;
      if (text) state.online.sendChat(text);
    });
  });

  dom.btnAcceptRequest.addEventListener('click', () => {
    if (!state.pendingOffer) return;
    if (state.pendingOffer.kind === 'draw') state.online.respondDraw(true);
    if (state.pendingOffer.kind === 'undo') state.online.respondUndo(true);
    dom.onlineRequestBanner.classList.add('hidden');
    state.pendingOffer = null;
  });

  dom.btnDeclineRequest.addEventListener('click', () => {
    if (!state.pendingOffer) return;
    if (state.pendingOffer.kind === 'draw') state.online.respondDraw(false);
    if (state.pendingOffer.kind === 'undo') state.online.respondUndo(false);
    dom.onlineRequestBanner.classList.add('hidden');
    state.pendingOffer = null;
  });

  // Replay Navigation
  dom.btnNavStart.addEventListener('click', () => goToPly(0));
  dom.btnNavPrev.addEventListener('click', () => {
    const cur = state.viewPly === -1 ? state.engine.history.length : state.viewPly;
    goToPly(cur - 1);
  });
  dom.btnNavNext.addEventListener('click', () => {
    const cur = state.viewPly === -1 ? state.engine.history.length : state.viewPly;
    goToPly(cur + 1);
  });
  dom.btnNavEnd.addEventListener('click', () => goToPly(state.engine.history.length));
  dom.btnBackLive.addEventListener('click', () => goToPly(state.engine.history.length));

  // PGN Copy & Download
  dom.btnCopyPgn.addEventListener('click', async () => {
    const pgn = state.engine.toPGN({
      white: dom.plateBottom.dataset.side === 'w' ? dom.nameBottom.textContent : dom.nameTop.textContent,
      black: dom.plateBottom.dataset.side === 'b' ? dom.nameBottom.textContent : dom.nameTop.textContent
    });
    try {
      await navigator.clipboard.writeText(pgn);
      showToast('已複製 PGN 棋譜至剪貼簿');
    } catch {
      showToast('瀏覽器限制無法自動複製，請使用「匯出棋譜」');
    }
  });

  dom.btnDownloadPgn.addEventListener('click', () => {
    const pgn = state.engine.toPGN({
      white: dom.plateBottom.dataset.side === 'w' ? dom.nameBottom.textContent : dom.nameTop.textContent,
      black: dom.plateBottom.dataset.side === 'b' ? dom.nameBottom.textContent : dom.nameTop.textContent
    });
    const blob = new Blob([pgn], { type: 'application/x-chess-pgn;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `royal-wood-chess-${new Date().toISOString().slice(0, 10)}.pgn`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
    showToast('已匯出 PGN 棋譜檔案');
  });

  /* ==========================================================================
     Bootstrap
     ========================================================================== */
  function bootstrap() {
    try {
      const savedTheme = localStorage.getItem('royal-wood-theme');
      if (savedTheme && ['walnut', 'mahogany', 'oak'].includes(savedTheme)) {
        document.body.dataset.boardTheme = savedTheme;
        dom.woodDots.forEach((d) => d.classList.toggle('active', d.dataset.theme === savedTheme));
      }
      const savedVol = localStorage.getItem('royal-wood-volume');
      const savedMuted = localStorage.getItem('royal-wood-muted');
      if (savedVol !== null) {
        const pct = Math.max(0, Math.min(100, parseInt(savedVol, 10)));
        if (!Number.isNaN(pct)) {
          if (pct > 0) lastNonZeroVolume = pct;
          state.sound.setVolume(pct / 100);
        }
      }
      if (savedMuted === '1') {
        state.sound.setEnabled(false);
      }
      const savedCustomLan = localStorage.getItem('royal-wood-custom-lan-url');
      if (savedCustomLan) {
        state.customLanUrl = normalizeLanUrl(savedCustomLan) || state.customLanUrl;
      }
    } catch {}

    syncVolumeUI();

    initOnlineClient();

    // Auto-join if ?room=XXXXXX is in URL
    const params = new URLSearchParams(window.location.search);
    const roomParam = params.get('room');
    if (roomParam && state.online.isServerAvailable()) {
      const onlineTab = document.querySelector('.mode-tab[data-mode="online"]');
      if (onlineTab) onlineTab.click();
      dom.inputRoomCode.value = roomParam.toUpperCase();
      state.online.joinRoom(roomParam).catch(() => {
        showToast('無法加入指定房間，請確認伺服器已啟動');
      });
    } else {
      startNewLocalOrAiGame();
    }
  }

  bootstrap();
})();
