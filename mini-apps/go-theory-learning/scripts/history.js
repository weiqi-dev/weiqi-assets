(() => {
  const G = window.GoTheory;

  G.renderHistory = () => {
    G.historyEl.replaceChildren();
    const visibleIds = G.historyIds.slice().reverse().slice(0, G.historyLoaded);
    if (!visibleIds.length) {
      G.historyEl.append(G.el('p', 'notice', '还没有学习记录。'));
      return;
    }
    visibleIds.forEach(id => {
      const item = G.state.learned.find(record => record.occurrenceId === id);
      if (!item) return;
      const row = G.button('', 'history-item', () => {
        G.historyDetailId = item.occurrenceId;
        G.render();
        // 历史列表位于题目区域下方，切换详情后主动把视口带回题目区域。
        G.panel.setAttribute('tabindex', '-1');
        G.panel.scrollIntoView({ behavior: 'smooth', block: 'start' });
        G.panel.focus({ preventScroll: true });
      });
      const attempt = G.state.attempts.find(record => record.occurrenceId === item.occurrenceId);
      const meta = G.el('div', 'history-meta');
      meta.append(G.el('small', 'history-time', new Date(item.completedAt).toLocaleString('zh-CN', {
        month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit', hour12: false
      })));
      row.append(meta, G.el('strong', 'history-title', item.title));

      if (attempt) {
        const correct = Boolean(attempt.correct);
        const result = G.el('span', 'history-result ' + (correct ? 'is-correct' : 'is-wrong'));
        result.append(
          G.el('span', 'history-result-mark', correct ? '✓' : '×'),
          G.el('span', 'history-result-label', correct ? '答题正确' : '答题错误'),
          G.el('span', 'history-result-action', '查看详情 ›')
        );
        row.append(result);
      } else {
        row.append(G.el('span', 'history-result history-result-neutral', '查看学习内容 ›'));
      }
      G.historyEl.append(row);
    });
    if (G.historyLoaded < G.historyIds.length) {
      G.historyEl.append(G.el('p', 'notice', '继续向下滚动，加载更早的学习记录…'));
    }
  };

  G.loadMoreHistory = async () => {
    if (G.historyLoading || G.historyLoaded >= G.historyIds.length) return;
    G.historyLoading = true;
    const ids = G.historyIds.slice().reverse().slice(G.historyLoaded, G.historyLoaded + G.HISTORY_PAGE_SIZE);
    try {
      const missingLearned = ids.filter(id => !G.state.learned.some(item => item.occurrenceId === id));
      const missingAttempts = ids.filter(id => G.attemptIds.includes(id) && !G.state.attempts.some(item => item.occurrenceId === id));
      const [learned, attempts] = await Promise.all([
        Promise.all(missingLearned.map(id => window.miniapp.storage.get('learned-' + id))),
        Promise.all(missingAttempts.map(id => window.miniapp.storage.get('attempt-' + id)))
      ]);
      G.state.learned.push(...learned.filter(Boolean));
      G.state.attempts.push(...attempts.filter(Boolean));
      G.savedLearnedCount = G.state.learned.length;
      G.savedAttemptCount = G.state.attempts.length;
      G.historyLoaded += ids.length;
      G.renderHistory();
    } finally {
      G.historyLoading = false;
    }
  };

  window.addEventListener('scroll', () => {
    if (window.innerHeight + window.scrollY >= document.documentElement.scrollHeight - 240) {
      G.loadMoreHistory();
    }
  }, { passive: true });
})();
