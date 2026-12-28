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

test('a non-engineer hitting a mine dies while the mine remains', () => {
  const s = fixture();
  position(s, 'red', 'commander', '3,0');
  const mine = position(s, 'blue', 'mine', '3,1');
  const record = R.move(s, {from:'3,0',to:'3,1'});
  assert.equal(record.result, '触雷阵亡');
  assert.equal(record.removed.length, 1);
  assert.equal(mine.alive, true);
  assert.equal(mine.pos, '3,1');
  assert.equal(R.pieceAt(s, '3,1').id, mine.id);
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

test('railway can reach the outer headquarters-row road in both directions', () => {
  for (const [rail, hq] of [['1,0','0,0'],['1,4','0,4'],['10,0','11,0'],['10,4','11,4']]) {
    const s = fixture();
    position(s, 'red', 'division', rail);
    const [r,c] = R.parse(rail);
    const toward = R.key(r,c===0?1:3);
    assert.ok(R.legalMoves(s, 'red').some(m => m.from === rail && m.to === toward), rail+' travels along railway');
    const t = fixture();
    position(t, 'red', 'division', hq);
    const row = r===1?0:11;
    const hqEntry = row+','+(c===0?1:3);
    assert.ok(R.legalMoves(t, 'red').some(m => m.from === hq && m.to === hqEntry), hq+' connects along HQ row');
  }
});

test('outer railway connects the top and bottom rows to the adjacent rows in both directions', () => {
  const links = [['0,0','1,0'],['0,4','1,4'],['11,0','10,0'],['11,4','10,4']];
  for (const [edge, inner] of links) {
    assert.equal(R.railEdge(edge, inner), true, edge+' rail connects to '+inner);
    assert.equal(R.railEdge(inner, edge), true, inner+' rail connects to '+edge);
    const outward = fixture();
    position(outward, 'red', 'division', edge);
    assert.ok(R.legalMoves(outward, 'red').some(m => m.from === edge && m.to === inner), edge+' can move inward');
    const inward = fixture();
    position(inward, 'red', 'division', inner);
    assert.ok(R.legalMoves(inward, 'red').some(m => m.from === inner && m.to === edge), inner+' can move outward');
  }
});

test('outer railway edge rows allow capture and escape through the first/last row', () => {
  const s = fixture();
  position(s, 'red', 'commander', '0,0');
  position(s, 'blue', 'company', '1,0');
  assert.ok(R.legalMoves(s, 'red').some(m => m.from === '0,0' && m.to === '1,0'), 'top-row piece can capture on row 1');
  const t = fixture();
  position(t, 'red', 'division', '1,4');
  position(t, 'blue', 'commander', '0,4');
  assert.ok(R.legalMoves(t, 'red').some(m => m.from === '1,4' && m.to === '0,4'), 'piece can attack from row 1 into top row');
  const u = fixture();
  position(u, 'red', 'division', '11,0');
  position(u, 'blue', 'company', '10,0');
  assert.ok(R.legalMoves(u, 'red').some(m => m.from === '11,0' && m.to === '10,0'), 'bottom-row piece can capture on row 10');
  const v = fixture();
  position(v, 'red', 'division', '10,4');
  position(v, 'blue', 'commander', '11,4');
  assert.ok(R.legalMoves(v, 'red').some(m => m.from === '10,4' && m.to === '11,4'), 'piece can attack from row 10 into bottom row');
});

test('every column on the top and bottom rows connects to its adjacent row', () => {
  for (const [edgeRow, innerRow] of [[0,1],[11,10]]) {
    for (let c=0;c<5;c++) {
      const edge=edgeRow+','+c, inner=innerRow+','+c;
      const s=fixture();
      position(s,'red','division',edge);
      assert.ok(R.legalMoves(s,'red').some(m=>m.from===edge&&m.to===inner),edge+' connects inward to '+inner);
      const t=fixture();
      position(t,'red','division',inner);
      assert.ok(R.legalMoves(t,'red').some(m=>m.from===inner&&m.to===edge),inner+' connects outward to '+edge);
    }
  }
});
