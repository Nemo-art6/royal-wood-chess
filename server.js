/**
 * Royal Wood Chess - Zero-Dependency HTTP & RFC 6455 WebSocket Server
 * Serves static files from ./public and manages authoritative online chess rooms.
 * Run with: node server.js
 */
'use strict';

const http = require('http');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const os = require('os');
const ChessEngine = require('./public/js/chess-engine.js');

const PORT = parseInt(process.env.PORT, 10) || 3000;
const PUBLIC_DIR = path.join(__dirname, 'public');
const IS_CLOUD = Boolean(process.env.RENDER || process.env.RAILWAY_ENVIRONMENT || process.env.FLY_APP_NAME);
let detectedPublicUrl = (process.env.PUBLIC_URL || process.env.RENDER_EXTERNAL_URL || '').trim().replace(/\/+$/, '');

function isPrivateOrLocalHost(hostHeader) {
  const host = String(hostHeader || '').split(':')[0].toLowerCase();
  if (!host || host === 'localhost' || host === '127.0.0.1' || host === '::1') return true;
  if (host.startsWith('192.168.') || host.startsWith('10.')) return true;
  if (/^172\.(1[6-9]|2\d|3[0-1])\./.test(host)) return true;
  return false;
}

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.ico': 'image/x-icon'
};

const TIME_PRESETS = {
  none:    { baseMs: 0, incMs: 0 },
  '3+0':   { baseMs: 3 * 60 * 1000, incMs: 0 },
  '3+2':   { baseMs: 3 * 60 * 1000, incMs: 2000 },
  '5+0':   { baseMs: 5 * 60 * 1000, incMs: 0 },
  '10+0':  { baseMs: 10 * 60 * 1000, incMs: 0 },
  '15+10': { baseMs: 15 * 60 * 1000, incMs: 10000 }
};

/* ============================================================================
   Minimal RFC 6455 WebSocket Wrapper (Zero Dependencies)
   ============================================================================ */
class WSClient {
  constructor(socket) {
    this.id = crypto.randomBytes(6).toString('hex');
    this.socket = socket;
    this.buffer = Buffer.alloc(0);
    this.closed = false;
    this.roomCode = null;
    this.role = null; // 'w' | 'b' | 'spectator'
    this.onMessage = null;
    this.onClose = null;

    socket.on('data', (chunk) => this._handleData(chunk));
    socket.on('close', () => this._handleClose());
    socket.on('error', () => this._handleClose());
  }

  _handleData(chunk) {
    this.buffer = Buffer.concat([this.buffer, chunk]);
    while (this.buffer.length >= 2) {
      const b0 = this.buffer[0];
      const b1 = this.buffer[1];
      const opcode = b0 & 0x0f;
      const masked = (b1 & 0x80) !== 0;
      let payloadLen = b1 & 0x7f;
      let offset = 2;

      if (payloadLen === 126) {
        if (this.buffer.length < 4) return;
        payloadLen = this.buffer.readUInt16BE(2);
        offset = 4;
      } else if (payloadLen === 127) {
        if (this.buffer.length < 10) return;
        payloadLen = Number(this.buffer.readBigUInt64BE(2));
        offset = 10;
      }

      if (payloadLen > 65536) {
        this.close();
        return;
      }

      const frameLen = offset + (masked ? 4 : 0) + payloadLen;
      if (this.buffer.length < frameLen) return;

      let payload;
      if (masked) {
        const mask = this.buffer.subarray(offset, offset + 4);
        const raw = this.buffer.subarray(offset + 4, frameLen);
        payload = Buffer.alloc(payloadLen);
        for (let i = 0; i < payloadLen; i++) {
          payload[i] = raw[i] ^ mask[i & 3];
        }
      } else {
        payload = this.buffer.subarray(offset, frameLen);
      }

      this.buffer = this.buffer.subarray(frameLen);

      if (opcode === 0x8) {
        this.close();
        return;
      } else if (opcode === 0x9) {
        this._sendFrame(0x0a, payload); // Pong
      } else if (opcode === 0x1) {
        try {
          const msg = JSON.parse(payload.toString('utf8'));
          if (this.onMessage) this.onMessage(msg);
        } catch {
          // Ignore malformed JSON
        }
      }
    }
  }

