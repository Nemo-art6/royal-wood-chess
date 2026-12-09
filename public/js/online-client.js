/**
 * Royal Wood Chess - WebSocket Online Multiplayer Client
 */
(function (root) {
  'use strict';

  class OnlineClient {
    constructor(handlers = {}) {
      this.ws = null;
      this.handlers = handlers;
      this.connected = false;
      this.roomCode = null;
      this.role = null; // 'w' | 'b' | 'spectator'
      this.heartbeatTimer = null;
    }

    isServerAvailable() {
      return window.location.protocol === 'http:' || window.location.protocol === 'https:';
    }

    getWsUrl() {
      const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
      return `${proto}//${window.location.host}/ws`;
    }

    connect() {
      return new Promise((resolve, reject) => {
        if (!this.isServerAvailable()) {
          reject(new Error('FILE_PROTOCOL'));
          return;
        }
        if (this.ws && this.ws.readyState === WebSocket.OPEN) {
          resolve();
          return;
        }

        try {
          this.ws = new WebSocket(this.getWsUrl());
        } catch (err) {
          reject(err);
          return;
        }

        let settled = false;

        this.ws.onopen = () => {
          this.connected = true;
          this._startHeartbeat();
          if (this.handlers.onConnectionChange) {
            this.handlers.onConnectionChange(true);
          }
          if (!settled) {
            settled = true;
            resolve();
          }
        };

        this.ws.onmessage = (event) => {
          let msg;
          try {
            msg = JSON.parse(event.data);
          } catch {
            return;
          }
          if (msg.type === 'pong') return;
          if (msg.roomCode) this.roomCode = msg.roomCode;
          if (msg.role) this.role = msg.role;
          if (this.handlers.onMessage) {
            this.handlers.onMessage(msg);
          }
        };

        this.ws.onerror = () => {
          if (!settled) {
            settled = true;
            reject(new Error('WS_CONNECT_FAILED'));
          }
        };

        this.ws.onclose = () => {
          this.connected = false;
          this._stopHeartbeat();
          if (this.handlers.onConnectionChange) {
            this.handlers.onConnectionChange(false);
          }
          if (!settled) {
            settled = true;
            reject(new Error('WS_CLOSED'));
          }
        };
      });
    }

    _startHeartbeat() {
      this._stopHeartbeat();
      this.heartbeatTimer = setInterval(() => {
        if (this.ws && this.ws.readyState === WebSocket.OPEN) {
          this.send({ type: 'ping' });
        }
      }, 25000);
    }

    _stopHeartbeat() {
      if (this.heartbeatTimer) {
        clearInterval(this.heartbeatTimer);
        this.heartbeatTimer = null;
      }
    }

    send(payload) {
      if (this.ws && this.ws.readyState === WebSocket.OPEN) {
        this.ws.send(JSON.stringify(payload));
        return true;
      }
      return false;
    }

    async createRoom({ preferredColor, timeControl }) {
      await this.connect();
      this.send({ type: 'create_room', preferredColor, timeControl });
    }

    async joinRoom(roomCode) {
      await this.connect();
      this.send({ type: 'join_room', roomCode: roomCode.trim().toUpperCase() });
    }

    leaveRoom() {
      if (this.roomCode) {
        this.send({ type: 'leave_room' });
      }
      this.roomCode = null;
      this.role = null;
    }

    sendMove(fromSq, toSq, promotion) {
      this.send({ type: 'move', from: fromSq, to: toSq, promotion });
    }

    resign() {
      this.send({ type: 'resign' });
    }

    offerDraw() {
      this.send({ type: 'offer_draw' });
    }

    respondDraw(accept) {
      this.send({ type: 'respond_draw', accept });
    }

    requestUndo() {
      this.send({ type: 'request_undo' });
    }

    respondUndo(accept) {
      this.send({ type: 'respond_undo', accept });
    }

    requestRematch() {
      this.send({ type: 'rematch' });
    }

    sendChat(text) {
      const cleaned = String(text || '').trim().slice(0, 200);
      if (!cleaned) return false;
      return this.send({ type: 'chat', text: cleaned });
    }
  }

  root.OnlineClient = OnlineClient;
})(typeof window !== 'undefined' ? window : globalThis);
