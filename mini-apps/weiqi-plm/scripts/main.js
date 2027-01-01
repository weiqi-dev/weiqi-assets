(() => {
  function getApi() {
    const host = window.miniapp;
    if (!host) throw new Error("围棋助手接口尚未就绪，请稍后点击「换一道」重试。");
    return host;
  }
  const $ = (id) => document.getElementById(id);
  const state = { current: null, busy: false, imported: 0, seen: new Set(), selectedVariation: 0 };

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
  function render(item) {
    state.current = item;
    state.selectedVariation = 0;
    $("problem").hidden = false;
    $("empty").hidden = true;
    $("difficulty").textContent = item.difficulty || "难度未标注";
    $("tags").textContent = item.puzzleType || "题型未标注";
    $("source-date").textContent = item.date || "";
    $("problem-title").textContent = item.title || "围棋题库原题";
    $("problem-subtitle").textContent = item.variations.length + " 条原题变化；收录后仍处于待验证、待教师审核状态。";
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
        container.querySelectorAll("button").forEach((node, i) => node.classList.toggle("active", i === index));
        $("variation-detail").textContent = formatMoves(variation.moves);
      });
      container.append(button);
    });
    $("variation-detail").textContent = item.variations.length ? formatMoves(item.variations[0].moves) : "来源没有提供可解析的变化。";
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
      status("已加载来源原题。确认后可收录；不会自动进入训练集。");
    } catch (error) {
      $("empty").hidden = false;
      status(error instanceof Error ? error.message : String(error), true);
    } finally {
      state.busy = false;
      $("refresh").disabled = $("skip").disabled = $("import").disabled = false;
      $("refresh").textContent = "换一道";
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
  $("refresh").onclick = () => { void nextPuzzle(); };
  $("type-filter").addEventListener("change", () => { state.seen.clear(); });
  $("difficulty-filter").addEventListener("change", () => { state.seen.clear(); });
  $("skip").onclick = () => { void nextPuzzle(); };
  $("import").onclick = () => { void importCurrent(); };
  status("选择题型和难度后，点击「换一道」抽取符合条件的来源原题。");
})();