  _sendFrame(opcode, payloadBuf) {
    if (this.closed || this.socket.destroyed) return;
    const len = payloadBuf.length;
    let header;
    if (len < 126) {
      header = Buffer.from([0x80 | opcode, len]);
    } else if (len < 65536) {
      header = Buffer.alloc(4);
      header[0] = 0x80 | opcode;
      header[1] = 126;
      header.writeUInt16BE(len, 2);
    } else {
      header = Buffer.alloc(10);
      header[0] = 0x80 | opcode;
      header[1] = 127;
      header.writeBigUInt64BE(BigInt(len), 2);
    }
    try {
      this.socket.write(Buffer.concat([header, payloadBuf]));
    } catch {
      this._handleClose();
    }
  }

  sendJSON(obj) {
    const buf = Buffer.from(JSON.stringify(obj), 'utf8');
    this._sendFrame(0x1, buf);
  }

  close() {
    if (this.closed) return;
    this._sendFrame(0x8, Buffer.alloc(0));
    this.socket.end();
    this._handleClose();
  }

  _handleClose() {
    if (this.closed) return;
    this.closed = true;
    if (this.onClose) this.onClose();
  }
}

/* ============================================================================
   Authoritative Online Room Manager
   ============================================================================ */
const rooms = new Map();

function generateRoomCode() {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  for (let attempt = 0; attempt < 20; attempt++) {
    let code = '';
    for (let i = 0; i < 6; i++) {
      code += chars[crypto.randomInt(chars.length)];
    }
    if (!rooms.has(code)) return code;
  }
  return crypto.randomBytes(3).toString('hex').toUpperCase();
}

function createRoom(timeControl) {
  const tc = TIME_PRESETS[timeControl] ? timeControl : '5+0';
  const preset = TIME_PRESETS[tc];
  const code = generateRoomCode();
  const room = {
    code,
    engine: new ChessEngine(),
    moves: [],
    timeControl: tc,
    clocks: { w: preset.baseMs, b: preset.baseMs },
    clockStarted: false,
    lastClockUpdate: null,
    players: { w: null, b: null },
    spectators: new Set(),
    status: 'waiting', // 'waiting' | 'playing' | 'ended'
    pendingDrawFrom: null,
    pendingUndoFrom: null,
    rematchVotes: new Set(),
    chat: []
  };
  rooms.set(code, room);
  return room;
}

function syncRoomClock(room) {
  if (room.timeControl === 'none' || !room.clockStarted || room.status !== 'playing') {
    room.lastClockUpdate = Date.now();
    return false;
  }
  const now = Date.now();
  if (room.lastClockUpdate) {
    const elapsed = now - room.lastClockUpdate;
    const active = room.engine.turn;
    room.clocks[active] = Math.max(0, room.clocks[active] - elapsed);
    room.lastClockUpdate = now;

    if (room.clocks[active] <= 0) {
      const winner = active === 'w' ? 'b' : 'w';
      room.engine.setManualResult('timeout', winner, '超時判負');
      room.status = 'ended';
      return true;
    }
  } else {
    room.lastClockUpdate = now;
  }
  return false;
}

function serializeRoomState(room) {
  return {
    moves: room.moves,
    fen: room.engine.toFEN(),
    timeControl: room.timeControl,
    clocks: { w: Math.round(room.clocks.w), b: Math.round(room.clocks.b) },
    clockStarted: room.clockStarted,
    roomStatus: room.status,
    players: {
      w: Boolean(room.players.w),
      b: Boolean(room.players.b)
    },
    manualResult: room.engine.manualResult,
    chat: room.chat
  };
}

function getAllRoomClients(room) {
  const list = [];
  if (room.players.w) list.push(room.players.w);
  if (room.players.b) list.push(room.players.b);
  for (const s of room.spectators) list.push(s);
  return list;
}

function broadcastRoom(room, payload, excludeClient = null) {
  for (const client of getAllRoomClients(room)) {
    if (client !== excludeClient) {
      client.sendJSON(payload);
    }
  }
}

function broadcastRoomState(room) {
  broadcastRoom(room, {
    type: 'state_update',
    roomCode: room.code,
    state: serializeRoomState(room)
  });
}

function detachClientFromRoom(client) {
  if (!client.roomCode) return;
  const room = rooms.get(client.roomCode);
  client.roomCode = null;
  const oldRole = client.role;
  client.role = null;
  if (!room) return;

  if (oldRole === 'w' && room.players.w === client) {
    room.players.w = null;
  } else if (oldRole === 'b' && room.players.b === client) {
    room.players.b = null;
  } else {
    room.spectators.delete(client);
  }

  room.rematchVotes.delete(oldRole);

  const remaining = getAllRoomClients(room);
  if (remaining.length === 0) {
    rooms.delete(room.code);
    return;
  }

  if (oldRole === 'w' || oldRole === 'b') {
    if (room.status === 'playing') {
      room.status = 'waiting';
      room.clockStarted = false;
    }
    broadcastRoom(room, {
      type: 'info',
      message: `${oldRole === 'w' ? '白方' : '黑方'}已離開房間`
    });
    broadcastRoomState(room);
  }
}

