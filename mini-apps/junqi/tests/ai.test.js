import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';

import { fileURLToPath } from 'node:url';
const __dirname = path.dirname(fileURLToPath(import.meta.url));

const context = { window: {}, setTimeout };
vm.runInNewContext(fs.readFileSync(path.join(__dirname, '../scripts/rules.js'), 'utf8'), context);
vm.runInNewContext(fs.readFileSync(path.join(__dirname, '../scripts/ai.js'), 'utf8'), context);
const R = context.window.JunqiRules;
const AI = context.window.JunqiAI;

function movePiece(game, piece, to) {
  const old = piece.pos;
  if (old === to) { piece.revealed = true; return; }
  const occupant = R.pieceAt(game, to);
  delete game.board[old];
  if (occupant) { occupant.pos = old; game.board[old] = occupant.id; }
  piece.pos = to; piece.revealed = true; game.board[to] = piece.id;
}

test('search depends only on the redacted state, never on hidden assignments', async () => {
  const game = R.createGame();
  game.phase = 'battle'; game.turn = 'blue'; game.humanSide = 'red'; game.aiSide = 'blue';
  game.pieces.find(p => p.side === 'red' && p.type === 'commander').revealed = true;
  game.pieces.find(p => p.side === 'blue' && p.type === 'commander').revealed = true;
  const before = R.publicState(game, 'blue');
  const first = await AI.chooseAction(before, { iterations: 24, seed: 9127 });
  for (const [i, p] of game.pieces.filter(p => p.alive && !p.revealed).entries()) {
    p.side = i % 2 ? 'red' : 'blue';
    p.type = Object.keys(R.TYPES)[(i + 5) % Object.keys(R.TYPES).length];
  }
  const after = R.publicState(game, 'blue');
  assert.equal(JSON.stringify(before), JSON.stringify(after));
  const second = await AI.chooseAction(after, { iterations: 24, seed: 9127 });
  assert.equal(JSON.stringify(first), JSON.stringify(second));
  if (first.kind === 'flip') assert.ok(before.hidden.includes(first.pos));
  else assert.ok(R.aiMoves(game, 'blue').some(m => m.from === first.move.from && m.to === first.move.to));
});

test('a safe, known winning capture is chosen before speculative flipping', async () => {
  const game = R.createGame();
  game.phase = 'battle'; game.turn = 'red'; game.humanSide = 'blue'; game.aiSide = 'red';
  const commander = game.pieces.find(p => p.side === 'red' && p.type === 'commander');
  const engineer = game.pieces.find(p => p.side === 'blue' && p.type === 'engineer');
  movePiece(game, commander, '3,0');
  movePiece(game, engineer, '3,1');
  assert.ok(R.aiMoves(game, 'red').some(m => m.from === '3,0' && m.to === '3,1'));
  const choice = await AI.chooseAction(R.publicState(game, 'red'), { iterations: 8, seed: 41 });
  assert.equal(choice.kind, 'move');
  assert.deepEqual(JSON.parse(JSON.stringify(choice.move)), { from: '3,0', to: '3,1' });
});

test('search escapes a publicly visible immediate losing attack', async () => {
  const game = R.createGame();
  game.phase = 'battle'; game.turn = 'red'; game.humanSide = 'blue'; game.aiSide = 'red';
  const general = game.pieces.find(p => p.side === 'red' && p.type === 'general');
  const commander = game.pieces.find(p => p.side === 'blue' && p.type === 'commander');
  movePiece(game, general, '3,1');
  movePiece(game, commander, '3,2');
  assert.ok(R.aiMoves(game, 'blue').some(m => m.from === '3,2' && m.to === '3,1'));
  const choice = await AI.chooseAction(R.publicState(game, 'red'), { iterations: 8, seed: 55 });
  assert.equal(choice.kind, 'move');
  assert.equal(choice.move.from, '3,1');
  assert.notEqual(choice.move.to, '3,1');
});

