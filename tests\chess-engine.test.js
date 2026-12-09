/**
 * Automated Verification Suite for Royal Wood Chess
 * Run with: node --test tests/chess-engine.test.js
 */
'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const ChessEngine = require('../public/js/chess-engine.js');
const ChessAI = require('../public/js/chess-ai.js');
const { server } = require('../server.js');

function perft(engine, depth) {
  if (depth === 0) return 1;
  const moves = engine.getLegalMoves(engine.turn);
  if (depth === 1) return moves.length;
  let nodes = 0;
  for (const m of moves) {
    const u = engine.makeMoveFast(m);
    nodes += perft(engine, depth - 1);
    engine.unmakeMoveFast(u);
  }
  return nodes;
}

test('Perft accuracy from starting position (depths 1, 2, 3)', () => {
  const engine = new ChessEngine();
  assert.equal(perft(engine, 1), 20);
  assert.equal(perft(engine, 2), 400);
  assert.equal(perft(engine, 3), 8902);
});

test('Scholar’s Mate detection & SAN notation', () => {
  const engine = new ChessEngine();
  const seq = [
    ['e2', 'e4', 'e4'],
    ['e7', 'e5', 'e5'],
    ['d1', 'h5', 'Qh5'],
    ['b8', 'c6', 'Nc6'],
    ['f1', 'c4', 'Bc4'],
    ['g8', 'f6', 'Nf6'],
    ['h5', 'f7', 'Qxf7#']
  ];
  for (const [from, to, expectedSan] of seq) {
    const rec = engine.makeMove({ from, to });
    assert.ok(rec, `Move ${from}-${to} should be legal`);
    assert.equal(rec.san, expectedSan);
  }
  const status = engine.getGameStatus();
  assert.equal(status.isGameOver, true);
  assert.equal(status.status, 'checkmate');
  assert.equal(status.winner, 'w');
});

test('Castling rules (kingside, queenside, and blocked through attacked square)', () => {
  const engine = new ChessEngine('r3k2r/8/8/8/8/8/8/R3K2R w KQkq - 0 1');
  const kingMoves = engine.getLegalMovesForSquare(7, 4);
  assert.ok(kingMoves.some((m) => m.castling === 'K'));
  assert.ok(kingMoves.some((m) => m.castling === 'Q'));

  const rec = engine.makeMove({ from: 'e1', to: 'g1' });
  assert.equal(rec.san, 'O-O');
  assert.equal(engine.getPiece(7, 6).type, 'k');
  assert.equal(engine.getPiece(7, 5).type, 'r');

  // Cannot castle through attacked square (black rook attacks f1)
  const blocked = new ChessEngine('5r2/8/8/8/8/8/8/4K2R w K - 0 1');
  const blockedKingMoves = blocked.getLegalMovesForSquare(7, 4);
  assert.equal(blockedKingMoves.some((m) => m.castling === 'K'), false);
});

test('En Passant legal capture & horizontal pin rejection', () => {
  const engine = new ChessEngine();
  engine.makeMove({ from: 'e2', to: 'e4' });
  engine.makeMove({ from: 'a7', to: 'a6' });
  engine.makeMove({ from: 'e4', to: 'e5' });
  engine.makeMove({ from: 'd7', to: 'd5' });

  const ep = engine.makeMove({ from: 'e5', to: 'd6' });
  assert.ok(ep);
  assert.equal(ep.isEnPassant, true);
  assert.equal(ep.san, 'exd6');
  assert.equal(engine.getPiece(3, 3), null); // d5 captured pawn removed

  // Horizontal pin: white king on a5, white pawn on d5, black pawn on e5 (just moved e7-e5), black rook on h5
  const pinned = new ChessEngine('8/8/8/K2pP2r/8/8/8/7k w - d6 0 1');
  const epMoves = pinned.getLegalMovesForSquare(3, 4).filter((m) => m.isEnPassant);
  assert.equal(epMoves.length, 0, 'En passant exposing king to rook must be illegal');
});

test('Pawn promotion & SAN formatting', () => {
  const engine = new ChessEngine('7k/4P3/8/8/8/8/8/4K3 w - - 0 1');
  const rec = engine.makeMove({ from: 'e7', to: 'e8', promotion: 'q' });
  assert.ok(rec);
  assert.equal(rec.san, 'e8=Q+');
  assert.equal(engine.getPiece(0, 4).type, 'q');
});

test('Stalemate, Insufficient Material, and Threefold Repetition', () => {
  // Stalemate
  const stale = new ChessEngine('7k/5Q2/6K1/8/8/8/8/8 b - - 0 1');
  assert.equal(stale.getGameStatus().status, 'stalemate');

  // Insufficient material (K+B vs K)
  const insuff = new ChessEngine('7k/8/8/8/8/3B4/8/4K3 w - - 0 1');
  assert.equal(insuff.getGameStatus().status, 'draw');

  // Threefold repetition
  const rep = new ChessEngine();
  const loop = [
    ['g1', 'f3'], ['g8', 'f6'],
    ['f3', 'g1'], ['f6', 'g8'],
    ['g1', 'f3'], ['g8', 'f6'],
    ['f3', 'g1'], ['f6', 'g8']
  ];
  for (const [f, t] of loop) rep.makeMove({ from: f, to: t });
  assert.equal(rep.isThreefoldRepetition(), true);
  assert.equal(rep.getGameStatus().status, 'draw');
});

