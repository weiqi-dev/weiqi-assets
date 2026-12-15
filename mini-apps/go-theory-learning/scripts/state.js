(() => {
  const panel = document.getElementById('main-panel');
  const historyEl = document.getElementById('history');
  const todoCount = document.getElementById('todo-count');
  const learnedCount = document.getElementById('learned-count');
  const questionCount = document.getElementById('question-count');
  const G = {
    panel, historyEl, todoCount, learnedCount, questionCount,
    STORAGE_KEY: 'learning-state', BATCH_SIZE: 3, activeBatchSize: 3, HISTORY_PAGE_SIZE: 10,
    historyIds: [], attemptIds: [], historyLoaded: 0, historyLoading: false,
    state: { queue: [], learned: [], attempts: [], nextBatch: 1 },
    savedLearnedCount: 0, savedAttemptCount: 0, phase: 'loading',
    selected: '', checked: false, busy: false, historyDetailId: ''
  };
  G.el = (tag, className, text) => {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined) node.textContent = text;
    return node;
  };
  G.button = (text, className, action, disabled = false) => {
    const node = G.el('button', className, text);
    node.type = 'button';
    node.disabled = disabled || G.busy;
    node.addEventListener('click', action);
    return node;
  };
  G.safeArray = value => Array.isArray(value) ? value : [];
  G.batchControls = () => {
    const wrap = G.el('div', 'batch-actions');
    const settings = G.el('div', 'batch-settings');
    const input = G.el('input');
    const toggle = G.button('设置本批数量', 'quiet batch-toggle', () => {
      settings.hidden = !settings.hidden;
      toggle.textContent = settings.hidden ? '设置本批数量' : '收起设置';
      if (!settings.hidden) input.focus();
    });
    settings.hidden = true;
    const label = G.el('label', '', '每批知识点数量');
    input.type = 'number';
    input.min = '1';
    input.max = '20';
    input.step = '1';
    input.inputMode = 'numeric';
    input.value = String(G.BATCH_SIZE);
    input.id = 'batch-size-' + Math.random().toString(36).slice(2, 8);
    label.htmlFor = input.id;
    input.setAttribute('aria-label', '每批知识点数量');
    input.addEventListener('change', async () => {
      const parsed = Number.parseInt(input.value, 10);
      G.BATCH_SIZE = Number.isFinite(parsed) ? Math.max(1, Math.min(20, parsed)) : 3;
      input.value = String(G.BATCH_SIZE);
      try { await G.save(); } catch (error) { console.error('保存批次设置失败', error); }
    });
    settings.append(label, input, G.el('span', '', '1–20 个，仅影响下一批'));
    wrap.append(toggle, settings);
    return wrap;
  };
  G.current = () => G.state.queue[0] || null;
  G.save = async () => {
    for (const record of G.state.learned.slice(G.savedLearnedCount)) {
      await window.miniapp.storage.set('learned-' + record.occurrenceId, record);
    }
    for (const record of G.state.attempts.slice(G.savedAttemptCount)) {
      await window.miniapp.storage.set('attempt-' + record.occurrenceId, record);
    }
    await window.miniapp.storage.set(G.STORAGE_KEY, {
      queue: G.state.queue, nextBatch: G.state.nextBatch,
      batchSize: G.BATCH_SIZE, activeBatchSize: G.activeBatchSize,
      learnedIds: G.historyIds, attemptIds: G.attemptIds
    });
    G.savedLearnedCount = G.state.learned.length;
    G.savedAttemptCount = G.state.attempts.length;
  };
  G.updateStats = () => {
    G.todoCount.textContent = String(G.state.queue.length);
    G.learnedCount.textContent = String(G.historyIds.length || G.state.learned.length);
    G.questionCount.textContent = String(G.attemptIds.length || G.state.attempts.length);
  };
  G.showLoading = message => {
    G.panel.replaceChildren();
    const line = G.el('div', 'loading');
    line.append(G.el('span', 'spinner'), G.el('span', '', message));
    G.panel.append(line);
  };
  G.parseJson = raw => {
    let text = String(raw || '').trim();
    const fence = String.fromCharCode(96).repeat(3);
    if (text.startsWith(fence)) {
      text = text.slice(3).replace(/^json\s*/i, '');
      if (text.endsWith(fence)) text = text.slice(0, -3);
    }
    const start = text.indexOf('{');
    const end = text.lastIndexOf('}');
    if (start < 0 || end <= start) throw new Error('LLM 返回内容不是有效 JSON');
    return JSON.parse(text.slice(start, end + 1));
  };
  G.normalizeItem = (item, batchNo, index) => {
    if (!item || typeof item.title !== 'string' || typeof item.content !== 'string' || !item.title.trim() || !item.content.trim()) return null;
    const quiz = item.quiz;
    if (!quiz || quiz.type !== 'choice' || typeof quiz.question !== 'string' || typeof quiz.answer !== 'string') return null;
    if (!Array.isArray(quiz.options) || quiz.options.length < 3 || !quiz.options.includes(quiz.answer)) return null;
    return {
      occurrenceId: 'b' + batchNo + '-' + index + '-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 7),
      title: item.title.trim(), content: item.content.trim(),
      keyPoints: G.safeArray(item.keyPoints).filter(x => typeof x === 'string').slice(0, 6),
      quiz: {
        type: 'choice', question: quiz.question.trim(),
        options: G.safeArray(quiz.options).filter(x => typeof x === 'string'),
        answer: quiz.answer.trim(),
        explanation: typeof quiz.explanation === 'string' ? quiz.explanation : ''
      }
    };
  };
  window.GoTheory = G;
})();