test('self-play simulation keeps every action legal and board state consistent', async () => {
  for (let gameNo = 0; gameNo < 2; gameNo++) {
    const game = R.createGame();
    let flipNo = 0;
    while (game.phase === 'flip' && flipNo < 80) {
      const hidden = R.stations.filter(pos => {
        const piece = R.pieceAt(game, pos);
        return piece && !piece.revealed;
      });
      assert.ok(hidden.length);
      const pos = hidden[(flipNo * 7 + gameNo * 3) % hidden.length];
      R.reveal(game, pos, game.turn);
      flipNo++;
    }
    assert.equal(game.phase, 'battle');
    for (let ply = 0; ply < 36 && !game.ended; ply++) {
      const side = game.turn;
      const view = R.publicState(game, side);
      const action = await AI.chooseAction(view, { iterations: 8, seed: 3000 + gameNo * 100 + ply });
      assert.ok(action);
      if (action.kind === 'flip') {
        assert.ok(view.hidden.includes(action.pos));
        R.revealBattle(game, action.pos, side);
      } else {
        assert.ok(R.aiMoves(game, side).some(m => m.from === action.move.from && m.to === action.move.to));
        R.move(game, action.move);
      }
      assert.equal(R.assertState(game), true);
    }
  }
});

test('engineer can turn at a rail junction and capture a revealed mine beyond the turn', () => {
  const game = R.createGame();
  game.board = {};
  for (const piece of game.pieces) { piece.alive = false; piece.pos = null; }
  const engineer = game.pieces.find(p => p.side === 'red' && p.type === 'engineer');
  const mine = game.pieces.find(p => p.side === 'blue' && p.type === 'mine');
  Object.assign(engineer, { alive: true, revealed: true, pos: '1,0' });
  Object.assign(mine, { alive: true, revealed: true, pos: '5,4' });
  game.board[engineer.pos] = engineer.id;
  game.board[mine.pos] = mine.id;
  game.turn = 'red';
  assert.ok(R.railEdge('5,3', '5,4'));
  assert.ok(R.legalMoves(game, 'red').some(m => m.from === '1,0' && m.to === '5,4'));
});

test('ordinary pieces cannot turn on railway junctions', () => {
  const game = R.createGame();
  game.board = {};
  for (const piece of game.pieces) { piece.alive = false; piece.pos = null; }
  const commander = game.pieces.find(p => p.side === 'red' && p.type === 'commander');
  const mine = game.pieces.find(p => p.side === 'blue' && p.type === 'mine');
  Object.assign(commander, { alive: true, revealed: true, pos: '1,0' });
  Object.assign(mine, { alive: true, revealed: true, pos: '5,4' });
  game.board[commander.pos] = commander.id;
  game.board[mine.pos] = mine.id;
  game.turn = 'red';
  assert.ok(!R.legalMoves(game, 'red').some(m => m.from === '1,0' && m.to === '5,4'));
});

test('AI prefers revealing a hidden piece over an aimless move when no tactic is urgent', async () => {
  const game = R.createGame();
  game.phase = 'battle'; game.turn = 'red'; game.humanSide = 'blue'; game.aiSide = 'red';
  game.board = {};
  for (const piece of game.pieces) { piece.alive = false; piece.pos = null; piece.revealed = true; }
  const commander = game.pieces.find(p => p.side === 'red' && p.type === 'commander');
  const enemy = game.pieces.find(p => p.side === 'blue' && p.type === 'commander');
  const hidden = game.pieces.find(p => p.side === 'red' && p.type === 'engineer');
  Object.assign(commander, { alive: true, pos: '0,0' });
  Object.assign(enemy, { alive: true, pos: '11,4' });
  Object.assign(hidden, { alive: true, pos: '5,2', revealed: false });
  game.board[commander.pos] = commander.id;
  game.board[enemy.pos] = enemy.id;
  game.board[hidden.pos] = hidden.id;
  const choice = await AI.chooseAction(R.publicState(game, 'red'), { iterations: 8, seed: 777 });
  assert.equal(choice.kind, 'flip');
  assert.ok(choice.reason.includes('先翻开暗棋'));
});

