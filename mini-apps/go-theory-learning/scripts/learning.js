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
        '你是一个严格的 JSON 数据生成器。请生成适合自学的围棋理论知识点。最终输出必须是可被 JavaScript JSON.parse() 直接解析的标准 JSON。',
        '输出格式固定为：{"items":[{"title":"知识点标题","content":"理论讲解","keyPoints":["要点一","要点二"],"quiz":{"type":"choice","question":"题目","options":["选项A","选项B","选项C"],"answer":"标准答案","explanation":"答案解析"}}]}',
        '本批次必须生成恰好 ' + batchSize + ' 个知识点。每个知识点讲解控制在 80-120 个汉字，并配一道选择题；每题提供 3 个清晰、互不重复的选项，answer 必须与其中一个 options 字符串完全一致。',
        'JSON 合法性是最高优先级：只输出单行标准 JSON；所有键名和字符串值必须使用英文双引号；字符串值内部不要使用双引号、反斜杠、换行、制表符、控制字符、emoji 或棋形特殊符号，改用普通中文和常用标点表达；数组元素和对象属性之间必须有逗号，最后一项后不得有尾逗号；不得使用注释、单引号、undefined、NaN 或 Markdown 代码围栏。',
        '生成完成后，请先在内部检查整个 JSON：括号和方括号必须成对闭合，字符串中不得含裸换行或控制字符，所有逗号位置正确，JSON.parse() 可以直接解析。检查不通过时先自行修正，再输出。',
        '主题限定围棋理论：规则、术语、棋理、布局、中盘、死活的文字原理、官子、形势判断、对局礼仪与学习方法。只讲理论，不要棋谱、坐标、图表、棋盘、图形、图片或 SVG，不要用图形符号描述棋形。',
        '讲解必须自洽，不编造规则；题目只考当前知识点，答案和解析准确。知识点可以与以前重复，也可以换角度复习。',
        '本地已学过的知识点标题（仅供避免连续重复，可仍在后续批次复习）：' + G.state.learned.slice(-30).map(x => x.title).join('、'),
        '待学知识点：' + G.state.queue.map(x => x.title).join('、'),
        '最终只输出一个 JSON 对象，不要输出前言、解释、Markdown 或代码围栏；items 数组必须恰好包含 ' + batchSize + ' 项。'
      ].join('\n');
      let raw = await window.miniapp.llm.chat([{ role: 'user', content: prompt }]);
      let data;
      try {
        data = G.parseJson(raw);
      } catch (error) {
        if (!(error instanceof SyntaxError)) throw error;
        // 将解析错误和原始输出交给模型做一次定向修复，避免盲目重生成。
        const retryPrompt = [
          prompt,
          '上一次输出无法被 JSON.parse 解析，错误为：' + error.message,
          '请修复下面这份内容，只修复 JSON 格式，不要改变知识点事实、题目和答案；缺失的逗号、引号转义或闭合括号必须补齐。',
          '修复后只输出完整、单行、可直接 JSON.parse 的 JSON 对象，不要输出解释或 Markdown。',
          '上一次原始输出如下：',
          String(raw || '').slice(0, 14000)
        ].join('\n');
        raw = await window.miniapp.llm.chat([{ role: 'user', content: retryPrompt }]);
        data = G.parseJson(raw);
      }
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
