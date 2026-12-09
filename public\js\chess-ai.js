/**
 * Royal Wood Chess - Classical AI Engine
 * Negamax + Alpha-Beta Pruning + Quiescence Search + Piece-Square Tables + Opening Book
 */
(function (root) {
  'use strict';

  const PIECE_WEIGHTS = { p: 100, n: 320, b: 330, r: 500, q: 900, k: 20000 };

  // Piece-Square Tables from White's perspective (row 0 = rank 8, row 7 = rank 1)
  const PST = {
    p: [
      [ 0,  0,  0,  0,  0,  0,  0,  0],
      [50, 50, 50, 50, 50, 50, 50, 50],
      [10, 10, 20, 30, 30, 20, 10, 10],
      [ 5,  5, 10, 27, 27, 10,  5,  5],
      [ 0,  0,  0, 24, 24,  0,  0,  0],
      [ 5, -5,-10,  0,  0,-10, -5,  5],
      [ 5, 10, 10,-22,-22, 10, 10,  5],
      [ 0,  0,  0,  0,  0,  0,  0,  0]
    ],
    n: [
      [-50,-40,-30,-30,-30,-30,-40,-50],
      [-40,-20,  0,  0,  0,  0,-20,-40],
      [-30,  0, 10, 15, 15, 10,  0,-30],
      [-30,  5, 15, 20, 20, 15,  5,-30],
      [-30,  0, 15, 20, 20, 15,  0,-30],
      [-30,  5, 10, 15, 15, 10,  5,-30],
      [-40,-20,  0,  5,  5,  0,-20,-40],
      [-50,-40,-30,-30,-30,-30,-40,-50]
    ],
    b: [
      [-20,-10,-10,-10,-10,-10,-10,-20],
      [-10,  0,  0,  0,  0,  0,  0,-10],
      [-10,  0,  5, 10, 10,  5,  0,-10],
      [-10,  5,  5, 10, 10,  5,  5,-10],
      [-10,  0, 10, 10, 10, 10,  0,-10],
      [-10, 10, 10, 10, 10, 10, 10,-10],
      [-10,  5,  0,  0,  0,  0,  5,-10],
      [-20,-10,-10,-10,-10,-10,-10,-20]
    ],
    r: [
      [ 0,  0,  0,  0,  0,  0,  0,  0],
      [ 5, 10, 10, 10, 10, 10, 10,  5],
      [-5,  0,  0,  0,  0,  0,  0, -5],
      [-5,  0,  0,  0,  0,  0,  0, -5],
      [-5,  0,  0,  0,  0,  0,  0, -5],
      [-5,  0,  0,  0,  0,  0,  0, -5],
      [-5,  0,  0,  0,  0,  0,  0, -5],
      [ 0,  0,  0,  5,  5,  0,  0,  0]
    ],
    q: [
      [-20,-10,-10, -5, -5,-10,-10,-20],
      [-10,  0,  0,  0,  0,  0,  0,-10],
      [-10,  0,  5,  5,  5,  5,  0,-10],
      [ -5,  0,  5,  5,  5,  5,  0, -5],
      [  0,  0,  5,  5,  5,  5,  0, -5],
      [-10,  5,  5,  5,  5,  5,  0,-10],
      [-10,  0,  5,  0,  0,  0,  0,-10],
      [-20,-10,-10, -5, -5,-10,-10,-20]
    ],
    kMid: [
      [-30,-40,-40,-50,-50,-40,-40,-30],
      [-30,-40,-40,-50,-50,-40,-40,-30],
      [-30,-40,-40,-50,-50,-40,-40,-30],
      [-30,-40,-40,-50,-50,-40,-40,-30],
      [-20,-30,-30,-40,-40,-30,-30,-20],
      [-10,-20,-20,-20,-20,-20,-20,-10],
      [ 20, 20,  0,  0,  0,  0, 20, 20],
      [ 20, 30, 10,  0,  0, 10, 30, 20]
    ],
    kEnd: [
      [-50,-40,-30,-20,-20,-30,-40,-50],
      [-30,-20,-10,  0,  0,-10,-20,-30],
      [-30,-10, 20, 30, 30, 20,-10,-30],
      [-30,-10, 30, 40, 40, 30,-10,-30],
      [-30,-10, 30, 40, 40, 30,-10,-30],
      [-30,-10, 20, 30, 30, 20,-10,-30],
      [-30,-30,  0,  0,  0,  0,-30,-30],
      [-50,-30,-30,-30,-30,-30,-30,-50]
    ]
  };

  // Small classical opening book keyed by first 3 FEN fields (board + turn + castling)
  const OPENING_BOOK = {
    'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq': ['e2e4', 'd2d4', 'g1f3', 'c2c4'],
    'rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq': ['e7e5', 'c7c5', 'e7e6', 'c7c6'],
    'rnbqkbnr/pppppppp/8/8/3P4/8/PPP1PPPP/RNBQKBNR b KQkq': ['d7d5', 'g8f6', 'e7e6'],
    'rnbqkbnr/pppp1ppp/8/4p3/4P3/8/PPPP1PPP/RNBQKBNR w KQkq': ['g1f3', 'f1c4', 'b1c3'],
    'rnbqkbnr/pppp1ppp/8/4p3/4P3/5N2/PPPP1PPP/RNBQKB1R b KQkq': ['b8c6', 'g8f6'],
    'r1bqkbnr/pppp1ppp/2n5/4p3/4P3/5N2/PPPP1PPP/RNBQKB1R w KQkq': ['f1b5', 'f1c4', 'd2d4'],
    'rnbqkbnr/pp1ppppp/8/2p5/4P3/8/PPPP1PPP/RNBQKBNR w KQkq': ['g1f3', 'b1c3', 'c2c3'],
    'rnbqkbnr/ppp1pppp/8/3p4/3P4/8/PPP1PPPP/RNBQKBNR w KQkq': ['c2c4', 'g1f3', 'c1f4'],
    'rnbqkbnr/ppp1pppp/8/3p4/2PP4/8/PP2PPPP/RNBQKBNR b KQkq': ['e7e6', 'c7c6', 'd5c4']
  };

  function evaluateBoard(engine) {
    let score = 0;
    let nonPawnMaterial = 0;
    let wBishops = 0;
    let bBishops = 0;

    for (let r = 0; r < 8; r++) {
      for (let c = 0; c < 8; c++) {
        const p = engine.board[r][c];
        if (!p || p.type === 'k') continue;
        if (p.type !== 'p') nonPawnMaterial += PIECE_WEIGHTS[p.type];
        if (p.type === 'b') {
          if (p.color === 'w') wBishops++;
          else bBishops++;
        }
      }
    }

    const isEndgame = nonPawnMaterial <= 2600;

    for (let r = 0; r < 8; r++) {
      for (let c = 0; c < 8; c++) {
        const p = engine.board[r][c];
        if (!p) continue;

        const pstRow = p.color === 'w' ? r : 7 - r;
        let val = PIECE_WEIGHTS[p.type];
        if (p.type === 'k') {
          val += isEndgame ? PST.kEnd[pstRow][c] : PST.kMid[pstRow][c];
        } else {
          val += PST[p.type][pstRow][c];
        }

        score += p.color === 'w' ? val : -val;
      }
    }

    // Bishop pair bonus
    if (wBishops >= 2) score += 30;
    if (bBishops >= 2) score -= 30;

    return engine.turn === 'w' ? score : -score;
  }

  function scoreMoveForOrdering(move) {
    let score = 0;
    if (move.promotion) {
      score += 8000 + PIECE_WEIGHTS[move.promotion];
    }
    if (move.captured) {
      // MVV-LVA: prioritize capturing high-value pieces with low-value pieces
      score += 10 * PIECE_WEIGHTS[move.captured.type] - PIECE_WEIGHTS[move.piece.type] + 1000;
    }
    if (move.castling) {
      score += 300;
    }
    // Slight preference for central squares
    const centerDist = Math.abs(3.5 - move.to.row) + Math.abs(3.5 - move.to.col);
    score += Math.round((7 - centerDist) * 4);
    return score;
  }

  function orderMoves(moves) {
    return moves.sort((a, b) => scoreMoveForOrdering(b) - scoreMoveForOrdering(a));
  }

  class ChessAI {
    constructor() {
      this.deadline = 0;
      this.aborted = false;
      this.nodes = 0;
    }

    _checkTimeout() {
      this.nodes++;
      if ((this.nodes & 1023) === 0 && Date.now() >= this.deadline) {
        this.aborted = true;
      }
      return this.aborted;
    }

    _quiesce(engine, alpha, beta, qDepth) {
      if (this._checkTimeout()) return 0;

      const standPat = evaluateBoard(engine);
      if (standPat >= beta) return beta;
      if (alpha < standPat) alpha = standPat;
      if (qDepth <= 0) return alpha;

      const moves = engine.getLegalMoves(engine.turn).filter((m) => m.captured || m.promotion);
      orderMoves(moves);

      for (const move of moves) {
        const u = engine.makeMoveFast(move);
        const score = -this._quiesce(engine, -beta, -alpha, qDepth - 1);
        engine.unmakeMoveFast(u);
        if (this.aborted) return 0;

        if (score >= beta) return beta;
        if (score > alpha) alpha = score;
      }
      return alpha;
    }

    _negamax(engine, depth, alpha, beta, ply, useQuiescence) {
      if (this._checkTimeout()) return 0;

      const legalMoves = engine.getLegalMoves(engine.turn);
      if (legalMoves.length === 0) {
        if (engine.isInCheck(engine.turn)) {
          return -100000 + ply; // Prefer faster checkmates
        }
        return 0; // Stalemate
      }

      if (depth <= 0) {
        return useQuiescence
          ? this._quiesce(engine, alpha, beta, 4)
          : evaluateBoard(engine);
      }

      orderMoves(legalMoves);

      let best = -Infinity;
      for (const move of legalMoves) {
        const u = engine.makeMoveFast(move);
        const score = -this._negamax(engine, depth - 1, -beta, -alpha, ply + 1, useQuiescence);
        engine.unmakeMoveFast(u);

        if (this.aborted) return 0;

        if (score > best) best = score;
        if (score > alpha) alpha = score;
        if (alpha >= beta) break;
      }

      return best;
    }

    getBestMove(engine, difficulty = 'medium') {
      const legalMoves = engine.getLegalMoves(engine.turn);
      if (legalMoves.length === 0) return null;
      if (legalMoves.length === 1) return legalMoves[0];

      // Check opening book for medium & hard
      if (difficulty !== 'easy' && engine.history.length < 8) {
        const fenKey = engine.toFEN().split(' ').slice(0, 3).join(' ');
        const bookMoves = OPENING_BOOK[fenKey];
        if (bookMoves && bookMoves.length > 0) {
          const pick = bookMoves[Math.floor(Math.random() * bookMoves.length)];
          const fromSq = pick.slice(0, 2);
          const toSq = pick.slice(2, 4);
          const files = 'abcdefgh';
          const ranks = '87654321';
          const found = legalMoves.find(
            (m) =>
              (files[m.from.col] + ranks[m.from.row]) === fromSq &&
              (files[m.to.col] + ranks[m.to.row]) === toSq
          );
          if (found) return found;
        }
      }

      const config = {
        easy:   { maxDepth: 2, timeMs: 300, useQuiescence: false, noise: 90 },
        medium: { maxDepth: 3, timeMs: 600, useQuiescence: true,  noise: 20 },
        hard:   { maxDepth: 4, timeMs: 1100, useQuiescence: true, noise: 0 }
      }[difficulty] || { maxDepth: 3, timeMs: 600, useQuiescence: true, noise: 15 };

      const clone = engine.clone();
      this.deadline = Date.now() + config.timeMs;
      this.aborted = false;
      this.nodes = 0;

      const ordered = orderMoves([...legalMoves]);
      let bestMove = ordered[0];

      // Iterative deepening so we always have a good move even if time runs out
      for (let depth = 1; depth <= config.maxDepth; depth++) {
        let currentBestMove = null;
        let currentBestScore = -Infinity;
        let alpha = -Infinity;
        const beta = Infinity;
        const scoredMoves = [];

        for (const move of ordered) {
          const u = clone.makeMoveFast(move);
          const score = -this._negamax(clone, depth - 1, -beta, -alpha, 1, config.useQuiescence);
          clone.unmakeMoveFast(u);

          if (this.aborted) break;

          scoredMoves.push({ move, score });
          if (score > currentBestScore) {
            currentBestScore = score;
            currentBestMove = move;
          }
          if (score > alpha) alpha = score;
        }

        if (!this.aborted && currentBestMove) {
          if (config.noise > 0 && scoredMoves.length > 1) {
            // Pick among moves close to best with controlled randomness for Easy/Medium feel
            const threshold = currentBestScore - config.noise;
            const candidates = scoredMoves.filter((s) => s.score >= threshold);
            bestMove = candidates[Math.floor(Math.random() * candidates.length)].move;
          } else {
            bestMove = currentBestMove;
          }

          // Re-order root moves putting best first for next depth
          scoredMoves.sort((a, b) => b.score - a.score);
          ordered.splice(0, ordered.length, ...scoredMoves.map((s) => s.move));

          // Stop early if forced mate found
          if (currentBestScore >= 90000) break;
        } else {
          break;
        }
      }

      return bestMove;
    }
  }

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = ChessAI;
  }
  if (typeof root !== 'undefined') {
    root.ChessAI = ChessAI;
  }
})(typeof window !== 'undefined' ? window : globalThis);
