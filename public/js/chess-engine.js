/**
 * Royal Wood Chess - Complete FIDE Chess Engine
 * Universal module: works in Browser (window.ChessEngine) and Node.js (module.exports)
 * Supports: all legal moves, castling, en passant, promotion, SAN notation,
 * FEN import/export, PGN export, undo, check/checkmate/stalemate/draw detection.
 */
(function (root) {
  'use strict';

  const FILES = ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h'];
  const RANKS = ['8', '7', '6', '5', '4', '3', '2', '1'];
  const PIECE_VALUES = { p: 1, n: 3, b: 3, r: 5, q: 9, k: 0 };
  const STARTING_FEN = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';

  const KNIGHT_OFFSETS = [
    [-2, -1], [-2, 1], [-1, -2], [-1, 2],
    [1, -2], [1, 2], [2, -1], [2, 1]
  ];
  const KING_OFFSETS = [
    [-1, -1], [-1, 0], [-1, 1],
    [0, -1],           [0, 1],
    [1, -1],  [1, 0],  [1, 1]
  ];
  const BISHOP_DIRS = [[-1, -1], [-1, 1], [1, -1], [1, 1]];
  const ROOK_DIRS = [[-1, 0], [1, 0], [0, -1], [0, 1]];
  const QUEEN_DIRS = [...BISHOP_DIRS, ...ROOK_DIRS];

  function inBounds(r, c) {
    return r >= 0 && r < 8 && c >= 0 && c < 8;
  }

  function opponent(color) {
    return color === 'w' ? 'b' : 'w';
  }

  function coordsToAlgebraic(r, c) {
    return FILES[c] + RANKS[r];
  }

  function algebraicToCoords(sq) {
    if (!sq || sq.length !== 2) return null;
    const c = FILES.indexOf(sq[0]);
    const r = RANKS.indexOf(sq[1]);
    if (c === -1 || r === -1) return null;
    return { row: r, col: c };
  }

  class ChessEngine {
    constructor(fen) {
      this.reset(fen);
    }

    reset(fen = STARTING_FEN) {
      this.board = Array.from({ length: 8 }, () => Array(8).fill(null));
      this.turn = 'w';
      this.castling = { wK: true, wQ: true, bK: true, bQ: true };
      this.enPassant = null; // { row, col }
      this.halfMoveClock = 0;
      this.fullMoveNumber = 1;
      this.history = [];
      this.positionCounts = new Map();
      this.manualResult = null; // { status, winner, reason } for timeout/resign/draw-agreement

      this.loadFEN(fen);
      this._recordPosition();
    }

    clone() {
      const copy = new ChessEngine(this.toFEN());
      copy.positionCounts = new Map(this.positionCounts);
      copy.manualResult = this.manualResult ? { ...this.manualResult } : null;
      return copy;
    }

    loadFEN(fen) {
      const parts = fen.trim().split(/\s+/);
      if (parts.length < 4) {
        throw new Error('Invalid FEN string');
      }
      const rows = parts[0].split('/');
      if (rows.length !== 8) {
        throw new Error('Invalid FEN board layout');
      }

      this.board = Array.from({ length: 8 }, () => Array(8).fill(null));
      for (let r = 0; r < 8; r++) {
        let c = 0;
        for (const ch of rows[r]) {
          if (ch >= '1' && ch <= '8') {
            c += parseInt(ch, 10);
          } else {
            const color = ch === ch.toUpperCase() ? 'w' : 'b';
            const type = ch.toLowerCase();
            if (!'pnbrqk'.includes(type) || c >= 8) {
              throw new Error('Invalid FEN piece');
            }
            this.board[r][c] = { color, type };
            c++;
          }
        }
        if (c !== 8) throw new Error('Invalid FEN row width');
      }

      this.turn = parts[1] === 'b' ? 'b' : 'w';
      const castlingStr = parts[2];
      this.castling = {
        wK: castlingStr.includes('K'),
        wQ: castlingStr.includes('Q'),
        bK: castlingStr.includes('k'),
        bQ: castlingStr.includes('q')
      };

      this.enPassant = parts[3] === '-' ? null : algebraicToCoords(parts[3]);
      this.halfMoveClock = parts[4] ? parseInt(parts[4], 10) || 0 : 0;
      this.fullMoveNumber = parts[5] ? parseInt(parts[5], 10) || 1 : 1;
    }

    toFEN() {
      const rows = [];
      for (let r = 0; r < 8; r++) {
        let rowStr = '';
        let empty = 0;
        for (let c = 0; c < 8; c++) {
          const piece = this.board[r][c];
          if (!piece) {
            empty++;
          } else {
            if (empty > 0) {
              rowStr += empty;
              empty = 0;
            }
            rowStr += piece.color === 'w' ? piece.type.toUpperCase() : piece.type;
          }
        }
        if (empty > 0) rowStr += empty;
        rows.push(rowStr);
      }

      let castlingStr = '';
      if (this.castling.wK) castlingStr += 'K';
      if (this.castling.wQ) castlingStr += 'Q';
      if (this.castling.bK) castlingStr += 'k';
      if (this.castling.bQ) castlingStr += 'q';
      if (!castlingStr) castlingStr = '-';

      const epStr = this.enPassant
        ? coordsToAlgebraic(this.enPassant.row, this.enPassant.col)
        : '-';

      return `${rows.join('/')} ${this.turn} ${castlingStr} ${epStr} ${this.halfMoveClock} ${this.fullMoveNumber}`;
    }

    _getPositionKey() {
      const fenParts = this.toFEN().split(' ');
      return fenParts.slice(0, 4).join(' ');
    }

    _recordPosition() {
      const key = this._getPositionKey();
      this.positionCounts.set(key, (this.positionCounts.get(key) || 0) + 1);
      return key;
    }

    _unrecordPosition(key) {
      const count = this.positionCounts.get(key) || 0;
      if (count <= 1) {
        this.positionCounts.delete(key);
      } else {
        this.positionCounts.set(key, count - 1);
      }
    }

    getPiece(r, c) {
      if (!inBounds(r, c)) return null;
      return this.board[r][c];
    }

    findKing(color) {
      for (let r = 0; r < 8; r++) {
        for (let c = 0; c < 8; c++) {
          const p = this.board[r][c];
          if (p && p.color === color && p.type === 'k') {
            return { row: r, col: c };
          }
        }
      }
      return null;
    }

    isSquareAttacked(row, col, byColor) {
      // Pawn attacks
      const pawnDir = byColor === 'w' ? 1 : -1; // Where attacking pawn would stand relative to target
      const pawnRow = row + pawnDir;
      if (inBounds(pawnRow, col - 1)) {
        const p = this.board[pawnRow][col - 1];
        if (p && p.color === byColor && p.type === 'p') return true;
      }
      if (inBounds(pawnRow, col + 1)) {
        const p = this.board[pawnRow][col + 1];
        if (p && p.color === byColor && p.type === 'p') return true;
      }

      // Knight attacks
      for (const [dr, dc] of KNIGHT_OFFSETS) {
        const nr = row + dr;
        const nc = col + dc;
        if (inBounds(nr, nc)) {
          const p = this.board[nr][nc];
          if (p && p.color === byColor && p.type === 'n') return true;
        }
      }

      // King attacks
      for (const [dr, dc] of KING_OFFSETS) {
        const nr = row + dr;
        const nc = col + dc;
        if (inBounds(nr, nc)) {
          const p = this.board[nr][nc];
          if (p && p.color === byColor && p.type === 'k') return true;
        }
      }

      // Diagonal sliders (Bishop / Queen)
      for (const [dr, dc] of BISHOP_DIRS) {
        let nr = row + dr;
        let nc = col + dc;
        while (inBounds(nr, nc)) {
          const p = this.board[nr][nc];
          if (p) {
            if (p.color === byColor && (p.type === 'b' || p.type === 'q')) return true;
            break;
          }
          nr += dr;
          nc += dc;
        }
      }

      // Orthogonal sliders (Rook / Queen)
      for (const [dr, dc] of ROOK_DIRS) {
        let nr = row + dr;
        let nc = col + dc;
        while (inBounds(nr, nc)) {
          const p = this.board[nr][nc];
          if (p) {
            if (p.color === byColor && (p.type === 'r' || p.type === 'q')) return true;
            break;
          }
          nr += dr;
          nc += dc;
        }
      }

      return false;
    }

    isInCheck(color = this.turn) {
      const king = this.findKing(color);
      if (!king) return false;
      return this.isSquareAttacked(king.row, king.col, opponent(color));
    }

    _generatePseudoLegalMovesForSquare(r, c) {
      const piece = this.board[r][c];
      if (!piece) return [];
      const moves = [];
      const color = piece.color;
      const enemy = opponent(color);

      if (piece.type === 'p') {
        const dir = color === 'w' ? -1 : 1;
        const startRow = color === 'w' ? 6 : 1;
        const promoRow = color === 'w' ? 0 : 7;

        const addPawnMoves = (tr, tc, extra = {}) => {
          if (tr === promoRow) {
            for (const promo of ['q', 'r', 'b', 'n']) {
              moves.push({
                from: { row: r, col: c },
                to: { row: tr, col: tc },
                piece: { ...piece },
                promotion: promo,
                ...extra
              });
            }
          } else {
            moves.push({
              from: { row: r, col: c },
              to: { row: tr, col: tc },
              piece: { ...piece },
              ...extra
            });
          }
        };

        // Forward 1
        const r1 = r + dir;
        if (inBounds(r1, c) && !this.board[r1][c]) {
          addPawnMoves(r1, c);
          // Forward 2 from start rank
          const r2 = r + dir * 2;
          if (r === startRow && !this.board[r2][c]) {
            moves.push({
              from: { row: r, col: c },
              to: { row: r2, col: c },
              piece: { ...piece },
              isDoublePawnPush: true
            });
          }
        }

        // Captures & En Passant
        for (const dc of [-1, 1]) {
          const tc = c + dc;
          if (!inBounds(r1, tc)) continue;
          const target = this.board[r1][tc];
          if (target && target.color === enemy) {
            addPawnMoves(r1, tc, { captured: { ...target } });
          } else if (this.enPassant && this.enPassant.row === r1 && this.enPassant.col === tc) {
            const epCaptured = this.board[r][tc];
            if (epCaptured && epCaptured.color === enemy && epCaptured.type === 'p') {
              moves.push({
                from: { row: r, col: c },
                to: { row: r1, col: tc },
                piece: { ...piece },
                captured: { ...epCaptured },
                isEnPassant: true
              });
            }
          }
        }
      } else if (piece.type === 'n') {
        for (const [dr, dc] of KNIGHT_OFFSETS) {
          const nr = r + dr;
          const nc = c + dc;
          if (!inBounds(nr, nc)) continue;
          const target = this.board[nr][nc];
          if (!target || target.color === enemy) {
            moves.push({
              from: { row: r, col: c },
              to: { row: nr, col: nc },
              piece: { ...piece },
              captured: target ? { ...target } : null
            });
          }
        }
      } else if (piece.type === 'b' || piece.type === 'r' || piece.type === 'q') {
        const dirs = piece.type === 'b' ? BISHOP_DIRS : piece.type === 'r' ? ROOK_DIRS : QUEEN_DIRS;
        for (const [dr, dc] of dirs) {
          let nr = r + dr;
          let nc = c + dc;
          while (inBounds(nr, nc)) {
            const target = this.board[nr][nc];
            if (!target) {
              moves.push({
                from: { row: r, col: c },
                to: { row: nr, col: nc },
                piece: { ...piece }
              });
            } else {
              if (target.color === enemy) {
                moves.push({
                  from: { row: r, col: c },
                  to: { row: nr, col: nc },
                  piece: { ...piece },
                  captured: { ...target }
                });
              }
              break;
            }
            nr += dr;
            nc += dc;
          }
        }
      } else if (piece.type === 'k') {
        for (const [dr, dc] of KING_OFFSETS) {
          const nr = r + dr;
          const nc = c + dc;
          if (!inBounds(nr, nc)) continue;
          const target = this.board[nr][nc];
          if (!target || target.color === enemy) {
            moves.push({
              from: { row: r, col: c },
              to: { row: nr, col: nc },
              piece: { ...piece },
              captured: target ? { ...target } : null
            });
          }
        }

        // Castling
        const homeRow = color === 'w' ? 7 : 0;
        if (r === homeRow && c === 4 && !this.isSquareAttacked(homeRow, 4, enemy)) {
          // Kingside
          const kRight = color === 'w' ? this.castling.wK : this.castling.bK;
          const kRook = this.board[homeRow][7];
          if (
            kRight &&
            kRook && kRook.color === color && kRook.type === 'r' &&
            !this.board[homeRow][5] && !this.board[homeRow][6] &&
            !this.isSquareAttacked(homeRow, 5, enemy) &&
            !this.isSquareAttacked(homeRow, 6, enemy)
          ) {
            moves.push({
              from: { row: homeRow, col: 4 },
              to: { row: homeRow, col: 6 },
              piece: { ...piece },
              castling: 'K'
            });
          }
          // Queenside
          const qRight = color === 'w' ? this.castling.wQ : this.castling.bQ;
          const qRook = this.board[homeRow][0];
          if (
            qRight &&
            qRook && qRook.color === color && qRook.type === 'r' &&
            !this.board[homeRow][3] && !this.board[homeRow][2] && !this.board[homeRow][1] &&
            !this.isSquareAttacked(homeRow, 3, enemy) &&
            !this.isSquareAttacked(homeRow, 2, enemy)
          ) {
            moves.push({
              from: { row: homeRow, col: 4 },
              to: { row: homeRow, col: 2 },
              piece: { ...piece },
              castling: 'Q'
            });
          }
        }
      }

      return moves;
    }

    _isMoveLegal(move) {
      const { from, to } = move;
      const movingPiece = this.board[from.row][from.col];
      const targetBackup = this.board[to.row][to.col];
      let epBackup = null;
      let rookBackup = null;

      // Apply temporarily
      this.board[from.row][from.col] = null;
      this.board[to.row][to.col] = move.promotion
        ? { color: movingPiece.color, type: move.promotion }
        : movingPiece;

      if (move.isEnPassant) {
        epBackup = this.board[from.row][to.col];
        this.board[from.row][to.col] = null;
      } else if (move.castling === 'K') {
        rookBackup = this.board[from.row][7];
        this.board[from.row][5] = rookBackup;
        this.board[from.row][7] = null;
      } else if (move.castling === 'Q') {
        rookBackup = this.board[from.row][0];
        this.board[from.row][3] = rookBackup;
        this.board[from.row][0] = null;
      }

      const inCheck = this.isInCheck(movingPiece.color);

      // Revert
      this.board[from.row][from.col] = movingPiece;
      this.board[to.row][to.col] = targetBackup;
      if (move.isEnPassant) {
        this.board[from.row][to.col] = epBackup;
      } else if (move.castling === 'K') {
        this.board[from.row][7] = rookBackup;
        this.board[from.row][5] = null;
      } else if (move.castling === 'Q') {
        this.board[from.row][0] = rookBackup;
        this.board[from.row][3] = null;
      }

      return !inCheck;
    }

    getLegalMovesForSquare(r, c) {
      const piece = this.board[r][c];
      if (!piece || piece.color !== this.turn) return [];
      return this._generatePseudoLegalMovesForSquare(r, c).filter((m) => this._isMoveLegal(m));
    }

    getLegalMoves(color = this.turn) {
      const savedTurn = this.turn;
      this.turn = color;
      const legal = [];
      for (let r = 0; r < 8; r++) {
        for (let c = 0; c < 8; c++) {
          const piece = this.board[r][c];
          if (piece && piece.color === color) {
            const sqMoves = this._generatePseudoLegalMovesForSquare(r, c);
            for (const m of sqMoves) {
              if (this._isMoveLegal(m)) legal.push(m);
            }
          }
        }
      }
      this.turn = savedTurn;
      return legal;
    }

    _computeSAN(move, allLegalMoves) {
      if (move.castling === 'K') return 'O-O';
      if (move.castling === 'Q') return 'O-O-O';

      let san = '';
      const isCapture = Boolean(move.captured);
      if (move.piece.type === 'p') {
        if (isCapture) san += FILES[move.from.col];
      } else {
        san += move.piece.type.toUpperCase();
        // Check for disambiguation among same-type pieces reaching the same target square
        const ambiguous = allLegalMoves.filter(
          (m) =>
            m.piece.type === move.piece.type &&
            m.to.row === move.to.row &&
            m.to.col === move.to.col &&
            (m.from.row !== move.from.row || m.from.col !== move.from.col)
        );
        if (ambiguous.length > 0) {
          const sameFile = ambiguous.some((m) => m.from.col === move.from.col);
          const sameRank = ambiguous.some((m) => m.from.row === move.from.row);
          if (!sameFile) {
            san += FILES[move.from.col];
          } else if (!sameRank) {
            san += RANKS[move.from.row];
          } else {
            san += coordsToAlgebraic(move.from.row, move.from.col);
          }
        }
      }

      if (isCapture) san += 'x';
      san += coordsToAlgebraic(move.to.row, move.to.col);
      if (move.promotion) san += '=' + move.promotion.toUpperCase();
      return san;
    }

    /**
     * Fast make/unmake for AI search (skips SAN & FEN string computation)
     */
    makeMoveFast(move) {
      const undoState = {
        move,
        castling: { ...this.castling },
        enPassant: this.enPassant ? { ...this.enPassant } : null,
        halfMoveClock: this.halfMoveClock,
        fullMoveNumber: this.fullMoveNumber,
        turn: this.turn,
        capturedPiece: this.board[move.to.row][move.to.col]
      };

      const piece = this.board[move.from.row][move.from.col];
      this.board[move.from.row][move.from.col] = null;
      this.board[move.to.row][move.to.col] = move.promotion
        ? { color: piece.color, type: move.promotion }
        : piece;

      if (move.isEnPassant) {
        undoState.capturedPiece = this.board[move.from.row][move.to.col];
        this.board[move.from.row][move.to.col] = null;
      } else if (move.castling === 'K') {
        this.board[move.from.row][5] = this.board[move.from.row][7];
        this.board[move.from.row][7] = null;
      } else if (move.castling === 'Q') {
        this.board[move.from.row][3] = this.board[move.from.row][0];
        this.board[move.from.row][0] = null;
      }

      // Update castling rights
      this._updateCastlingRights(piece, move.from, move.to);

      // Update en passant target
      if (move.isDoublePawnPush) {
        this.enPassant = {
          row: (move.from.row + move.to.row) / 2,
          col: move.from.col
        };
      } else {
        this.enPassant = null;
      }

      if (piece.type === 'p' || move.captured) {
        this.halfMoveClock = 0;
      } else {
        this.halfMoveClock++;
      }

      if (this.turn === 'b') this.fullMoveNumber++;
      this.turn = opponent(this.turn);
      return undoState;
    }

    unmakeMoveFast(u) {
      const { move } = u;
      this.turn = u.turn;
      this.castling = u.castling;
      this.enPassant = u.enPassant;
      this.halfMoveClock = u.halfMoveClock;
      this.fullMoveNumber = u.fullMoveNumber;

      const restoredPiece = { color: move.piece.color, type: move.piece.type };
      this.board[move.from.row][move.from.col] = restoredPiece;

      if (move.isEnPassant) {
        this.board[move.to.row][move.to.col] = null;
        this.board[move.from.row][move.to.col] = u.capturedPiece;
      } else {
        this.board[move.to.row][move.to.col] = u.capturedPiece;
        if (move.castling === 'K') {
          this.board[move.from.row][7] = this.board[move.from.row][5];
          this.board[move.from.row][5] = null;
        } else if (move.castling === 'Q') {
          this.board[move.from.row][0] = this.board[move.from.row][3];
          this.board[move.from.row][3] = null;
        }
      }
    }

    _updateCastlingRights(piece, from, to) {
      if (piece.type === 'k') {
        if (piece.color === 'w') {
          this.castling.wK = false;
          this.castling.wQ = false;
        } else {
          this.castling.bK = false;
          this.castling.bQ = false;
        }
      }
      if (piece.type === 'r') {
        if (from.row === 7 && from.col === 0) this.castling.wQ = false;
        if (from.row === 7 && from.col === 7) this.castling.wK = false;
        if (from.row === 0 && from.col === 0) this.castling.bQ = false;
        if (from.row === 0 && from.col === 7) this.castling.bK = false;
      }
      // If a rook is captured on its home square
      if (to.row === 7 && to.col === 0) this.castling.wQ = false;
      if (to.row === 7 && to.col === 7) this.castling.wK = false;
      if (to.row === 0 && to.col === 0) this.castling.bQ = false;
      if (to.row === 0 && to.col === 7) this.castling.bK = false;
    }

    /**
     * Full move execution with legal check, SAN generation, history & position tracking.
     * Accepts { from: {row, col} | 'e2', to: {row, col} | 'e4', promotion?: 'q'|'r'|'b'|'n' }
     */
    makeMove(input) {
      if (this.manualResult) return null;

      const from = typeof input.from === 'string' ? algebraicToCoords(input.from) : input.from;
      const to = typeof input.to === 'string' ? algebraicToCoords(input.to) : input.to;
      if (!from || !to) return null;

      const allLegal = this.getLegalMoves(this.turn);
      const promo = input.promotion ? input.promotion.toLowerCase() : undefined;

      const matched = allLegal.find(
        (m) =>
          m.from.row === from.row &&
          m.from.col === from.col &&
          m.to.row === to.row &&
          m.to.col === to.col &&
          (!m.promotion || m.promotion === (promo || 'q'))
      );

      if (!matched) return null;

      let san = this._computeSAN(matched, allLegal);
      const prevFen = this.toFEN();
      const undoState = this.makeMoveFast(matched);
      const posKey = this._recordPosition();

      const enemyInCheck = this.isInCheck(this.turn);
      const enemyMoves = this.getLegalMoves(this.turn);
      const isCheckmate = enemyInCheck && enemyMoves.length === 0;
      const isStalemate = !enemyInCheck && enemyMoves.length === 0;

      if (isCheckmate) {
        san += '#';
      } else if (enemyInCheck) {
        san += '+';
      }

      const record = {
        ...matched,
        san,
        fromSq: coordsToAlgebraic(matched.from.row, matched.from.col),
        toSq: coordsToAlgebraic(matched.to.row, matched.to.col),
        isCheck: enemyInCheck,
        isCheckmate,
        isStalemate,
        prevFen,
        fenAfter: this.toFEN(),
        posKey,
        undoState
      };

      this.history.push(record);
      return record;
    }

    undo() {
      if (this.history.length === 0) return null;
      this.manualResult = null;
      const last = this.history.pop();
      this._unrecordPosition(last.posKey);
      this.unmakeMoveFast(last.undoState);
      return last;
    }

    isInsufficientMaterial() {
      const pieces = [];
      for (let r = 0; r < 8; r++) {
        for (let c = 0; c < 8; c++) {
          const p = this.board[r][c];
          if (p && p.type !== 'k') {
            pieces.push({ ...p, squareColor: (r + c) % 2 });
          }
        }
      }
      if (pieces.length === 0) return true; // K vs K
      if (pieces.length === 1 && (pieces[0].type === 'b' || pieces[0].type === 'n')) {
        return true; // K+B vs K or K+N vs K
      }
      if (
        pieces.length === 2 &&
        pieces[0].type === 'b' &&
        pieces[1].type === 'b' &&
        pieces[0].color !== pieces[1].color &&
        pieces[0].squareColor === pieces[1].squareColor
      ) {
        return true; // K+B vs K+B on same color squares
      }
      return false;
    }

    isThreefoldRepetition() {
      const key = this._getPositionKey();
      return (this.positionCounts.get(key) || 0) >= 3;
    }

    isFiftyMoveDraw() {
      return this.halfMoveClock >= 100;
    }

    setManualResult(status, winner, reason) {
      this.manualResult = { status, winner, reason };
    }

    getGameStatus() {
      if (this.manualResult) {
        return { isGameOver: true, ...this.manualResult };
      }

      const legalMoves = this.getLegalMoves(this.turn);
      const inCheck = this.isInCheck(this.turn);

      if (legalMoves.length === 0) {
        if (inCheck) {
          return {
            isGameOver: true,
            status: 'checkmate',
            winner: opponent(this.turn),
            reason: '將死'
          };
        }
        return {
          isGameOver: true,
          status: 'stalemate',
          winner: null,
          reason: '逼和（無子可動）'
        };
      }

      if (this.isInsufficientMaterial()) {
        return {
          isGameOver: true,
          status: 'draw',
          winner: null,
          reason: '子力不足和棋'
        };
      }

      if (this.isThreefoldRepetition()) {
        return {
          isGameOver: true,
          status: 'draw',
          winner: null,
          reason: '三次重複局面和棋'
        };
      }

      if (this.isFiftyMoveDraw()) {
        return {
          isGameOver: true,
          status: 'draw',
          winner: null,
          reason: '五十步規則和棋'
        };
      }

      return {
        isGameOver: false,
        status: inCheck ? 'check' : 'playing',
        winner: null,
        reason: inCheck ? '將軍' : ''
      };
    }

    getCapturedPieces() {
      // Standard starting counts
      const start = {
        w: { p: 8, n: 2, b: 2, r: 2, q: 1 },
        b: { p: 8, n: 2, b: 2, r: 2, q: 1 }
      };
      const current = {
        w: { p: 0, n: 0, b: 0, r: 0, q: 0 },
        b: { p: 0, n: 0, b: 0, r: 0, q: 0 }
      };

      for (let r = 0; r < 8; r++) {
        for (let c = 0; c < 8; c++) {
          const p = this.board[r][c];
          if (p && p.type !== 'k') {
            current[p.color][p.type]++;
          }
        }
      }

      // Pieces captured BY white (i.e. missing black pieces) and BY black (missing white pieces)
      const order = ['q', 'r', 'b', 'n', 'p'];
      const byWhite = [];
      const byBlack = [];

      for (const t of order) {
        const missingBlack = Math.max(0, start.b[t] - current.b[t]);
        for (let i = 0; i < missingBlack; i++) byWhite.push(t);
        const missingWhite = Math.max(0, start.w[t] - current.w[t]);
        for (let i = 0; i < missingWhite; i++) byBlack.push(t);
      }

      // Compute actual board material difference (accounts for promotions too!)
      let whiteScore = 0;
      let blackScore = 0;
      for (const t of order) {
        whiteScore += current.w[t] * PIECE_VALUES[t];
        blackScore += current.b[t] * PIECE_VALUES[t];
      }

      return {
        byWhite,
        byBlack,
        whiteAdvantage: Math.max(0, whiteScore - blackScore),
        blackAdvantage: Math.max(0, blackScore - whiteScore)
      };
    }

    toPGN(meta = {}) {
      const status = this.getGameStatus();
      let resultTag = '*';
      if (status.isGameOver) {
        if (status.winner === 'w') resultTag = '1-0';
        else if (status.winner === 'b') resultTag = '0-1';
        else resultTag = '1/2-1/2';
      }

      const date = new Date().toISOString().slice(0, 10).replace(/-/g, '.');
      const headers = [
        `[Event "${meta.event || '皇家木韻西洋棋對局'}"]`,
        `[Site "${meta.site || 'Royal Wood Chess'}"]`,
        `[Date "${date}"]`,
        `[White "${meta.white || '白方'}"]`,
        `[Black "${meta.black || '黑方'}"]`,
        `[Result "${resultTag}"]`
      ];

      const moves = [];
      for (let i = 0; i < this.history.length; i += 2) {
        const moveNo = Math.floor(i / 2) + 1;
        const wMove = this.history[i].san;
        const bMove = this.history[i + 1] ? ' ' + this.history[i + 1].san : '';
        moves.push(`${moveNo}. ${wMove}${bMove}`);
      }

      return headers.join('\n') + '\n\n' + moves.join(' ') + (moves.length ? ' ' : '') + resultTag;
    }
  }

  ChessEngine.FILES = FILES;
  ChessEngine.RANKS = RANKS;
  ChessEngine.STARTING_FEN = STARTING_FEN;
  ChessEngine.PIECE_VALUES = PIECE_VALUES;
  ChessEngine.coordsToAlgebraic = coordsToAlgebraic;
  ChessEngine.algebraicToCoords = algebraicToCoords;

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = ChessEngine;
  }
  if (typeof root !== 'undefined') {
    root.ChessEngine = ChessEngine;
  }
})(typeof window !== 'undefined' ? window : globalThis);
