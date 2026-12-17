(() => {
  const S = window.VocabState;
  const RECENT_LIMIT = 100;

  function createDialog(content, loading = false) {
    const old = document.getElementById('vocab-ai-dialog');
    if (old) old.remove();
    const overlay = document.createElement('div');
    overlay.className = 'ai-dialog-backdrop';
    overlay.id = 'vocab-ai-dialog';
    const dialog = document.createElement('section');
    dialog.className = 'ai-dialog';
    dialog.setAttribute('role', 'dialog');
    dialog.setAttribute('aria-modal', 'true');
    dialog.setAttribute('aria-labelledby', 'vocab-ai-title');

    const header = document.createElement('header');
    header.className = 'ai-dialog-header';
    const title = document.createElement('h2');
    title.id = 'vocab-ai-title';
    title.textContent = 'AI 学习总结';
    const close = document.createElement('button');
    close.className = 'ai-dialog-close';
    close.type = 'button';
    close.textContent = '关闭';
    close.addEventListener('click', () => overlay.remove());
    header.append(title, close);

    const body = document.createElement('div');
    body.className = 'ai-dialog-body' + (loading ? ' is-loading' : '');
    body.setAttribute('aria-live', 'polite');
    body.textContent = content;
    dialog.append(header, body);
    overlay.append(dialog);
    overlay.addEventListener('click', event => {
      if (event.target === overlay) overlay.remove();
    });
    document.body.append(overlay);
    close.focus();
    return { body };
  }

  async function collectLearningData() {
    const ids = Array.isArray(S.index.questionIds) ? S.index.questionIds : [];
    const recentIds = ids.slice(-RECENT_LIMIT).reverse();
    const records = await Promise.all(recentIds.map(async id => {
      if (S.cache[id]) return S.cache[id];
      try {
        const record = await window.miniapp.storage.get('attempt-' + id);
        if (record) S.cache[id] = record;
        return record;
      } catch {
        return null;
      }
    }));
    const valid = records.filter(record => record && typeof record === 'object');
    const wordStats = new Map();
    const typeStats = new Map();

    valid.forEach(record => {
      const word = String(record.word || '未知单词');
      const type = String(record.typeLabel || record.type || '其他题型');
      const wordStat = wordStats.get(word) || { word, attempts: 0, correct: 0, wrong: 0 };
      wordStat.attempts++;
      if (record.correct) wordStat.correct++;
      else wordStat.wrong++;
      wordStats.set(word, wordStat);

      const typeStat = typeStats.get(type) || { type, attempts: 0, correct: 0, wrong: 0 };
      typeStat.attempts++;
      if (record.correct) typeStat.correct++;
      else typeStat.wrong++;
      typeStats.set(type, typeStat);
    });

    const weakWords = [...wordStats.values()]
      .filter(item => item.wrong > 0)
      .sort((a, b) => b.wrong - a.wrong || (a.correct / a.attempts) - (b.correct / b.attempts))
      .slice(0, 15)
      .map(item => ({
        word: item.word,
        attempts: item.attempts,
        wrong: item.wrong,
        accuracy: Math.round(item.correct / item.attempts * 100)
      }));
    const byType = [...typeStats.values()]
      .map(item => ({
        type: item.type,
        attempts: item.attempts,
        wrong: item.wrong,
        accuracy: Math.round(item.correct / item.attempts * 100)
      }))
      .sort((a, b) => a.accuracy - b.accuracy);
    const recentWrongExamples = valid.filter(item => !item.correct).slice(0, 12).map(item => ({
      word: item.word,
      type: item.typeLabel || item.type,
      selected: item.selected,
      answer: item.answer,
      answerDetail: item.answerDetail
    }));

    const answered = Number(S.stats.answered) || ids.length;
    const correct = Number(S.stats.correct) || 0;
    return {
      vocabularySize: window.VocabWords.WORDS.length,
      practicedWordCount: S.index.practicedWordIds.length,
      allTime: {
        answered,
        correct,
        wrong: Math.max(0, answered - correct),
        accuracy: answered ? Math.round(correct / answered * 100) : 0,
        savedQuestionCount: ids.length
      },
      recentWindow: {
        description: '最近 ' + RECENT_LIMIT + ' 条以内的已保存作答记录；实际读取 ' + valid.length + ' 条',
        attempts: valid.length,
        correct: valid.filter(item => item.correct).length,
        wrong: valid.filter(item => !item.correct).length,
        typeStats: byType,
        weakWords,
        recentWrongExamples
      }
    };
  }

  async function summarize(button) {
    if (button.disabled) return;
    const originalText = button.textContent;
    button.disabled = true;
    button.textContent = 'AI 分析中…';
    const dialog = createDialog('正在读取学习记录并生成总结，请稍候…', true);
    try {
      const learning = await collectLearningData();
      const result = await window.miniapp.llm.execute({
        prompt: [
          '你是一名专业、耐心的中考英语词汇学习教练。请根据 input 中真实的学习统计和答题记录，给学习者生成一份中文学习诊断。',
          '必须区分累计统计与最近答题样本。recentWindow 只代表最近最多100条记录，不得将其当成全部历史；allTime 是累计统计。',
          '重点总结：当前学习进度与整体正确率、近期表现、相对薄弱的题型、反复答错的单词，以及下一阶段的练习建议。',
          '建议必须具体可执行，例如先复习哪些单词、采用哪些题型、每次练习多少题、如何安排复习；建议要结合实际薄弱点，不要泛泛而谈。',
          '不要编造学习时长、连续打卡、记忆曲线、掌握程度或数据中没有的事实。样本很少或尚无答题记录时，明确说明数据不足，并给出适合起步的建议。',
          '如果累计统计与已保存题目数量不一致，不要自行修正，简要提示统计口径可能存在差异。',
          '使用简体中文，控制在600字以内。输出纯文本，不使用 Markdown、表格或代码块。',
          '按以下结构输出，每个部分单独成段：学习概况、表现分析、需要加强、练习建议。没有足够证据的部分要如实说明。'
        ].join('\n'),
        input: learning
      });
      const output = result && (
        (typeof result.text === 'string' && result.text) ||
        (typeof result.data === 'string' && result.data) ||
        (result.data && JSON.stringify(result.data))
      );
      if (!output || !String(output).trim()) throw new Error('AI 没有返回有效的学习总结。');
      dialog.body.classList.remove('is-loading');
      dialog.body.textContent = String(output).trim();
    } catch (error) {
      dialog.body.classList.remove('is-loading');
      dialog.body.textContent = '生成学习总结失败：' + (error instanceof Error ? error.message : String(error));
    } finally {
      button.disabled = false;
      button.textContent = originalText;
    }
  }

  function init() {
    const button = document.getElementById('ai-summary');
    if (button) button.addEventListener('click', () => summarize(button));
  }

  window.VocabAiAdvisor = { init, collectLearningData };
})();