test('a revealed division can enter an empty headquarters along its road connection', () => {
  const game = R.createGame(); game.board = {};
  for (const piece of game.pieces) { piece.alive = false; piece.pos = null; }
  const division = game.pieces.find(p => p.side === 'red' && p.type === 'division');
  Object.assign(division, { alive: true, revealed: true, pos: '1,1' });
  game.board[division.pos] = division.id; game.turn = 'red';
  assert.ok(R.legalMoves(game, 'red').some(m => m.from === '1,1' && m.to === '0,1'));
});


test('AI urgently retreats a threatened valuable piece into an available camp', async () => {
  const game = R.createGame();
  game.phase = 'battle'; game.turn = 'red'; game.humanSide = 'blue'; game.aiSide = 'red';
  game.board = {};
  for (const piece of game.pieces) { piece.alive = false; piece.pos = null; piece.revealed = true; }
  const general = game.pieces.find(p => p.side === 'red' && p.type === 'general');
  const commander = game.pieces.find(p => p.side === 'blue' && p.type === 'commander');
  Object.assign(general, { alive: true, pos: '3,1' });
  Object.assign(commander, { alive: true, pos: '3,0' });
  game.board[general.pos] = general.id;
  game.board[commander.pos] = commander.id;
  const view = R.publicState(game, 'red');
  assert.ok(R.aiMoves(game, 'blue').some(m => m.from === '3,0' && m.to === '3,1'));
  assert.ok(R.aiMoves(game, 'red').some(m => m.from === '3,1' && m.to === '4,1'));
  const choice = await AI.chooseAction(view, { iterations: 8, seed: 20261228 });
  assert.equal(choice.kind, 'move');
  assert.equal(choice.move.from, '3,1');
  assert.ok(R.isCamp(choice.move.to), 'the threatened general must retreat into a camp');
  assert.match(choice.reason, /危险预警.*行营避险/);
});


test('a bomb trade is never mislabeled as a safe surviving capture', async () => {
  const game = R.createGame();
  game.phase = 'battle'; game.turn = 'red'; game.humanSide = 'blue'; game.aiSide = 'red';
  game.board = {};
  for (const piece of game.pieces) { piece.alive = false; piece.pos = null; piece.revealed = true; }
  const bomb = game.pieces.find(p => p.side === 'red' && p.type === 'bomb');
  const commander = game.pieces.find(p => p.side === 'blue' && p.type === 'commander');
  Object.assign(bomb, { alive: true, pos: '3,0' });
  Object.assign(commander, { alive: true, pos: '3,1' });
  game.board[bomb.pos] = bomb.id;
  game.board[commander.pos] = commander.id;
  const choice = await AI.chooseAction(R.publicState(game, 'red'), { iterations: 8, seed: 1717 });
  assert.notEqual(choice?.reason?.includes('这次交战有利且没有已知反击'), true);
});


test('AI avoids moving a piece onto a square where a known stronger enemy can immediately capture it', async () => {
  const game = R.createGame();
  game.phase = 'battle'; game.turn = 'red'; game.humanSide = 'blue'; game.aiSide = 'red';
  game.board = {};
  for (const piece of game.pieces) { piece.alive = false; piece.pos = null; piece.revealed = true; }
  const division = game.pieces.find(p => p.side === 'red' && p.type === 'division');
  const commander = game.pieces.find(p => p.side === 'blue' && p.type === 'commander');
  Object.assign(division, { alive: true, pos: '2,1' });
  Object.assign(commander, { alive: true, pos: '2,3' });
  game.board[division.pos] = division.id;
  game.board[commander.pos] = commander.id;
  const choice = await AI.chooseAction(R.publicState(game, 'red'), { iterations: 24, seed: 9191 });
  assert.equal(choice.kind, 'move');
  assert.notEqual(choice.move.to, '2,2', 'do not step directly into the commander attack');
});


