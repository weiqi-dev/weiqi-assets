(() => {
  const G = window.GoTheory;

  G.requestBatch = async () => {
    if (G.busy) return;
    G.busy = true;
    const batchSize = G.BATCH_SIZE;
    G.phase = 'loading';
    G.execution.entries = [];
    G.execution.output = '';
    G.execution.modelCharacters = 0;
    G.execution.modelStarted = false;
    G.render();
    G.showLoading('正在请 LLM 生成下一批围棋理论知识点……');
    try {
      const result = await window.miniapp.llm.execute({
        prompt: [
          '为围棋理论学习小程序生成一批适合自学的知识点和配套选择题。',
          '主题限定围棋规则、术语、棋理、布局、中盘、死活的文字原理、官子、形势判断、对局礼仪与学习方法。',
          '每个知识点讲解约 80-120 个汉字，配 2-6 条要点和一道选择题；每题恰好 3 个清晰且互不重复的选项，answer 必须与其中一个 options 字符串完全一致。',
          '讲解必须自洽，不编造规则；题目只考当前知识点，答案和解析准确。知识点允许与历史内容重复，也可以换角度复习。',
          '只讲理论，不要棋谱、坐标、图表、棋盘、图形、图片、SVG 或棋形特殊符号。'
        ].join(String.fromCharCode(10)),
        input: {
          batchSize,
          previouslyLearnedTitles: G.state.learned.slice(-30).map(item => item.title),
          queuedTitles: G.state.queue.map(item => item.title)
        },
        output: {
          format: 'json',
          schema: {
            type: 'object',
            required: ['items'],
            additionalProperties: false,
            properties: {
              items: {
                type: 'array',
                minItems: batchSize,
                maxItems: batchSize,
                items: {
                  type: 'object',
                  required: ['title', 'content', 'keyPoints', 'quiz'],
                  additionalProperties: false,
                  properties: {
                    title: { type: 'string' },
                    content: { type: 'string' },
                    keyPoints: { type: 'array', items: { type: 'string' } },
                    quiz: {
                      type: 'object',
                      required: ['type', 'question', 'options', 'answer', 'explanation'],
                      additionalProperties: false,
                      properties: {
                        type: { type: 'string', enum: ['choice'] },
                        question: { type: 'string' },
                        options: {
                          type: 'array',
                          minItems: 3,
                          maxItems: 3,
                          items: { type: 'string' }
                        },
                        answer: { type: 'string' },
                        explanation: { type: 'string' }
                      }
                    }
                  }
                }
              }
            }
          }
        }
      }, { onEvent: event => {
        if (event.type === 'progress' && event.message) {
          const detail = event.toolName
            ? '工具 ' + event.toolName + ' · ' + event.message
            : event.message;
          if (G.execution.entries[G.execution.entries.length - 1] !== detail) {
            G.execution.entries.push(detail);
            G.execution.entries = G.execution.entries.slice(-5);
          }
          G.showLoading('正在生成下一批知识点……');
        } else if (event.type === 'text') {
          if (event.reset) G.execution.modelCharacters = 0;
          else if (event.text) G.execution.modelCharacters += Array.from(event.text).length;
          if (event.text || event.reset) {
            G.execution.modelStarted = true;
            G.showLoading('正在生成下一批知识点……');
          }
        } else if (event.type === 'output') {
          G.execution.output = event.status === 'completed'
            ? '已生成 ' + event.filename + '（' + event.characters + ' 字符）'
            : '正在生成 ' + event.filename + '（' + event.characters + ' 字符）';
          G.showLoading('正在整理生成结果……');
        }
      } });

      const data = result.data;
      if (!data || typeof data !== 'object' || Array.isArray(data) || !Array.isArray(data.items)) {
        throw new Error('LLM 未返回符合要求的知识点数据');
      }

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
