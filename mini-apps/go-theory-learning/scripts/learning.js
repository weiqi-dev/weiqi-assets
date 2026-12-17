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
          '为围棋理论学习小程序一次性生成一整批适合自学的知识点和配套选择题。',
          '主题限定围棋规则、术语、棋理、布局、中盘、死活的文字原理、官子、形势判断、对局礼仪与学习方法。',
          '本次必须一次性完整生成 batchSize 个知识点，不能拆成多次模型请求，也不能只生成部分内容。',
          '每个知识点讲解约 80-120 个汉字，配 2-6 条要点和一道选择题；每题恰好 3 个清晰且互不重复的选项，answer 必须与其中一个 options 字符串完全一致。',
          '讲解必须自洽，不编造规则；题目只考当前知识点，答案和解析准确。知识点允许与历史内容重复，也可以换角度复习。',
          '只讲理论，不要棋谱、坐标、图表、棋盘、图形、图片、SVG 或棋形特殊符号。',
          '',
          '输出方式是强制要求：必须使用 OutputService 工具生成一个完整的 .json 文件。',
          '先调用 output_create 创建 JSON 文件输出任务，再调用 output_append 将完整 JSON 数据写入该任务，最后调用 output_finalize 完成文件。',
          'JSON 文件的根对象必须是 {"items":[...]}，items 数量必须恰好等于 batchSize，字段结构严格遵守提供的 JSON Schema。',
          '不要把完整 JSON 放在普通文本回复中，不要用 Markdown 代码块，不要省略字段；只有完成 output_finalize 并生成 JSON 文件才算成功。',
          '最终普通文本回复只需简短说明文件已生成，不要重复 JSON 内容。'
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
      });

      const jsonFile = G.safeArray(result && result.files).find(file => {
        const name = String(file && file.name || '').toLowerCase();
        const mimeType = String(file && file.mimeType || '').toLowerCase();
        return name.endsWith('.json') || mimeType.includes('application/json') || mimeType.includes('+json');
      });
      if (!jsonFile || !jsonFile.blob || typeof jsonFile.blob.text !== 'function') {
        throw new Error('LLM 未通过 OutputService 返回 JSON 文件，请重试');
      }

      let data;
      try {
        data = JSON.parse(await jsonFile.blob.text());
      } catch (error) {
        throw new Error('LLM 返回的 JSON 文件内容无法解析：' + (error instanceof Error ? error.message : String(error)));
      }
      if (!data || typeof data !== 'object' || Array.isArray(data) || !Array.isArray(data.items)) {
        throw new Error('JSON 文件内容不符合知识点数据结构');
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