test('Undo restores exact state & FEN', () => {
  const engine = new ChessEngine();
  const startFen = engine.toFEN();
  engine.makeMove({ from: 'e2', to: 'e4' });
  engine.makeMove({ from: 'e7', to: 'e5' });
  engine.undo();
  engine.undo();
  assert.equal(engine.toFEN(), startFen);
  assert.equal(engine.history.length, 0);
});

test('SAN disambiguation for two rooks reaching same square', () => {
  const engine = new ChessEngine('4k3/8/8/8/8/8/4K3/R6R w - - 0 1');
  const rec = engine.makeMove({ from: 'a1', to: 'd1' });
  assert.equal(rec.san, 'Rad1');
});

test('ChessAI finds forced mate-in-1 and plays legal moves at all levels', () => {
  const ai = new ChessAI();
  // Mate in 1: White Queen on g6, King on f6, Black King on h8 -> Qg7#
  const matePos = new ChessEngine('7k/8/5KQ1/8/8/8/8/8 w - - 0 1');
  const best = ai.getBestMove(matePos, 'hard');
  assert.ok(best);
  const rec = matePos.makeMove({ from: best.from, to: best.to, promotion: best.promotion });
  assert.equal(rec.isCheckmate, true);

  for (const diff of ['easy', 'medium', 'hard']) {
    const start = new ChessEngine();
    const move = ai.getBestMove(start, diff);
    assert.ok(move, `AI (${diff}) should produce a move`);
    assert.ok(start.makeMove({ from: move.from, to: move.to, promotion: move.promotion }));
  }
});

test('Online WebSocket Server: create room, join, move, undo & draw agreement', async () => {
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const port = server.address().port;
  const wsUrl = `ws://127.0.0.1:${port}/ws`;

  function connectClient() {
    return new Promise((resolve, reject) => {
      const ws = new WebSocket(wsUrl);
      const queue = [];
      const waiters = [];
      ws.addEventListener('open', () => resolve({
        ws,
        send: (obj) => ws.send(JSON.stringify(obj)),
        nextMsg: (predicate) => new Promise((res, rej) => {
          const idx = queue.findIndex((m) => !predicate || predicate(m));
          if (idx !== -1) return res(queue.splice(idx, 1)[0]);
          const timer = setTimeout(() => rej(new Error('WS message timeout')), 3000);
          waiters.push({ predicate, resolve: (m) => { clearTimeout(timer); res(m); } });
        })
      }));
      ws.addEventListener('message', (ev) => {
        const msg = JSON.parse(ev.data);
        const wIdx = waiters.findIndex((w) => !w.predicate || w.predicate(msg));
        if (wIdx !== -1) {
          const [waiter] = waiters.splice(wIdx, 1);
          waiter.resolve(msg);
        } else {
          queue.push(msg);
        }
      });
      ws.addEventListener('error', reject);
    });
  }

  const c1 = await connectClient();
  const c2 = await connectClient();

  try {
    c1.send({ type: 'create_room', preferredColor: 'w', timeControl: '5+0' });
    const created = await c1.nextMsg((m) => m.type === 'room_joined');
    assert.equal(created.role, 'w');
    assert.equal(created.roomCode.length, 6);

    c2.send({ type: 'join_room', roomCode: created.roomCode });
    const joined = await c2.nextMsg((m) => m.type === 'room_joined');
    assert.equal(joined.role, 'b');
    assert.equal(joined.state.roomStatus, 'playing');

    // White plays e2 -> e4
    c1.send({ type: 'move', from: 'e2', to: 'e4' });
    const updateForBlack = await c2.nextMsg((m) => m.type === 'state_update' && m.state.moves.length === 1);
    assert.equal(updateForBlack.state.moves[0].from, 'e2');
    assert.equal(updateForBlack.state.moves[0].to, 'e4');

    // Room chat sync between White and Black
    c1.send({ type: 'chat', text: '請指教！' });
    const chatOnBlack = await c2.nextMsg((m) => m.type === 'chat_message');
    assert.equal(chatOnBlack.message.text, '請指教！');
    assert.equal(chatOnBlack.message.role, 'w');

    // Black plays e7 -> e5
    c2.send({ type: 'move', from: 'e7', to: 'e5' });
    const updateForWhite = await c1.nextMsg((m) => m.type === 'state_update' && m.state.moves.length === 2);
    assert.equal(updateForWhite.state.moves.length, 2);

    // White requests undo -> Black accepts
    c1.send({ type: 'request_undo' });
    await c2.nextMsg((m) => m.type === 'request_undo');
    c2.send({ type: 'respond_undo', accept: true });
    const afterUndo = await c1.nextMsg((m) => m.type === 'state_update' && m.state.moves.length === 1);
    assert.equal(afterUndo.state.moves.length, 1);

    // White offers draw -> Black accepts
    c1.send({ type: 'offer_draw' });
    await c2.nextMsg((m) => m.type === 'offer_draw');
    c2.send({ type: 'respond_draw', accept: true });
    const afterDraw = await c1.nextMsg((m) => m.type === 'state_update' && m.state.roomStatus === 'ended');
    assert.equal(afterDraw.state.manualResult.status, 'draw');
  } finally {
    c1.ws.close();
    c2.ws.close();
    server.close();
  }
});
