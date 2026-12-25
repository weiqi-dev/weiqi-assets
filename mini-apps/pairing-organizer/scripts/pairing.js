(() => {
  'use strict';
  const WIN_POINTS = 2;
  const BYE_POINTS = 2;

  function shuffle(items) {
    const result = [...items];
    for (let i = result.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [result[i], result[j]] = [result[j], result[i]];
    }
    return result;
  }

  function colorChoice(a, b) {
    const aDiff = Number(a.black || 0) - Number(a.white || 0);
    const bDiff = Number(b.black || 0) - Number(b.white || 0);
    const options = [
      { black: a, white: b, cost: Math.abs(aDiff + 1) + Math.abs(bDiff - 1) },
      { black: b, white: a, cost: Math.abs(bDiff + 1) + Math.abs(aDiff - 1) }
    ];
    for (const option of options) {
      if (option.black.lastColor === 'B') option.cost += 2;
      if (option.white.lastColor === 'W') option.cost += 2;
    }
    if (options[0].cost === options[1].cost) return options[Math.floor(Math.random() * 2)];
    return options[0].cost < options[1].cost ? options[0] : options[1];
  }

  function pairCost(a, b, history) {
    const previous = history.some(match =>
      (match.blackId === a.id && match.whiteId === b.id) ||
      (match.blackId === b.id && match.whiteId === a.id));
    const color = colorChoice(a, b);
    return {
      ...color,
      cost: Math.abs(Number(a.points || 0) - Number(b.points || 0)) * 1000 +
        (previous ? 100000 : 0) + color.cost * 10
    };
  }

  function exactPairs(players, history) {
    const memo = new Map();
    function solve(mask) {
      if (!mask) return { cost: 0, pairs: [] };
      if (memo.has(mask)) return memo.get(mask);
      let first = 0;
      while (!(mask & (1 << first))) first++;
      const rest = mask & ~(1 << first);
      let best = { cost: Infinity, pairs: [] };
      for (let j = first + 1; j < players.length; j++) {
        if (!(rest & (1 << j))) continue;
        const next = solve(rest & ~(1 << j));
        const choice = pairCost(players[first], players[j], history);
        const total = choice.cost + next.cost;
        if (total < best.cost) best = {
          cost: total,
          pairs: [{ blackId: choice.black.id, whiteId: choice.white.id }, ...next.pairs]
        };
      }
      memo.set(mask, best);
      return best;
    }
    return solve((1 << players.length) - 1).pairs;
  }

  function greedyPairs(players, history) {
    const remaining = [...players];
    const pairs = [];
    while (remaining.length > 1) {
      const a = remaining.shift();
      let bestIndex = 0;
      let best;
      for (let i = 0; i < remaining.length; i++) {
        const candidate = pairCost(a, remaining[i], history);
        if (!best || candidate.cost < best.cost) {
          best = candidate;
          bestIndex = i;
        }
      }
      pairs.push({ blackId: best.black.id, whiteId: best.white.id });
      remaining.splice(bestIndex, 1);
    }
    return pairs;
  }

  function generate(players, rounds, roundNumber) {
    const eligible = players.filter(player => player.status !== 'withdrawn' &&
      !(player.withdrawFromRound && player.withdrawFromRound <= roundNumber) &&
      !(player.absentRounds || []).includes(roundNumber));
    if (eligible.length < 2) throw new Error('参与本轮编排的选手不足 2 人。');
    const history = rounds.flatMap(round => round.matches || []);
    let bye = null;
    const pool = [...eligible];
    if (pool.length % 2) {
      if (roundNumber === 1) {
        const index = Math.floor(Math.random() * pool.length);
        bye = pool.splice(index, 1)[0];
      } else {
        pool.sort((a, b) => Number(a.points || 0) - Number(b.points || 0) ||
          Number(a.byeCount || 0) - Number(b.byeCount || 0) ||
          Number(b.seed || 0) - Number(a.seed || 0));
        bye = pool.shift();
      }
    }

    let pairs;
    if (roundNumber === 1) {
      const shuffled = shuffle(pool);
      pairs = [];
      for (let i = 0; i < shuffled.length; i += 2) {
        const a = shuffled[i], b = shuffled[i + 1];
        pairs.push(Math.random() < 0.5
          ? { blackId: a.id, whiteId: b.id }
          : { blackId: b.id, whiteId: a.id });
      }
    } else {
      const ordered = [...pool].sort((a, b) => Number(b.points || 0) - Number(a.points || 0));
      pairs = ordered.length <= 20
        ? exactPairs(ordered, history)
        : greedyPairs(ordered, history);
    }
    return {
      number: roundNumber,
      status: 'playing',
      byePlayerId: bye ? bye.id : null,
      byePoints: bye ? BYE_POINTS : 0,
      matches: pairs.map((pair, index) => ({
        id: crypto.randomUUID(), table: index + 1, ...pair, result: null
      }))
    };
  }

  function recalculate(players, rounds) {
    const stats = new Map(players.map(player => [player.id, {
      points: 0, wins: 0, losses: 0, byes: 0, black: 0, white: 0, lastColor: null
    }]));
    for (const round of rounds) {
      if (round.byePlayerId && stats.has(round.byePlayerId)) {
        const item = stats.get(round.byePlayerId);
        item.points += BYE_POINTS;
        item.byes += 1;
      }
      for (const match of round.matches || []) {
        const black = stats.get(match.blackId), white = stats.get(match.whiteId);
        if (!black || !white) continue;
        black.black += 1; black.lastColor = 'B';
        white.white += 1; white.lastColor = 'W';
        if (match.result === 'B') {
          black.points += WIN_POINTS; black.wins += 1; white.losses += 1;
        } else if (match.result === 'W') {
          white.points += WIN_POINTS; white.wins += 1; black.losses += 1;
        }
      }
    }
    return players.map(player => ({ ...player, ...stats.get(player.id) }));
  }

  window.Pairing = Object.freeze({ generate, recalculate, WIN_POINTS, BYE_POINTS });
})();