function getOpponentClient(room, role) {
  if (role === 'w') return room.players.b;
  if (role === 'b') return room.players.w;
  return null;
}

function handleClientMessage(client, msg) {
  if (!msg || typeof msg.type !== 'string') return;

  if (msg.type === 'ping') {
    client.sendJSON({ type: 'pong' });
    return;
  }

  if (msg.type === 'create_room') {
    detachClientFromRoom(client);
    const room = createRoom(msg.timeControl);
    let color = msg.preferredColor;
    if (color !== 'w' && color !== 'b') {
      color = crypto.randomInt(2) === 0 ? 'w' : 'b';
    }
    room.players[color] = client;
    client.roomCode = room.code;
    client.role = color;

    client.sendJSON({
      type: 'room_joined',
      roomCode: room.code,
      role: color,
      clientId: client.id,
      state: serializeRoomState(room)
    });
    return;
  }

  if (msg.type === 'join_room') {
    const code = String(msg.roomCode || '').trim().toUpperCase();
    const room = rooms.get(code);
    if (!room) {
      client.sendJSON({ type: 'error', message: `找不到房間代碼「${code}」` });
      return;
    }
    detachClientFromRoom(client);

    let assignedRole = 'spectator';
    if (!room.players.w) {
      room.players.w = client;
      assignedRole = 'w';
    } else if (!room.players.b) {
      room.players.b = client;
      assignedRole = 'b';
    } else {
      room.spectators.add(client);
    }

    client.roomCode = room.code;
    client.role = assignedRole;

    if (room.players.w && room.players.b && !room.engine.getGameStatus().isGameOver) {
      room.status = 'playing';
      room.lastClockUpdate = Date.now();
    }

    client.sendJSON({
      type: 'room_joined',
      roomCode: room.code,
      role: assignedRole,
      clientId: client.id,
      state: serializeRoomState(room)
    });

    if (assignedRole === 'w' || assignedRole === 'b') {
      broadcastRoom(
        room,
        { type: 'info', message: `${assignedRole === 'w' ? '白方' : '黑方'}棋手已加入，對局開始！` },
        client
      );
      broadcastRoomState(room);
    }
    return;
  }

  if (msg.type === 'leave_room') {
    detachClientFromRoom(client);
    return;
  }

  // Room-scoped actions below
  const room = client.roomCode ? rooms.get(client.roomCode) : null;
  if (!room) {
    client.sendJSON({ type: 'error', message: '您目前不在任何對戰房間中' });
    return;
  }

  if (msg.type === 'move') {
    if (room.status !== 'playing') {
      client.sendJSON({ type: 'error', message: '對局尚未開始或已結束' });
      return;
    }
    if (client.role !== room.engine.turn) {
      client.sendJSON({ type: 'error', message: '目前尚未輪到您落子' });
      return;
    }

    if (syncRoomClock(room)) {
      broadcastRoomState(room);
      return;
    }

    const movingColor = room.engine.turn;
    const record = room.engine.makeMove({
      from: msg.from,
      to: msg.to,
      promotion: msg.promotion
    });

    if (!record) {
      client.sendJSON({ type: 'error', message: '不合法的走法' });
      return;
    }

    room.moves.push({
      from: record.fromSq,
      to: record.toSq,
      promotion: record.promotion
    });

    // Clear pending offers on move
    room.pendingDrawFrom = null;
    room.pendingUndoFrom = null;

    if (room.timeControl !== 'none') {
      if (!room.clockStarted) {
        room.clockStarted = true;
        room.lastClockUpdate = Date.now();
      } else {
        const inc = TIME_PRESETS[room.timeControl].incMs;
        if (inc > 0) room.clocks[movingColor] += inc;
        room.lastClockUpdate = Date.now();
      }
    }

    const status = room.engine.getGameStatus();
    if (status.isGameOver) {
      room.status = 'ended';
    }

    broadcastRoomState(room);
    return;
  }

  if (msg.type === 'chat') {
    const raw = typeof msg.text === 'string' ? msg.text.trim() : '';
    if (!raw) return;
    const text = raw.slice(0, 200);
    const entry = {
      id: crypto.randomBytes(4).toString('hex'),
      senderId: client.id,
      role: client.role || 'spectator',
      text,
      timestamp: Date.now()
    };
    room.chat.push(entry);
    if (room.chat.length > 80) {
      room.chat.shift();
    }
    broadcastRoom(room, {
      type: 'chat_message',
      roomCode: room.code,
      message: entry
    });
    return;
  }

  if (msg.type === 'resign') {
    if (room.status !== 'playing' || (client.role !== 'w' && client.role !== 'b')) return;
    const winner = client.role === 'w' ? 'b' : 'w';
    room.engine.setManualResult('resign', winner, client.role === 'w' ? '白方認輸' : '黑方認輸');
    room.status = 'ended';
    broadcastRoomState(room);
    return;
  }

  if (msg.type === 'offer_draw') {
    if (room.status !== 'playing' || (client.role !== 'w' && client.role !== 'b')) return;
    const opp = getOpponentClient(room, client.role);
    if (!opp) return;
    room.pendingDrawFrom = client.role;
    opp.sendJSON({ type: 'offer_draw', from: client.role });
    return;
  }

  if (msg.type === 'respond_draw') {
    if (!room.pendingDrawFrom || room.pendingDrawFrom === client.role) return;
    const proposer = getOpponentClient(room, client.role);
    room.pendingDrawFrom = null;
    if (msg.accept) {
      room.engine.setManualResult('draw', null, '雙方協議和棋');
      room.status = 'ended';
      broadcastRoomState(room);
    } else if (proposer) {
      proposer.sendJSON({ type: 'info', message: '對手婉拒了和棋提議' });
    }
    return;
  }

  if (msg.type === 'request_undo') {
    if (room.status !== 'playing' || (client.role !== 'w' && client.role !== 'b')) return;
    if (room.moves.length === 0) return;
    const opp = getOpponentClient(room, client.role);
    if (!opp) return;
    room.pendingUndoFrom = client.role;
    opp.sendJSON({ type: 'request_undo', from: client.role });
    return;
  }

  if (msg.type === 'respond_undo') {
    if (!room.pendingUndoFrom || room.pendingUndoFrom === client.role) return;
    const requester = getOpponentClient(room, client.role);
    room.pendingUndoFrom = null;
    if (msg.accept && room.moves.length > 0) {
      syncRoomClock(room);
      room.engine.undo();
      room.moves.pop();
      room.lastClockUpdate = Date.now();
      broadcastRoom(room, { type: 'info', message: '雙方同意悔棋一步' });
      broadcastRoomState(room);
    } else if (requester) {
      requester.sendJSON({ type: 'info', message: '對手婉拒了悔棋請求' });
    }
    return;
  }

  if (msg.type === 'rematch') {
    if (client.role !== 'w' && client.role !== 'b') return;
    room.rematchVotes.add(client.role);
    const opp = getOpponentClient(room, client.role);
    if (room.rematchVotes.size >= 2 || !opp) {
      // Swap colors for fresh rematch!
      const oldW = room.players.w;
      const oldB = room.players.b;
      room.players.w = oldB;
      room.players.b = oldW;
      if (room.players.w) room.players.w.role = 'w';
      if (room.players.b) room.players.b.role = 'b';

      const preset = TIME_PRESETS[room.timeControl] || TIME_PRESETS['5+0'];
      room.engine.reset();
      room.moves = [];
      room.clocks = { w: preset.baseMs, b: preset.baseMs };
      room.clockStarted = false;
      room.lastClockUpdate = Date.now();
      room.rematchVotes.clear();
      room.status = room.players.w && room.players.b ? 'playing' : 'waiting';

      // Notify each player of their swapped role
      if (room.players.w) {
        room.players.w.sendJSON({
          type: 'room_joined',
          roomCode: room.code,
          role: 'w',
          clientId: room.players.w.id,
          state: serializeRoomState(room)
        });
      }
      if (room.players.b) {
        room.players.b.sendJSON({
          type: 'room_joined',
          roomCode: room.code,
          role: 'b',
          clientId: room.players.b.id,
          state: serializeRoomState(room)
        });
      }
      for (const spec of room.spectators) {
        spec.sendJSON({ type: 'state_update', roomCode: room.code, state: serializeRoomState(room) });
      }
    } else if (opp) {
      opp.sendJSON({ type: 'info', message: '對手請求再戰一局，點擊「請求再戰一局」即可開新局！' });
    }
  }
}

