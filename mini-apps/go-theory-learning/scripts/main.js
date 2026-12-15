(() => {
  const G = window.GoTheory;

  const init = async () => {
    G.showLoading('正在读取本地学习进度……');
    try {
      const saved = await window.miniapp.storage.get(G.STORAGE_KEY);
      if (saved && typeof saved === 'object') {
        G.historyIds = G.safeArray(saved.learnedIds).filter(x => typeof x === 'string');
        G.attemptIds = G.safeArray(saved.attemptIds).filter(x => typeof x === 'string');
        const initialIds = G.historyIds.slice().reverse().slice(0, G.HISTORY_PAGE_SIZE);
        const [learned, attempts] = await Promise.all([
          Promise.all(initialIds.map(id => window.miniapp.storage.get('learned-' + id))),
          Promise.all(initialIds.filter(id => G.attemptIds.includes(id)).map(id => window.miniapp.storage.get('attempt-' + id)))
        ]);
        G.state = {
          queue: G.safeArray(saved.queue),
          learned: learned.filter(Boolean),
          attempts: attempts.filter(Boolean),
          nextBatch: Number(saved.nextBatch) > 0 ? Number(saved.nextBatch) : 1
        };
        G.BATCH_SIZE = Number.isInteger(Number(saved.batchSize))
          ? Math.max(1, Math.min(20, Number(saved.batchSize))) : 3;
        G.activeBatchSize = Number.isInteger(Number(saved.activeBatchSize)) && Number(saved.activeBatchSize) > 0
          ? Number(saved.activeBatchSize) : Math.max(1, G.state.queue.length || G.BATCH_SIZE);
        G.historyLoaded = initialIds.length;
        G.savedLearnedCount = G.state.learned.length;
        G.savedAttemptCount = G.state.attempts.length;
      }
    } catch (error) {
      G.state.lastError = error instanceof Error ? error.message : String(error);
    }

    G.batchSizeInput.value = String(G.BATCH_SIZE);
    G.batchSizeInput.addEventListener('change', async () => {
      const parsed = Number.parseInt(G.batchSizeInput.value, 10);
      G.BATCH_SIZE = Number.isFinite(parsed) ? Math.max(1, Math.min(20, parsed)) : 3;
      G.batchSizeInput.value = String(G.BATCH_SIZE);
      try {
        await G.save();
      } catch (error) {
        console.error('保存批次设置失败', error);
      }
    });

    G.updateStats();
    if (G.state.queue.length) {
      G.phase = 'lesson';
      G.render();
    } else if (G.historyIds.length) {
      G.phase = 'batch-done';
      G.render();
    } else {
      G.phase = 'empty';
      G.panel.replaceChildren(
        G.el('div', 'eyebrow', '从基础理论开始'),
        G.el('h2', '', '开始第一批学习'),
        G.el('p', 'body-copy', '每批包含多个知识点，每个知识点学完都有一道练习题。')
      );
      G.panel.append(G.button('获取第一批知识点', 'primary', G.requestBatch));
      G.renderHistory();
    }
  };

  init();
})();
