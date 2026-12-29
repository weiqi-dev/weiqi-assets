import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';

import path from 'node:path';
import { fileURLToPath } from 'node:url';
const __dirname = path.dirname(fileURLToPath(import.meta.url));

const source = fs.readFileSync(path.join(__dirname, '../scripts/rules.js'), 'utf8');
const sandbox = { window: {} };
vm.runInNewContext(source, sandbox);
const R = sandbox.window.JunqiRules;

function position(game, side, type, pos, revealed = true) {
  const p = game.pieces.find(x => x.side === side && x.type === type && !x.alive);
  assert.ok(p, 'fixture piece exists');
  p.alive = true;
  p.pos = pos;
  p.revealed = revealed;
  game.board[pos] = p.id;
  return p;
}

function fixture() {
  const s = R.createGame();
  for (const p of s.pieces) { p.alive = false; p.pos = null; p.revealed = false; }
  s.board = {};
  s.phase = 'battle';
  s.turn = 'red';
  s.humanSide = 'red';
  s.aiSide = 'blue';
  s.ended = false;
  s.winner = null;
  return s;
}

test('publicState hides every unrevealed identity and is invariant to hidden assignments', () => {
  const s = fixture();
  position(s, 'red', 'commander', '1,0');
  position(s, 'red', 'engineer', '5,0', false);
  position(s, 'blue', 'mine', '3,0', false);
  const a = R.publicState(s, 'red');
  const hidden = s.pieces.filter(p => p.alive && !p.revealed);
  hidden[0].side = 'blue'; hidden[0].type = 'bomb';
  hidden[1].side = 'red'; hidden[1].type = 'flag';
  const b = R.publicState(s, 'red');
  assert.deepEqual(JSON.parse(JSON.stringify(a)), JSON.parse(JSON.stringify(b)));
  assert.equal(a.board['3,0'].kind, 'hidden');
  assert.equal(a.board['5,0'].kind, 'hidden');
  assert.deepEqual(Object.keys(a.board['3,0']).sort(), ['kind']);
  assert.deepEqual(Object.keys(a.board['5,0']).sort(), ['kind']);
});

test('hidden pieces block movement and cannot be captured without flipping', () => {
  const s = fixture();
  position(s, 'red', 'commander', '1,0');
  position(s, 'blue', 'engineer', '3,0', false);
  const moves = R.legalMoves(s, 'red');
  assert.equal(moves.some(m => m.to === '3,0'), false);
  assert.equal(moves.some(m => m.to === '4,0'), false);
});

test('remaining hidden counts are derived only from revealed public pieces', () => {
  const s = fixture();
  position(s, 'red', 'commander', '1,0');
  position(s, 'blue', 'engineer', '3,0', false);
  const state = R.publicState(s, 'blue');
  assert.equal(state.remaining.red.commander, 0);
  assert.equal(state.remaining.red.general, 1);
  assert.equal(state.remaining.blue.engineer, 3);
  assert.deepEqual(JSON.parse(JSON.stringify(state.knownDead)), []);
});


test('all four headquarters have a valid two-way road entrance', () => {
  const links = [['1,1','0,1'],['1,3','0,3'],['10,1','11,1'],['10,3','11,3']];
  for (const [from,to] of links) {
    const s = fixture();
    position(s, 'red', 'division', from);
    assert.ok(R.legalMoves(s, 'red').some(m => m.from === from && m.to === to), from+' enters '+to);
    const t = fixture();
    position(t, 'red', 'division', to);
    assert.ok(R.legalMoves(t, 'red').some(m => m.from === to && m.to === from), to+' exits to '+from);
  }
});

test('a piece in a camp cannot be captured', () => {
  const s = fixture();
  position(s, 'red', 'division', '3,0');
  position(s, 'blue', 'company', '4,1');
  assert.equal(R.legalMoves(s, 'red').some(m => m.from === '3,0' && m.to === '4,1'), false);
});

test('bomb attacking a non-flag piece removes both pieces and records both losses', () => {
  const s = fixture();
  position(s, 'red', 'bomb', '3,0');
  position(s, 'blue', 'commander', '3,1');
  const record = R.move(s, {from:'3,0',to:'3,1'});
  assert.equal(record.result, '炸弹同归于尽');
  assert.equal(record.removed.length, 2);
  assert.equal(R.pieceAt(s, '3,0'), null);
  assert.equal(R.pieceAt(s, '3,1'), null);
  assert.equal(R.assertState(s), true);
});