test('AI resigns instead of sacrificing its two trapped pieces when every move loses them immediately', async () => {
  const game = R.createGame();
  game.phase = 'battle'; game.turn = 'red'; game.humanSide = 'blue'; game.aiSide = 'red';
  game.board = {};
  for (const piece of game.pieces) {
    piece.alive = false; piece.pos = null; piece.revealed = true;
  }
  const place = (side, type, pos) => {
    const piece = game.pieces.find(p => p.side === side && p.type === type && !p.alive);
    assert.ok(piece, side + ' ' + type + ' fixture piece');
    Object.assign(piece, {alive:true, pos, revealed:true});
    game.board[pos] = piece.id;
    return piece;
  };
  place('red', 'division', '3,1');
  place('red', 'regiment', '3,3');
  place('blue', 'general', '3,0');
  place('blue', 'commander', '3,2');
  place('blue', 'division', '3,4');
  place('blue', 'division', '2,1');
  place('blue', 'brigade', '4,1');
  place('blue', 'company', '2,3');
  place('blue', 'regiment', '4,3');
  const view = R.publicState(game, 'red');
  const moves = R.aiMoves(game, 'red');
  assert.equal(moves.length, 2, 'both trapped pieces have only losing attacks');
  for (const move of moves) {
    const probe = structuredClone(game);
    const record = R.move(probe, {from:move.from, to:move.to});
    assert.ok(record.removed.some(piece => piece.side === 'red' && piece.pos === move.from),
      move.from + ' -> ' + move.to + ' must be a losing attack');
  }
  const choice = await AI.chooseAction(view, {iterations:24, seed:20261228});
  assert.equal(choice, null, 'AI must concede rather than sacrifice a trapped piece to open space');
});


test('AI can travel along the outer railway from an edge-row corner', () => {
  const game = R.createGame();
  game.phase = 'battle'; game.turn = 'blue'; game.humanSide = 'red'; game.aiSide = 'blue';
  game.board = {};
  for (const p of game.pieces) { p.alive = false; p.pos = null; p.revealed = false; }
  const piece = game.pieces.find(p => p.side === 'blue' && p.type === 'division');
  Object.assign(piece, {alive:true,pos:'0,0',revealed:true});
  game.board['0,0'] = piece.id;
  const moves = R.aiMoves(game, 'blue');
  assert.ok(moves.some(m => m.from === '0,0' && m.to === '1,0'));
  assert.ok(moves.some(m => m.from === '0,0' && m.to === '2,0'));
  assert.equal(R.assertState(game), true);
});


test('AI uses a bomb to remove a high-value known enemy when it is the only capture', async () => {
  const game = R.createGame();
  game.phase = 'battle'; game.turn = 'red'; game.humanSide = 'blue'; game.aiSide = 'red';
  game.board = {};
  for (const p of game.pieces) { p.alive = false; p.pos = null; p.revealed = true; }
  const bomb = game.pieces.find(p => p.side === 'red' && p.type === 'bomb');
  const commander = game.pieces.find(p => p.side === 'blue' && p.type === 'commander');
  Object.assign(bomb, { alive: true, pos: '3,0' });
  Object.assign(commander, { alive: true, pos: '3,1' });
  game.board[bomb.pos] = bomb.id;
  game.board[commander.pos] = commander.id;
  const choice = await AI.chooseAction(R.publicState(game, 'red'), { iterations: 8, seed: 1717 });
  assert.equal(choice?.kind, 'move');
  assert.deepEqual(JSON.parse(JSON.stringify(choice.move)), { from: '3,0', to: '3,1' });
});

test('AI does not double-count known live pieces in evaluation', async () => {
  const game = R.createGame();
  game.phase = 'battle'; game.turn = 'red'; game.humanSide = 'blue'; game.aiSide = 'red';
  game.board = {};
  for (const p of game.pieces) { p.alive = false; p.pos = null; p.revealed = true; }
  const commander = game.pieces.find(p => p.side === 'red' && p.type === 'commander');
  const enemy = game.pieces.find(p => p.side === 'blue' && p.type === 'commander');
  Object.assign(commander, { alive: true, pos: '0,0' });
  Object.assign(enemy, { alive: true, pos: '11,4' });
  game.board[commander.pos] = commander.id;
  game.board[enemy.pos] = enemy.id;
  const view = R.publicState(game, 'red');
  const first = await AI.chooseAction(view, { iterations: 12, seed: 4242 });
  assert.ok(first);
  assert.equal(JSON.stringify(first), JSON.stringify(await AI.chooseAction(view, { iterations: 12, seed: 4242 })));
});
