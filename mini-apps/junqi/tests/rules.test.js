const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');

const source = fs.readFileSync(require('node:path').join(__dirname, '../scripts/rules.js'), 'utf8');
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
  for (const p of s.pieces) { p.alive = false; p.pos = null; p.revealed = true; }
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
  assert.equal(JSON.stringify(a).includes('engineer'), false);
  assert.equal(JSON.stringify(a).includes('mine'), false);
  assert.equal(JSON.stringify(a).includes('pieceId'), false);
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
  assert.deepEqual(state.knownDead, []);
});
