(() => {
  function getApi() {
    const host = window.miniapp;
    if (!host) throw new Error("围棋助手接口尚未就绪，请稍后点击「换一道」重试。");
    return host;
  }
  const $ = (id) => document.getElementById(id);
  const state = { current: null, busy: false, imported: 0, seen: new Set(), selectedVariation: 0, selectedStep: 0, boardRender: 0 };

  function status(message, error = false) {
    $("status").textContent = message;
    $("status").classList.toggle("error", error);
  }
  function sgfEscape(value) {
    return String(value ?? "").replace(/\\/g, "\\\\").replace(/\]/g, "\\]");
  }
  function toCoord(move) {
    if (move.kind === "pass") return "";
    return String.fromCharCode(97 + move.x, 97 + move.y);
  }
  function formatMoves(moves) {
    return moves.map((move, index) => {
      const color = move.color === "black" ? "黑" : "白";
      return move.kind === "pass" ? color + " pass" : color + toCoord(move);
    }).join(" → ");
  }
  function groupAt(stones, x, y, color, size) {
    const key = (a,b) => a + "," + b;
    const byPoint = new Map(stones.map(stone => [key(stone.x,stone.y),stone]));
    const group = [], visited = new Set(), stack = [{x,y}];
    let liberty = false;
    while (stack.length) {
      const point = stack.pop(), id = key(point.x,point.y);
      if (visited.has(id)) continue;
      visited.add(id);
      const stone = byPoint.get(id);
      if (!stone) { liberty = true; continue; }
      if (stone.color !== color) continue;
      group.push(stone);
      for (const [nx,ny] of [[point.x-1,point.y],[point.x+1,point.y],[point.x,point.y-1],[point.x,point.y+1]]) {
        if (nx>=0&&ny>=0&&nx<size&&ny<size&&!visited.has(key(nx,ny))) stack.push({x:nx,y:ny});
      }
    }
    return {group,liberty};
  }
  function positionAt(item, variation, step) {
    const stones = item.stones.map(stone => ({...stone}));
    let last = null;
    for (const move of variation.moves.slice(0,step)) {
      if (move.kind !== "play") continue;
      const key = (x,y) => x + "," + y;
      const map = new Map(stones.map(stone => [key(stone.x,stone.y),stone]));
      if (map.has(key(move.x,move.y))) continue;
      stones.push({x:move.x,y:move.y,color:move.color});
      const opponent = move.color === "black" ? "white" : "black";
      const remove = new Set();
      for (const [x,y] of [[move.x-1,move.y],[move.x+1,move.y],[move.x,move.y-1],[move.x,move.y+1]]) {
        if (x<0||y<0||x>=item.boardSize||y>=item.boardSize) continue;
        if (map.get(key(x,y))?.color !== opponent) continue;
        const result = groupAt(stones,x,y,opponent,item.boardSize);
        if (!result.liberty) result.group.forEach(stone=>remove.add(key(stone.x,stone.y)));
      }
      if (remove.size) for(let i=stones.length-1;i>=0;i--) if(remove.has(key(stones[i].x,stones[i].y))) stones.splice(i,1);
      last = move;
    }
    return {boardSize:item.boardSize,stones,last};
  }
  async function showStep() {
    const item = state.current;
    if (!item) return;
    const variation = item.variations[state.selectedVariation];
    const step = state.selectedStep;
    const position = positionAt(item,variation,step);
    const request = ++state.boardRender;
    $("step-count").textContent = "第 " + step + " / " + variation.moves.length + " 手";
    $("step-prev").disabled = step === 0;
    $("step-next").disabled = step >= variation.moves.length;
    $("variation-detail").textContent = step === 0 ? "初始局面" : formatMoves([variation.moves[step-1]]);
    $("last-move").hidden = !position.last;
    if (position.last) {
      const size = item.boardSize;
      $("last-move").style.left = ((position.last.x + 1) / (size + 1) * 100) + "%";
      $("last-move").style.top = ((position.last.y + 1) / (size + 1) * 100) + "%";
    }
    $("board").alt = step === 0 ? "原题初始棋盘" : "原题变化第 " + step + " 手";
    try {
      const image = await getApi().puzzle.render(position);
      if (request === state.boardRender) $("board").src = image;
    } catch (error) {
      if (request === state.boardRender) status(error instanceof Error ? error.message : String(error), true);
    }
  }
  function render(item) {
    state.current = item;
    state.selectedVariation = 0;
    state.selectedStep = 0;
    $("problem").hidden = false;
    $("empty").hidden = true;
    $("difficulty").textContent = item.difficulty || "难度未标注";
    $("tags").textContent = item.puzzleType || "题型未标注";
    $("source-date").textContent = item.date || "";
    $("problem-title").textContent = item.title || "围棋题库原题";
    $("problem-subtitle").textContent = item.variations.length + " 条原题变化；可逐手查看棋盘。";
    $("board").src = item.imageDataUrl;
    $("source-reference").textContent = item.sourceReference;
    const container = $("variations");
    container.replaceChildren();
    item.variations.forEach((variation, index) => {
      const button = document.createElement("button");
      button.type = "button";
      button.className = "variation-choice" + (index === 0 ? " active" : "");
      const role = { correct: "正解", incorrect: "失败", alternative: "变化", unknown: "未标注" }[variation.role] || "未标注";
      button.textContent = "变化 " + (index + 1) + " · " + role;
      button.addEventListener("click", () => {
        state.selectedVariation = index;
        state.selectedStep = 0;
        container.querySelectorAll("button").forEach((node, i) => node.classList.toggle("active", i === index));
        void showStep();
      });
      container.append(button);
    });
    void showStep();
  }
  async function nextPuzzle() {
    if (state.busy) return;
    state.busy = true;
    $("refresh").disabled = $("skip").disabled = $("import").disabled = true;
    $("refresh").textContent = "正在抽题…";
    $("problem").hidden = true;
    status("按钮已触发，正在通过宿主接口请求围棋助手题库…");
    try {
      let item = null;
      for (let attempt = 0; attempt < 8; attempt++) {
        const candidate = await getApi().puzzle.random({
          type: $("type-filter").value,
          difficulty: $("difficulty-filter").value
        });
        if (!candidate || !candidate.problemId || !candidate.imageDataUrl ||
            !Array.isArray(candidate.variations) || !candidate.variations.some(v => v.moves?.some(m => m.kind === "play"))) continue;
        if (state.seen.has(candidate.problemId)) continue;
        item = candidate;
        break;
      }
      if (!item) throw new Error("连续抽取到已看过或不完整的题目，本次停止请求；请稍后再换题。");
      state.seen.add(item.problemId);
      render(item);
      status("已加载原题。切换变化并逐手检查棋盘，再决定是否收录。");
    } catch (error) {
      $("empty").hidden = false;
      status(error instanceof Error ? error.message : String(error), true);
    } finally {
      state.busy = false;
      $("refresh").disabled = $("skip").disabled = $("import").disabled = false;
      $("refresh").textContent = "出题";
    }
  }
  function buildRecord(item) {
    const sourceCorrect = item.variations.find(v => v.role === "correct" && v.moves.some(m => m.kind === "play"));
    const chosen = sourceCorrect || item.variations.find(v => v.moves.some(m => m.kind === "play"));
    if (!chosen) throw new Error("来源题没有可用着法，不能导入。");
    const answerMoves = chosen.moves.filter(m => m.kind === "play").map(toCoord);
    const setup = item.stones.map(stone => (stone.color === "black" ? "AB" : "AW") + "[" +
      String.fromCharCode(97 + stone.x, 97 + stone.y) + "]");
    const branches = item.variations.map((variation) => {
      const role = { correct: "正解图", incorrect: "失败图", alternative: "变化图", unknown: "来源未标注性质" }[variation.role] || "来源未标注性质";
      const moves = variation.moves.map(move => ";" + (move.color === "black" ? "B" : "W") + "[" + toCoord(move) + "]").join("");
      return "(;C[" + sgfEscape(role) + "]" + moves + ")";
    }).join("");
    const sgf = "(;GM[1]FF[4]CA[UTF-8]SZ[" + item.boardSize + "]PL[" +
      (item.nextPlayer === "white" ? "W" : "B") + "]" + setup.join("") + branches + ")";
    const rankNumber = Number.parseInt(String(item.difficulty || "").match(/\d+/)?.[0] || "15", 10);
    const sourceRank = String(item.difficulty || "unknown");
    const safeType = String(item.puzzleType || "unknown").replace(/[^\p{L}\p{N}_-]/gu, "_");
    const sourceId = String(item.problemId).replace(/^wqbot-/, "");
    const problemId = "plm-wqbot-" + sourceId;
    return {
      schemaVersion: 1,
      problemId,
      revision: 1,
      createdAt: new Date().toISOString(),
      difficultyKyu: Math.max(1, Math.min(30, sourceRank.toUpperCase().includes("D") ? 1 : rankNumber)),
      tags: ["imported_from_weiqi_bot", "source_type_" + safeType, "source_rank_" + sourceRank.replace(/[^\w+-]/g, "_")],
      designGoal: "来源题型：" + (item.puzzleType || "未标注") + "；原题：" + (item.title || item.problemId) + "。请重新核验棋盘事实、正解与全部变化。",
      sgf,
      answer: {
        moves: answerMoves.length ? answerMoves : ["pass"],
        explanation: sourceCorrect
          ? "保留来源题库标注的正解分支；尚未在 PLM 中独立完成规则验证与教师审核。"
          : "来源未明确标注正解；暂以首条变化保存供复核，不代表标准答案，也不得作为训练标签。"
      },
      variations: item.variations.map((variation, index) => ({
        id: variation.id || "source-variation-" + (index + 1),
        purpose: variation.role,
        moves: variation.moves.map(toCoord).filter(Boolean)
      })),
      validation: { status: "pending", checks: [] },
      teacherReview: { status: "pending", findings: ["来源题目已导入，必须重新进行独立教师审核。"], verifiedTags: [] },
      humanReview: { events: [] },
      source: {
        provider: "weiqi-bot-builtin-library",
        reference: item.sourceReference,
        sourceProblemId: item.problemId,
        title: item.title,
        puzzleType: item.puzzleType,
        difficulty: sourceRank,
        date: item.date,
        importedAt: new Date().toISOString(),
        answerRole: sourceCorrect ? "correct" : "unmarked"
      }
    };
  }
  async function importCurrent() {
    const item = state.current;
    if (!item || state.busy) return;
    state.busy = true;
    $("import").disabled = $("skip").disabled = $("refresh").disabled = true;
    status("正在写入 PLM 候选题库…");
    try {
      const github = await getApi().github.status();
      if (!github.enabled) throw new Error("请先在围棋助手中启用 GitHub 插件并配置凭证。");
      const directory = await getApi().github.listDirectory("problems");
      const indexEntry = directory.find(entry => entry.type === "file" && entry.name === "index.json");
      if (!indexEntry?.sha) throw new Error("无法读取题库索引版本，已停止写入。");
      const index = JSON.parse(await getApi().github.readFile("problems/index.json"));
      const record = buildRecord(item);
      const existing = index.problems.find(entry => entry.problemId === record.problemId ||
        entry.sourceReference === item.sourceReference);
      if (existing) throw new Error("这道来源题已经收录过，已阻止重复导入。");
      const path = "problems/" + record.problemId + "/v1.json";
      await getApi().github.writeFile(path, JSON.stringify(record, null, 2) + "\n");
      index.problems.push({
        problemId: record.problemId,
        revision: 1,
        path,
        humanReviewDecision: "pending",
        sourceReference: item.sourceReference
      });
      index.updatedAt = new Date().toISOString();
      await getApi().github.writeFile("problems/index.json", JSON.stringify(index, null, 2) + "\n", indexEntry.sha);
      state.imported++;
      $("imported-count").textContent = String(state.imported);
      status("已收录为待验证候选题；未自动通过审核，也未进入训练集。");
      state.current = null;
      state.busy = false;
      await nextPuzzle();
    } catch (error) {
      status(error instanceof Error ? error.message : String(error), true);
    } finally {
      state.busy = false;
      $("import").disabled = $("skip").disabled = $("refresh").disabled = false;
    }
  }
  $("refresh").onclick = () => {
    $("filters").hidden = true;
    $("filter-toggle").setAttribute("aria-expanded", "false");
    void nextPuzzle();
  };
  $("filter-toggle").onclick = () => {
    const opening = $("filters").hidden;
    $("filters").hidden = !opening;
    $("filter-toggle").setAttribute("aria-expanded", String(opening));
  };
  $("step-prev").onclick = () => { if (state.selectedStep > 0) { state.selectedStep--; void showStep(); } };
  $("step-next").onclick = () => {
    const variation = state.current?.variations[state.selectedVariation];
    if (variation && state.selectedStep < variation.moves.length) { state.selectedStep++; void showStep(); }
  };
  $("type-filter").addEventListener("change", () => { state.seen.clear(); });
  $("difficulty-filter").addEventListener("change", () => { state.seen.clear(); });
  $("skip").onclick = () => { void nextPuzzle(); };
  $("import").onclick = () => { void importCurrent(); };
  status("选择题型和难度后，点击「换一道」抽取符合条件的来源原题。");
})();