// Authoritative server-side timeout checker (runs every second)
const timeoutTicker = setInterval(() => {
  for (const room of rooms.values()) {
    if (room.status === 'playing' && room.clockStarted && room.timeControl !== 'none') {
      if (syncRoomClock(room)) {
        broadcastRoomState(room);
      }
    }
  }
}, 1000);
if (timeoutTicker.unref) timeoutTicker.unref();

/* ============================================================================
   HTTP Static Server + WebSocket Upgrade Handler
   ============================================================================ */
const server = http.createServer((req, res) => {
  const urlPath = (req.url || '/').split('?')[0];

  // Auto-remember external public origin when accessed through a tunnel or cloud proxy
  const reqHost = req.headers['x-forwarded-host'] || req.headers.host || '';
  if (reqHost && !isPrivateOrLocalHost(reqHost)) {
    const proto = (req.headers['x-forwarded-proto'] || 'https').split(',')[0].trim();
    detectedPublicUrl = `${proto}://${reqHost}`.replace(/\/+$/, '');
  }

  if (urlPath === '/health') {
    res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8' });
    res.end(JSON.stringify({ status: 'ok', rooms: rooms.size }));
    return;
  }

  if (urlPath === '/api/network-info') {
    const portInUse = server.address() && server.address().port ? server.address().port : PORT;
    const lanIps = IS_CLOUD ? [] : getLanAddresses();
    const lanUrls = lanIps.map((ip) => `http://${ip}:${portInUse}`);
    res.writeHead(200, {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'no-cache'
    });
    res.end(JSON.stringify({
      port: portInUse,
      isCloud: IS_CLOUD,
      lanIps,
      lanUrls,
      publicUrl: detectedPublicUrl || null
    }));
    return;
  }

  let safeRel = urlPath === '/' ? '/index.html' : urlPath;

  // Prevent directory traversal
  const resolvedPath = path.normalize(path.join(PUBLIC_DIR, safeRel));
  if (!resolvedPath.startsWith(PUBLIC_DIR)) {
    res.writeHead(403);
    res.end('Forbidden');
    return;
  }

  fs.stat(resolvedPath, (err, stats) => {
    if (err || !stats.isFile()) {
      res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
      res.end('404 Not Found');
      return;
    }

    const ext = path.extname(resolvedPath).toLowerCase();
    const contentType = MIME_TYPES[ext] || 'application/octet-stream';
    res.writeHead(200, {
      'Content-Type': contentType,
      'Cache-Control': 'no-cache'
    });
    fs.createReadStream(resolvedPath).pipe(res);
  });
});

