(() => {
  const G = window.GoTheory;

  G.requestBatch = async () => {
    if (G.busy) return;
    G.busy = true;
    const batchSize = G.BATCH_SIZE;
    G.phase = 'loading';
    G.render();
    G.showLoading('正在请 LLM 生成下一批围棋理论知识点……');
    try {
      const prompt = [
        '请生成一批适合自学的围棋理论知识点，严格只输出 JSON，不要 Markdown。',
        '返回结构：{"items":[{"title":"知识点标题","content":"理论讲解，准确、完整、适合初学者阅读","keyPoints":["要点一","要点二"],"quiz":{"type":"choice","question":"题目","options":["选项A","选项B","选项C"],"answer":"标准答案","explanation":"答案解析"}}]}',
        '本批次生成 ' + batchSize + ' 个知识点。每个知识点讲解约 120-180 个汉字，并配一道选择题。每题提供 3-4 个清晰、互不重复且有迷惑性的选项，answer 必须与其中一个选项完全一致。',
        '主题限定围棋理论：规则、术语、棋理、布局、中盘、死活的文字原理、官子、形势判断、对局礼仪与学习方法。只讲理论，不要棋谱、坐标、图表、棋盘、图形、图片或 SVG，不要用图形符号描述棋形。',
        '讲解必须自洽，不编造规则；题目只考当前知识点，答案和解析准确。知识点可以与以前重复，也可以换角度复习。',
        '本地已学过的知识点标题（仅供避免连续重复，可仍在后续批次复习）：' + G.state.learned.slice(-30).map(x => x.title).join('、'),
        '待学知识点：' + G.state.queue.map(x => x.title).join('、'),
        '只返回 JSON 对象，items 数组必须恰好包含 ' + batchSize + ' 项。'
      ].join('\n');
      const raw = await window.miniapp.llm.chat([{ role: 'user', content: prompt }]);
      const data = G.parseJson(raw);
      if (!Array.isArray(data.items)) throw new Error('LLM 未返回 items 数组');
      const batchNo = G.state.nextBatch++;
      G.activeBatchSize = batchSize;
      const items = data.items.map((item, index) => G.normalizeItem(item, batchNo, index)).filter(Boolean);
      if (items.length !== batchSize) throw new Error('本批知识点格式不完整，请重试获取完整的一批');
      G.state.queue.push(...items);
      await G.save();
      G.phase = 'lesson';
      G.selected = '';
      G.checked = false;
    } catch (error) {
      G.phase = 'error';
      G.state.lastError = error instanceof Error ? error.message : String(error);
    } finally {
      G.busy = false;
      G.render();
    }
  };

  G.finishQuestion = async (item, answer) => {
    if (G.checked || G.busy || !String(answer).trim()) return;
    G.busy = true;
    const normalized = String(answer).trim().toLocaleLowerCase().replace(/[\s，。！？、；：,.!?;:]/g, '');
    const expected = String(item.quiz.answer).trim().toLocaleLowerCase().replace(/[\s，。！？、；：,.!?;:]/g, '');
    const correct = normalized === expected;
    const attempt = {
      occurrenceId: item.occurrenceId, title: item.title,
      question: item.quiz.question, questionType: 'choice',
      options: G.safeArray(item.quiz.options), userAnswer: String(answer),
      correct, standardAnswer: item.quiz.answer, explanation: item.quiz.explanation,
      completedAt: new Date().toISOString()
    };
    G.state.attempts.push(attempt);
    G.attemptIds.push(attempt.occurrenceId);
    G.state.learned.push({
      occurrenceId: item.occurrenceId, title: item.title,
      content: item.content, keyPoints: G.safeArray(item.keyPoints),
      completedAt: attempt.completedAt, correct
    });
    G.historyIds.push(item.occurrenceId);
    G.state.queue.shift();
    G.checked = true;
    try {
      await G.save();
      G.phase = 'result';
    } catch (error) {
      G.phase = 'error';
      G.state.lastError = '保存学习记录失败：' + (error instanceof Error ? error.message : String(error));
    } finally {
      G.busy = false;
      G.render();
    }
  };
})();