test('a non-engineer cannot attack a revealed mine', () => {
  const s = fixture();
  position(s, 'red', 'commander', '3,0');
  const mine = position(s, 'blue', 'mine', '3,1');
  assert.equal(R.legalMoves(s, 'red').some(m => m.from === '3,0' && m.to === '3,1'), false);
  assert.throws(() => R.move(s, {from:'3,0',to:'3,1'}), /不合法的行棋/);
  assert.equal(mine.alive, true);
  assert.equal(mine.pos, '3,1');
  assert.equal(R.pieceAt(s, '3,1').id, mine.id);
  assert.equal(R.assertState(s), true);
});

test('a bomb can detonate a revealed mine and both are removed', () => {
  const s = fixture();
  position(s, 'red', 'bomb', '3,0');
  const mine = position(s, 'blue', 'mine', '3,1');
  assert.ok(R.legalMoves(s, 'red').some(m => m.from === '3,0' && m.to === '3,1'));
  const record = R.move(s, {from:'3,0',to:'3,1'});
  assert.equal(record.result, '炸弹同归于尽');
  assert.equal(record.removed.length, 2);
  assert.equal(mine.alive, false);
  assert.equal(R.pieceAt(s, '3,0'), null);
  assert.equal(R.pieceAt(s, '3,1'), null);
  assert.equal(R.assertState(s), true);
});

test('an engineer clears a mine and occupies its square', () => {
  const s = fixture();
  position(s, 'red', 'engineer', '3,0');
  const mine = position(s, 'blue', 'mine', '3,1');
  const record = R.move(s, {from:'3,0',to:'3,1'});
  assert.equal(record.result, '工兵排雷成功');
  assert.equal(mine.alive, false);
  assert.equal(R.pieceAt(s, '3,1').type, 'engineer');
  assert.equal(R.assertState(s), true);
});

test('a move is rejected outside battle phase or after game end', () => {
  const s = fixture();
  position(s, 'red', 'division', '3,1');
  s.phase = 'flip';
  assert.throws(() => R.move(s, {from:'3,1',to:'3,2'}), /当前不能行棋/);
  s.phase = 'battle'; s.ended = true;
  assert.throws(() => R.move(s, {from:'3,1',to:'3,2'}), /当前不能行棋/);
});

test('state validation rejects board entries outside the 12 by 5 board', () => {
  const s = fixture();
  s.board['12,0'] = 'ghost';
  assert.throws(() => R.assertState(s), /棋盘位置与棋子记录不一致/);
});


test('top and bottom headquarters rows are connected by roads', () => {
  for (const row of [0, 11]) {
    const s = fixture();
    position(s, 'red', 'division', row+',0');
    const next = row+',1';
    assert.ok(R.legalMoves(s, 'red').some(m => m.from === row+',0' && m.to === next), row+' left edge enters HQ row');
    const t = fixture();
    position(t, 'red', 'division', next);
    assert.ok(R.legalMoves(t, 'red').some(m => m.from === next && m.to === row+',0'), row+' HQ row exits to left edge');
    const u = fixture();
    position(u, 'red', 'division', row+',4');
    assert.ok(R.legalMoves(u, 'red').some(m => m.from === row+',4' && m.to === row+',3'), row+' right edge enters HQ row');
  }
});

test('outer vertical railway reaches all edge-row corner stations', () => {
  for (const [outer, inner, far] of [['0,0','1,0','2,0'],['0,4','1,4','2,4'],['11,0','10,0','9,0'],['11,4','10,4','9,4']]) {
    assert.equal(R.railEdge(outer, inner), true, outer+' is connected by railway to '+inner);
    assert.equal(R.railEdge(inner, outer), true, inner+' has railway extension to '+outer);
    const s = fixture();
    position(s, 'red', 'division', outer);
    const moves = R.legalMoves(s, 'red');
    assert.ok(moves.some(m => m.from === outer && m.to === inner),
      'ordinary edge-row piece enters the outer railway');
    assert.ok(moves.some(m => m.from === outer && m.to === far),
      'ordinary edge-row piece travels along the outer railway');
  }
  for (const [hq, station] of [['0,1','1,1'],['0,3','1,3'],['11,1','10,1'],['11,3','10,3']]) {
    const s = fixture();
    position(s, 'red', 'division', hq);
    assert.ok(R.legalMoves(s, 'red').some(m => m.from === hq && m.to === station),
      'headquarters exits by its actual road connection');
  }
});

test('ordinary pieces may travel along a continuous outer railway but cannot jump occupied stations', () => {
  const s = fixture();
  position(s, 'red', 'division', '1,0');
  assert.ok(R.legalMoves(s, 'red').some(m => m.from === '1,0' && m.to === '3,0'),
    'empty intermediate rail stations may be passed on a straight railway');
  const blocked = fixture();
  position(blocked, 'red', 'division', '1,0');
  position(blocked, 'blue', 'company', '2,0');
  assert.equal(R.legalMoves(blocked, 'red').some(m => m.from === '1,0' && m.to === '3,0'), false,
    'an occupied second-row station blocks movement to the third row');
});
