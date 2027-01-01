(() => {
  const api = window.miniapp;
  const $ = (id) => document.getElementById(id);
  const state = { queue: [], index: 0, frames: [], frame: 0, busy: false, cache: new Map(), currentProblem: null };

  function setStatus(message, error = false) {
    const node = $("status");
    node.textContent = message;
    node.classList.toggle("error", error);
  }

  function readSgfValue(source, index) {
    let value = "";
    let i = index + 1;
    while (i < source.length) {
      const char = source[i++];
      if (char === "]") break;
      if (char === "\\") {
        if (i < source.length) value += source[i++];
      } else value += char;
    }
    return { value, next: i };
  }

  function parseSgf(source) {
    let i = 0;
    function skip() { while (/\s/.test(source[i] || "")) i++; }
    function parseNode() {
      i++;
      const properties = {};
      while (i < source.length) {
        skip();
        const match = /^[A-Z]+/.exec(source.slice(i));
        if (!match) break;
        const key = match[0];
        i += key.length;
        skip();
        const values = [];
        while (source[i] === "[") {
          const parsed = readSgfValue(source, i);
          values.push(parsed.value);
          i = parsed.next;
          skip();
        }
        if (values.length) properties[key] = values;
      }
      return properties;
    }
    function parseTree() {
      skip();
      if (source[i] !== "(") throw new Error("SGF 变化结构无效");
      i++;
      const sequence = [];
      skip();
      while (source[i] === ";") sequence.push(parseNode());
      const children = [];
      skip();
      while (source[i] === "(") {
        children.push(parseTree());
        skip();
      }
      if (source[i] === ")") i++;
      return { sequence, children };
    }
    const tree = parseTree();
    const nodes = [...tree.sequence];
    let branch = tree;
    while (branch.children.length) {
      branch = branch.children[0];
      nodes.push(...branch.sequence);
    }
    const root = tree.sequence[0] || {};
    const size = Math.max(2, Math.min(25, Number(root.SZ?.[0] || 19)));
    const setup = [];
    for (const [property, color] of [["AB", "B"], ["AW", "W"]]) {
      for (const value of root[property] || []) {
        const [start, end] = value.split(":");
        const a = coord(start);
        const b = coord(end || start);
        if (!a || !b) continue;
        for (let y = a.y; y <= b.y; y++) {
          for (let x = a.x; x <= b.x; x++) setup.push({ x, y, color });
        }
      }
    }
    const moves = nodes.slice(1).flatMap((node) => {
      const move = node.B?.[0] !== undefined ? { color: "B", value: node.B[0] }
        : node.W?.[0] !== undefined ? { color: "W", value: node.W[0] } : null;
      if (!move || !move.value) return [];
      const point = coord(move.value);
      return point ? [{ ...point, color: move.color }] : [];
    });
    return { size, setup, moves };
  }

  function coord(value) {
    if (typeof value !== "string" || !/^[a-z]{2}$/.test(value)) return null;
    return { x: value.charCodeAt(0) - 97, y: value.charCodeAt(1) - 97 };
  }

  function neighbours(x, y, size) {
    return [[x - 1, y], [x + 1, y], [x, y - 1], [x, y + 1]]
      .filter(([a, b]) => a >= 0 && b >= 0 && a < size && b < size);
  }

  function group(board, x, y, size) {
    const color = board[y][x];
    const stones = [];
    const liberties = new Set();
    const seen = new Set([x + "," + y]);
    const stack = [[x, y]];
    while (stack.length) {
      const [cx, cy] = stack.pop();
      stones.push([cx, cy]);
      for (const [nx, ny] of neighbours(cx, cy, size)) {
        const value = board[ny][nx];
        const key = nx + "," + ny;
        if (value === null) liberties.add(key);
        else if (value === color && !seen.has(key)) {
          seen.add(key);
          stack.push([nx, ny]);
        }
      }
    }
    return { stones, liberties };
  }

  function play(board, move, size) {
    if (move.x < 0 || move.y < 0 || move.x >= size || move.y >= size) return;
    if (board[move.y][move.x] !== null) return;
    board[move.y][move.x] = move.color;
    const enemy = move.color === "B" ? "W" : "B";
    for (const [x, y] of neighbours(move.x, move.y, size)) {
      if (board[y][x] !== enemy) continue;
      const enemyGroup = group(board, x, y, size);
      if (enemyGroup.liberties.size === 0) {
        for (const [gx, gy] of enemyGroup.stones) board[gy][gx] = null;
      }
    }
    const ownGroup = group(board, move.x, move.y, size);
    if (ownGroup.liberties.size === 0) board[move.y][move.x] = null;
  }

  function buildFrames(parsed, moves, startColor) {
    const { size, setup } = parsed;
    const board = Array.from({ length: size }, () => Array(size).fill(null));
    for (const stone of setup) {
      if (stone.x >= 0 && stone.y >= 0 && stone.x < size && stone.y < size) {
        board[stone.y][stone.x] = stone.color;
      }
    }
    const frames = [{ board: board.map((row) => [...row]), last: null }];
    let color = startColor;
    for (const move of moves) {
      const next = board.map((row) => [...row]);
      const normalized = typeof move === "string" ? { ...coord(move), color } : move;
      if (normalized.x !== undefined && normalized.y !== undefined) play(next, normalized, size);
      frames.push({ board: next, last: normalized });
      for (let y = 0; y < size; y++) board[y] = next[y];
      color = color === "B" ? "W" : "B";
    }
    return frames;
  }

  function drawBoard(size, frame) {
    const margin = 22;
    const step = 100 / Math.max(1, size - 1);
    const point = (n) => margin + n * (100 - margin * 2) / Math.max(1, size - 1);
    const lines = [];
    for (let n = 0; n < size; n++) {
      const p = point(n);
      lines.push(`<line x1="${margin}" y1="${p}" x2="${100 - margin}" y2="${p}"/>`);
      lines.push(`<line x1="${p}" y1="${margin}" x2="${p}" y2="${100 - margin}"/>`);
    }
    const star = size === 19 ? [3, 9, 15] : size === 13 ? [3, 6, 9] : size === 9 ? [2, 4, 6] : [];
    const dots = star.flatMap((x) => star.map((y) =>
      `<circle class="star" cx="${point(x)}" cy="${point(y)}" r=".75"/>`)).join("");
    const stones = [];
    frame.board.forEach((row, y) => row.forEach((color, x) => {
      if (!color) return;
      const cx = point(x), cy = point(y);
      stones.push(`<circle class="stone ${color === "B" ? "black" : "white"}" cx="${cx}" cy="${cy}" r="2.35"/>`);
    }));
    const last = frame.last && frame.last.x !== undefined
      ? `<circle class="last" cx="${point(frame.last.x)}" cy="${point(frame.last.y)}" r="1.05"/>` : "";
    $("board").innerHTML = `<svg viewBox="0 0 100 100" role="img" aria-label="${size} 路棋盘"><g class="grid">${lines.join("")}</g>${dots}${stones.join("")}${last}</svg>`;
  }

  function showFrame() {
    const frame = state.frames[state.frame];
    if (!frame) return;
    drawBoard(state.boardSize, frame);
    $("move-count").textContent = `${state.frame} / ${state.frames.length - 1}`;
    $("previous").disabled = state.frame === 0;
    $("next").disabled = state.frame >= state.frames.length - 1;
  }

  function chooseLine(label, moves, startColor) {
    const parsed = state.parsed;
    const mainFrames = buildFrames(parsed, parsed.moves, parsed.moves.length
      ? (parsed.moves[parsed.moves.length - 1].color === "B" ? "W" : "B") : "B");
    const startBoard = mainFrames[mainFrames.length - 1].board;
    let board = startBoard.map((row) => [...row]);
    let color = startColor;
    const frames = [{ board, last: null }];
    for (const move of moves) {
      const point = typeof move === "string" ? coord(move) : move;
      if (!point) continue;
      const next = board.map((row) => [...row]);
      play(next, { ...point, color: typeof move === "object" && move.color ? move.color : color }, parsed.size);
      const playedColor = typeof move === "object" && move.color ? move.color : color;
      frames.push({ board: next, last: { ...point, color: playedColor } });
      board = next;
      color = playedColor === "B" ? "W" : "B";
    }
    state.frames = frames;
    state.frame = 0;
    state.boardSize = parsed.size;
    showFrame();
    document.querySelectorAll(".line-choice").forEach((button) => {
      button.classList.toggle("active", button.textContent === label);
    });
  }

  function renderProblem(item, problem) {
    state.current = item;
    state.currentProblem = problem;
    state.parsed = parseSgf(problem.sgf);
    state.boardSize = state.parsed.size;
    $("difficulty").textContent = `${problem.difficultyKyu}K`;
    $("tags").textContent = (problem.tags || []).join(" · ");
    $("revision").textContent = `v${problem.revision}`;
    $("design-goal").textContent = problem.designGoal;
    $("answer-moves").textContent = (problem.answer.moves || []).join(" → ");
    $("answer-explanation").textContent = problem.answer.explanation;
    $("lines").replaceChildren();

    const mainFrames = buildFrames(state.parsed, state.parsed.moves, "B");
    state.frames = mainFrames;
    state.frame = 0;
    state.boardSize = state.parsed.size;
    showFrame();

    const nextColor = state.parsed.moves.length
      ? (state.parsed.moves[state.parsed.moves.length - 1].color === "B" ? "W" : "B")
      : "B";
    const choices = [
      { label: "原始棋谱", moves: state.parsed.moves, color: "B", main: true },
      { label: "标准答案", moves: problem.answer.moves || [], color: nextColor },
      ...(problem.variations || []).map((variation, index) => ({
        label: `变化 ${index + 1}`,
        moves: variation.moves || [],
        color: nextColor,
        purpose: variation.purpose,
      })),
    ];
    choices.forEach((choice) => {
      const button = document.createElement("button");
      button.type = "button";
      button.className = "line-choice" + (choice.main ? " active" : "");
      button.textContent = choice.label;
      if (choice.purpose) button.title = choice.purpose;
      button.addEventListener("click", () => {
        if (choice.main) {
          state.frames = mainFrames;
          state.frame = 0;
          showFrame();
          document.querySelectorAll(".line-choice").forEach((node) => node.classList.toggle("active", node === button));
        } else {
          chooseLine(choice.label, choice.moves, choice.color);
        }
      });
      $("lines").append(button);
    });
    $("problem").hidden = false;
    $("empty").hidden = true;
    $("queue-position").textContent = `第 ${state.index + 1} 题`;
  }

  async function loadProblem(item) {
    const key = `${item.path}@${item.sha}`;
    if (state.cache.has(key)) return state.cache.get(key);
    const problem = JSON.parse(await api.github.readFile(item.path));
    if (problem.problemId !== item.problemId || problem.revision !== item.revision) throw new Error(`题目索引与详情不一致：${item.path}，请修复索引。`);
    state.cache.set(key, problem);
    while (state.cache.size > 3) state.cache.delete(state.cache.keys().next().value);
    return problem;
  }

  async function showCurrentProblem() {
    const item = state.queue[state.index];
    if (item) renderProblem(item, await loadProblem(item));
  }

  async function loadQueue() {
    if (state.busy) return;
    state.busy = true;
    $("refresh").disabled = true;
    $("retain").disabled = true;
    $("discard").disabled = true;
    try {
      const status = await api.github.status();
      if (!status.enabled) throw new Error("请先在围棋助手中启用 GitHub 插件并配置凭证。");
      const index = JSON.parse(await api.github.readFile("problems/index.json"));
      if (index.schemaVersion !== 1 || !Array.isArray(index.problems)) throw new Error("题目索引格式无效，请修复 problems/index.json。");
      state.queue = index.problems.filter((entry) => entry && typeof entry.path === "string" && /^[a-f0-9]{40}$/i.test(entry.sha || "") && entry.humanReviewDecision == null)
        .sort((a, b) => String(a.problemId).localeCompare(String(b.problemId)));
      state.index = 0;
      state.cache.clear();
      $("queue-count").textContent = String(state.queue.length);
      if (state.queue.length) {
        await showCurrentProblem();
        setStatus("题目索引已加载；详情按需读取。审核结果会直接写回 GitHub。");
      } else {
        $("problem").hidden = true;
        $("empty").hidden = false;
        $("queue-position").textContent = "";
        setStatus("题目库已同步，当前没有待审核题目。");
      }
    } catch (error) {
      $("problem").hidden = true;
      $("empty").hidden = true;
      setStatus(error instanceof Error ? error.message : String(error), true);
    } finally {
      state.busy = false;
      $("refresh").disabled = false;
      $("retain").disabled = false;
      $("discard").disabled = false;
    }
  }

  async function decide(decision) {
    const item = state.queue[state.index];
    const problem = state.currentProblem;
    if (!item || !problem || state.busy) return;
    if (decision === "retained" &&
        (problem.validation?.status !== "passed" || problem.teacherReview?.status !== "approved")) {
      setStatus("该题尚未通过规则验证和教师审核，不能保留。", true);
      return;
    }
    state.busy = true;
    $("retain").disabled = true;
    $("discard").disabled = true;
    setStatus("正在写回审核结果…");
    try {
      if (!problem.humanReview || !Array.isArray(problem.humanReview.events)) {
        problem.humanReview = { events: [] };
      }
      problem.humanReview.events.push({
        decision,
        decidedAt: new Date().toISOString(),
      });
      const result = await api.github.writeFile(item.path, JSON.stringify(problem, null, 2) + "\n", item.sha);
      setStatus(`已写回 GitHub（${result.commitSha.slice(0, 7)}）。`);
      state.cache.delete(`${item.path}@${item.sha}`);
      state.queue.splice(state.index, 1);
      $("queue-count").textContent = String(state.queue.length);
      if (state.queue.length) {
        if (state.index >= state.queue.length) state.index = state.queue.length - 1;
        await showCurrentProblem();
      } else {
        $("problem").hidden = true;
        $("empty").hidden = false;
        $("queue-position").textContent = "";
      }
    } catch (error) {
      setStatus(error instanceof Error ? error.message : String(error), true);
      state.busy = false;
      await loadQueue();
    } finally {
      state.busy = false;
      $("retain").disabled = false;
      $("discard").disabled = false;
    }
  }

  $("refresh").addEventListener("click", loadQueue);
  $("previous").addEventListener("click", () => {
    if (state.frame > 0) { state.frame--; showFrame(); }
  });
  $("next").addEventListener("click", () => {
    if (state.frame < state.frames.length - 1) { state.frame++; showFrame(); }
  });
  $("retain").addEventListener("click", () => decide("retained"));
  $("discard").addEventListener("click", () => decide("discarded"));

  loadQueue();
})();
