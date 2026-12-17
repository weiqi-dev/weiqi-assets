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
      const result = await window.miniapp.llm.execute({
        prompt: [
          '为围棋理论学习小程序生成一整批适合自学的知识点和配套选择题。',
          '主题限定围棋规则、术语、棋理、布局、中盘、死活的文字原理、官子、形势判断、对局礼仪与学习方法。',
          '本次必须完整生成 batchSize 个知识点，每个知识点包含一道选择题。',
          '每个知识点讲解约 80-120 个汉字，配 2-6 条要点；每题恰好 3 个清晰且互不重复的选项，answer 必须与其中一个 options 字符串完全一致。',
          '讲解必须自洽，不编造规则；题目只考当前知识点，答案和解析准确。知识点允许与历史内容重复，也可以换角度复习。',
          '只讲理论，不要棋谱、坐标、图表、棋盘、图形、图片、SVG 或棋形特殊符号。',
          '',
          '输出格式采用 JSONL（JSON Lines），不是普通 JSON 数组，也不是带 items 字段的 JSON 对象。',
          '必须使用 OutputService 工具生成一个文件：先调用 output_create 创建 format 为 json 的文件，再调用 output_append 追加文件内容，最后调用 output_finalize 完成文件。',
          '文件内容必须恰好有 batchSize 行有效 JSON；每一行都是一个完整、独立的知识点 JSON 对象，包含 title、content、keyPoints、quiz 字段。',
          '每行 JSON 对象结构：{"title":"...","content":"...","keyPoints":["..."],"quiz":{"type":"choice","question":"...","options":["...","...","..."],"answer":"...","explanation":"..."}}。',
          '严禁输出 {"items":[...]}、JSON 数组、Markdown 代码围栏、行号、注释或 JSON 以外的文本。',
          '每行必须独立且完整，行与行之间只使用一个换行符。文件最后可以有一个换行符。',
          '先准备好全部 batchSize 条记录，再按原顺序写入文件。output_append 每次 content 不超过约 2000 个字符；可以把多行合并到一个分片，也可以在 JSON 对象内部切分分片，但所有分片必须严格按顺序原样追加，不得重复或遗漏字符。',
          '必须恰好写入 batchSize 个 JSON 对象，不能少、不能多。所有内容追加完成后才调用 output_finalize。',
          '不要把 JSONL 内容放在普通文本回复中；只有完成文件追加和 output_finalize 后才算成功。',
          '最终普通文本回复只需简短说明文件已生成，不要重复文件内容。'
        ].join(String.fromCharCode(10)),
        input: {
          batchSize,
          previouslyLearnedTitles: G.state.learned.slice(-30).map(item => item.title),
          queuedTitles: G.state.queue.map(item => item.title)
        }
      });

      const jsonFile = G.safeArray(result && result.files).find(file => {
        const name = String(file && file.name || '').toLowerCase();
        const mimeType = String(file && file.mimeType || '').toLowerCase();
        return name.endsWith('.json') || name.endsWith('.jsonl')
          || mimeType.includes('application/json') || mimeType.includes('+json');
      });
      if (!jsonFile || !jsonFile.blob || typeof jsonFile.blob.text !== 'function') {
        throw new Error('LLM 未通过 OutputService 返回 JSONL 文件，请重试');
      }

      const source = (await jsonFile.blob.text()).replace(/^\\uFEFF/, '');
      const lines = source.split(/\\r?\\n/).filter(line => line.trim());
      if (lines.length !== batchSize) {
        throw new Error(`JSONL 文件应包含 ${batchSize} 行，实际收到 ${lines.length} 行`);
      }

      const records = lines.map((line, index) => {
        try {
          const item = JSON.parse(line);
          if (!item || typeof item !== 'object' || Array.isArray(item)) {
            throw new Error('每行必须是一个 JSON 对象');
          }
          return item;
        } catch (error) {
          const detail = error instanceof Error ? error.message : String(error);
          throw new Error(`JSONL 第 ${index + 1} 行解析失败：${detail}`);
        }
      });

      const batchNo = G.state.nextBatch++;
      G.activeBatchSize = batchSize;
      const items = records.map((item, index) => G.normalizeItem(item, batchNo, index)).filter(Boolean);
      if (items.length !== batchSize) {
        throw new Error(`JSONL 中有知识点字段不完整，合格 ${items.length}/${batchSize} 条，请重新获取`);
      }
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
    const normalized = String(answer).trim().toLocaleLowerCase().replace(/[\\s，。！？、；：,.!?;:]/g, '');
    const expected = String(item.quiz.answer).trim().toLocaleLowerCase().replace(/[\\s，。！？、；：,.!?;:]/g, '');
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
