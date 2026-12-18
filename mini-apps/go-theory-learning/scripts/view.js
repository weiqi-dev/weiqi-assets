(() => {
  const G = window.GoTheory;

  G.renderHistoryDetail = () => {
    const learned = G.state.learned.find(record => record.occurrenceId === G.historyDetailId);
    const attempt = G.state.attempts.find(record => record.occurrenceId === G.historyDetailId);
    if (!learned) {
      G.historyDetailId = '';
      return false;
    }

    G.panel.dataset.phase = 'history';
    G.panel.append(G.el('div', 'eyebrow', '历史学习记录 · 只读'));
    G.panel.append(G.el('h2', '', learned.title));
    G.panel.append(G.el('div', 'body-copy', learned.content || '没有保存该知识点的讲解内容。'));

    if (G.safeArray(learned.keyPoints).length) {
      const section = G.el('div', 'history-detail-section');
      section.append(G.el('h3', '', '本节要点'));
      const list = document.createElement('ul');
      learned.keyPoints.forEach(point => list.append(G.el('li', '', point)));
      section.append(list);
      G.panel.append(section);
    }

    if (attempt) {
      const section = G.el('div', 'history-detail-section');
      section.append(G.el('h3', '', '练习与作答'));
      section.append(G.el('p', 'question', attempt.question || '练习题内容未保存'));
      if (G.safeArray(attempt.options).length) {
        const options = G.el('div', 'options');
        attempt.options.forEach(option => {
          options.append(G.el('div', 'feedback' + (option === attempt.standardAnswer ? ' good' : ''), option));
        });
        section.append(options);
      }
      section.append(G.el('div', 'feedback ' + (attempt.correct ? 'good' : 'bad'), attempt.correct ? '回答正确' : '本次回答未正确'));
      section.append(G.el('p', 'body-copy', '你的答案：' + (attempt.userAnswer || '（未填写）')));
      section.append(G.el('p', 'body-copy', '参考答案：' + (attempt.standardAnswer || '未保存')));
      if (attempt.explanation) section.append(G.el('div', 'feedback', attempt.explanation));
      section.append(G.el('p', 'notice', '完成时间：' + new Date(attempt.completedAt || learned.completedAt).toLocaleString()));
      G.panel.append(section);
    } else {
      G.panel.append(G.el('p', 'notice', '这条历史记录没有对应的练习作答数据。'));
    }

    G.panel.append(G.button('返回当前学习', 'primary', () => {
      G.historyDetailId = '';
      G.render();
    }));
    return true;
  };

  G.render = () => {
    G.updateStats();
    G.renderHistory();
    G.panel.replaceChildren();
    G.panel.dataset.phase = G.phase;

    const lastAttempt = G.state.attempts[G.state.attempts.length - 1];
    const item = G.phase === 'result'
      ? { title: lastAttempt ? lastAttempt.title : '本节练习结果' }
      : G.current();

    if (G.historyDetailId && G.renderHistoryDetail()) return;

    if (G.phase === 'loading') {
      const line = G.el('div', 'loading');
      line.append(G.el('span', 'spinner'), G.el('span', '', '正在准备学习内容……'));
      G.panel.append(line);
      return;
    }

    if (G.phase === 'error') {
      G.panel.append(
        G.el('div', 'eyebrow', '暂时无法完成操作'),
        G.el('h2', '', '再试一次'),
        G.el('p', 'body-copy', G.state.lastError || '请求失败，请稍后重试。')
      );
      G.panel.append(G.batchControls(), G.button('重新获取知识点', 'primary', G.requestBatch));
      return;
    }

    if (!item) {
      G.panel.classList.add('empty');
      G.panel.append(
        G.el('div', 'eyebrow', '本批已完成'),
        G.el('h2', '', '准备继续学习吗？'),
        G.el('p', '', '当前批次的知识点已经学完。获取下一批后，会继续保留本地学习记录。')
      );
      G.panel.append(G.batchControls(), G.button('获取下一批知识点', 'primary', G.requestBatch));
      return;
    }

    G.panel.classList.remove('empty');
    if (G.phase === 'lesson') {
      const currentIndex = Math.max(1, G.activeBatchSize - G.state.queue.length + 1);
      const progressMeta = G.el('div', 'lesson-progress-meta');
      progressMeta.append(
        G.el('span', '', '本批学习进度'),
        G.el('strong', '', '第 ' + currentIndex + ' / ' + G.activeBatchSize + ' 个知识点')
      );
      const progress = G.el('div', 'progress');
      const bar = document.createElement('i');
      bar.style.width = ((currentIndex - 1) / Math.max(1, G.activeBatchSize) * 100) + '%';
      progress.append(bar);
      G.panel.append(progressMeta, progress);
    }

    G.panel.append(G.el('div', 'eyebrow', G.phase === 'quiz' || G.phase === 'result' ? '知识点练习' : '本次学习 · 知识点'));
    G.panel.append(G.el('h2', '', item.title));

    if (G.phase === 'lesson') {
      G.panel.append(G.el('div', 'body-copy', item.content));
      if (item.keyPoints.length) {
        const box = G.el('div', 'key-list');
        box.append(G.el('h3', '', '记住这几句'));
        const list = document.createElement('ul');
        item.keyPoints.forEach(point => list.append(G.el('li', '', point)));
        box.append(list);
        G.panel.append(box);
      }
      G.panel.append(G.el('p', 'notice', '读完这一节，再用一道小题检验理解。'));
      G.panel.append(G.button('读完了，开始练习', 'primary', () => {
        G.phase = 'quiz';
        G.render();
      }));
      return;
    }

    if (G.phase === 'quiz') {
      G.panel.append(G.el('p', 'question', item.quiz.question));
      const options = G.el('div', 'options');
      item.quiz.options.forEach(option => {
        const choice = G.button(option, 'option' + (G.selected === option ? ' secondary' : ''), () => {
          G.selected = option;
          G.render();
        });
        choice.setAttribute('aria-pressed', G.selected === option ? 'true' : 'false');
        options.append(choice);
      });
      G.panel.append(options);
      G.panel.append(G.button('提交答案', 'primary', () => G.finishQuestion(item, G.selected), !G.selected));
      G.panel.append(G.button('返回阅读', 'quiet', () => {
        G.phase = 'lesson';
        G.render();
      }));
      return;
    }

    if (G.phase === 'result') {
      G.panel.append(G.el('div', 'feedback ' + (lastAttempt.correct ? 'good' : 'bad'),
        lastAttempt.correct ? '回答正确！本知识点已完成。' : '本题暂未答对，已记录本次作答。'));
      G.panel.append(G.el('p', 'body-copy', '你的答案：' + (lastAttempt.userAnswer || '（未填写）')));
      G.panel.append(G.el('p', 'body-copy', '参考答案：' + lastAttempt.standardAnswer));
      if (lastAttempt.explanation) G.panel.append(G.el('div', 'feedback', lastAttempt.explanation));
      G.panel.append(G.button(G.state.queue.length ? '学习下一个知识点' : '本批完成', 'primary', () => {
        G.selected = '';
        G.checked = false;
        G.phase = G.state.queue.length ? 'lesson' : 'batch-done';
        G.render();
      }));
    }
  };
})();
