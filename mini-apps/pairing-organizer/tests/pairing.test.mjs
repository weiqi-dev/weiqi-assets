import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import { randomUUID } from 'node:crypto';

const source = readFileSync(new URL('../scripts/pairing.js', import.meta.url), 'utf8');
const window = {};
runInNewContext(source, { window, crypto: { randomUUID } });
const Pairing = window.Pairing;
const players = count => Array.from({ length: count }, (_, index) => ({
  id: 'p' + (index + 1), name: '选手' + (index + 1), seed: index + 1,
  status: 'active', absentRounds: [], points: 0, byeCount: 0,
  black: 0, white: 0, lastColor: null
}));

test('单数人数首轮产生一名轮空，轮空得 2 分', () => {
  const entrants = players(5);
  const round = Pairing.generate(entrants, [], 1);
  assert.equal(round.matches.length, 2);
  assert.ok(round.byePlayerId);
  const standings = Pairing.recalculate(entrants, [round]);
  assert.equal(standings.find(item => item.id === round.byePlayerId).points, 2);
  assert.equal(standings.find(item => item.id === round.byePlayerId).byes, 1);
});

test('胜方得 2 分，负方得 0 分', () => {
  const entrants = players(2);
  const round = Pairing.generate(entrants, [], 1);
  round.matches[0].result = 'B';
  const standings = Pairing.recalculate(entrants, [round]);
  const black = standings.find(item => item.id === round.matches[0].blackId);
  const white = standings.find(item => item.id === round.matches[0].whiteId);
  assert.equal(black.points, 2);
  assert.equal(black.wins, 1);
  assert.equal(white.points, 0);
  assert.equal(white.losses, 1);
});

test('后续轮次在存在可行方案时避免重复对阵', () => {
  const entrants = players(8);
  const first = Pairing.generate(entrants, [], 1);
  first.matches.forEach(match => { match.result = 'B'; });
  const calculated = Pairing.recalculate(entrants, [first]).map(item => ({ ...item, byeCount: item.byes }));
  const second = Pairing.generate(calculated, [first], 2);
  const previous = new Set(first.matches.map(match => [match.blackId, match.whiteId].sort().join(':')));
  for (const match of second.matches) {
    assert.ok(!previous.has([match.blackId, match.whiteId].sort().join(':')));
  }
});

test('重复轮空时优先安排此前没有轮空的选手', () => {
  const entrants = players(5);
  const first = Pairing.generate(entrants, [], 1);
  first.matches.forEach(match => { match.result = 'B'; });
  const calculated = Pairing.recalculate(entrants, [first]).map(item => ({ ...item, byeCount: item.byes, points: 0 }));
  const second = Pairing.generate(calculated, [first], 2);
  assert.notEqual(second.byePlayerId, first.byePlayerId);
});

test('缺席和退赛选手不进入指定轮次编排', () => {
  const entrants = players(6);
  entrants[0].absentRounds = [2];
  entrants[1].withdrawFromRound = 2;
  const round = Pairing.generate(entrants, [], 2);
  const involved = new Set(round.matches.flatMap(match => [match.blackId, match.whiteId]));
  if (round.byePlayerId) involved.add(round.byePlayerId);
  assert.equal(involved.has('p1'), false);
  assert.equal(involved.has('p2'), false);
  assert.equal(involved.size, 4);
});