server.on('upgrade', (req, socket) => {
  const urlPath = (req.url || '').split('?')[0];
  const key = req.headers['sec-websocket-key'];
  if (urlPath !== '/ws' || !key) {
    socket.destroy();
    return;
  }

  const acceptKey = crypto
    .createHash('sha1')
    .update(key + '258EAFA5-E914-47DA-95CA-C5AB0DC85B11')
    .digest('base64');

  const responseHeaders = [
    'HTTP/1.1 101 Switching Protocols',
    'Upgrade: websocket',
    'Connection: Upgrade',
    `Sec-WebSocket-Accept: ${acceptKey}`,
    '\r\n'
  ].join('\r\n');

  socket.write(responseHeaders);

  const client = new WSClient(socket);
  client.onMessage = (msg) => handleClientMessage(client, msg);
  client.onClose = () => detachClientFromRoom(client);
});

function getLanAddresses() {
  const nets = os.networkInterfaces();
  const addrs = [];
  for (const name of Object.keys(nets)) {
    for (const net of nets[name] || []) {
      if (net.family === 'IPv4' && !net.internal) {
        addrs.push(net.address);
      }
    }
  }
  return addrs;
}

if (require.main === module) {
  server.listen(PORT, '0.0.0.0', () => {
    console.log('');
    console.log('  ♛ 木韻棋閣 · Royal Wood Chess 伺服器已啟動');
    console.log(`  ➜ 本機開啟：http://localhost:${PORT}`);
    const lan = getLanAddresses();
    for (const ip of lan) {
      console.log(`  ➜ 區域網路：http://${ip}:${PORT}`);
    }
    console.log('  ➜ 按 Ctrl+C 可關閉伺服器');
    console.log('');
  });
}

module.exports = { server, rooms };
