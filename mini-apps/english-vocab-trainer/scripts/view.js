(() => {
  const S = window.VocabState;
  const Q = window.VocabQuiz;
  const WORDS = window.VocabWords.WORDS;
  const panel = document.getElementById('panel');

  function clear() { panel.replaceChildren(); }
  function setStatsVisibility(hidden) {
    document.getElementById('stats-panel').hidden = hidden;
    document.getElementById('stats').hidden = hidden;
  }
  function add(node) { panel.append(node); }
  function header(title, subtitle) {
    const wrap = S.el('div', 'view-head');
    wrap.append(S.el('h2', '', title));
    if (subtitle) wrap.append(S.el('p', 'muted', subtitle));
    return wrap;
  }

  // 练习时不暴露答案单词：中译英/语境/完型等题型副标题只显示题型名
  function safeSubtitle(q) {
    if (q.type === 'zh2en') return '中译英 · 选出正确的英文单词';
    if (q.type === 'en2zh') return '英译中 · 选出正确的中文释义';
    if (q.type === 'context') return '语境理解 · 结合句意选词';
    if (q.type === 'spell') return '拼写挖空 · 选出填入空格的字母';
    return '完型填空 · 结合句意选词';
  }

  function renderStudySetup() {
    document.getElementById('app').classList.remove('quiz-active');
    setStatsVisibility(false);
    if (!S.pendingTypes) S.pendingTypes = S.session ? S.session.types.slice() : ['zh2en', 'en2zh'];
    if (!S.pendingCount) S.pendingCount = S.session ? S.session.count : 10;
    clear();
    add(header('开始练习', '选择题型与题量，系统将随机抽词出题。全部为选择题。'));

    const typeBox = S.el('div', 'setup-block');
    typeBox.append(S.el('h3', 'setup-title', '① 选择题型（可多选）'));
    const typeList = S.el('div', 'type-grid');
    Q.TYPES.forEach(t => {
      const btn = S.button('', 'type-card', () => {
        const cur = S.pendingTypes.slice();
        const i = cur.indexOf(t.key);
        if (i >= 0) { if (cur.length > 1) cur.splice(i, 1); }
        else cur.push(t.key);
        S.pendingTypes = cur;
        S.saveSetup().catch(e => console.error('保存练习设置失败', e));
        renderStudySetup();
      });
      if (S.pendingTypes.indexOf(t.key) >= 0) btn.classList.add('selected');
      btn.append(S.el('strong', '', t.label), S.el('small', '', t.desc));
      typeList.append(btn);
    });
    typeBox.append(typeList);
    add(typeBox);

    const countBox = S.el('div', 'setup-block');
    countBox.append(S.el('h3', 'setup-title', '② 选择题量'));
    const counts = S.el('div', 'count-row');
    [5, 10, 15, 20].forEach(n => {
      const b = S.button(n + ' 题', 'count-btn' + (S.pendingCount === n ? ' selected' : ''), () => {
        S.pendingCount = n;
        S.saveSetup().catch(e => console.error('保存练习设置失败', e));
        renderStudySetup();
      });
      counts.append(b);
    });
    countBox.append(counts);
    add(countBox);

    const actions = S.el('div', 'actions');
    actions.append(S.button('开始做题', 'primary', () => {
      S.saveSetup().catch(e => console.error('保存练习设置失败', e));
      S.startSession(WORDS, S.pendingTypes.length ? S.pendingTypes : ['zh2en'], S.pendingCount);
      renderStudy();
    }));
    add(actions);
    add(S.el('p', 'tip', '提示：答题记录会自动存档，可在「答题存档」中翻阅。'));
  }

  function renderStudy() {
    const sess = S.session;
    const activeQuiz = !!sess && sess.idx < sess.questions.length;
    document.getElementById('app').classList.toggle('quiz-active', activeQuiz);
    setStatsVisibility(activeQuiz);
    if (!sess) return renderStudySetup();
    if (sess.idx >= sess.questions.length) return renderStudyDone();
    clear();
    const q = sess.questions[sess.idx];
    const toolbar = S.el('div', 'quiz-toolbar');
    toolbar.append(S.el('span', 'quiz-counter', (sess.idx + 1) + ' / ' + sess.questions.length));
    const progress = S.el('div', 'progress');
    const bar = S.el('div', 'progress-bar');
    bar.style.width = Math.round((sess.idx / sess.questions.length) * 100) + '%';
    progress.append(bar);
    toolbar.append(progress);
    add(toolbar);
    add(S.el('p', 'muted quiz-hint', safeSubtitle(q)));

    const card = S.el('div', 'question-card');
    card.append(S.el('div', 'q-prompt', q.prompt));
    if (q.hint) card.append(S.el('div', 'q-hint', q.hint));
    const opts = S.el('div', 'options');
    q.options.forEach((opt, i) => {
      const btn = S.button('', 'option', () => {
        if (sess.checked) return;
        sess.selected = opt;
        renderStudy();
      });
      btn.append(S.el('span', 'opt-label', String.fromCharCode(65 + i)), S.el('span', 'opt-text', opt));
      if (sess.selected === opt) btn.classList.add('selected');
      if (sess.checked) {
        if (opt === q.answer) btn.classList.add('correct');
        else if (opt === sess.selected) btn.classList.add('wrong');
        btn.disabled = true;
      }
      opts.append(btn);
    });
    card.append(opts);
    add(card);

    if (sess.checked) {
      const ok = sess.selected === q.answer;
      const fb = S.el('div', 'feedback ' + (ok ? 'ok' : 'no'));
      fb.append(S.el('strong', '', ok ? '✓ 回答正确' : '✗ 回答错误'));
      fb.append(S.el('p', '', '正确答案：' + q.answer));
      if (q.answerDetail) fb.append(S.el('p', 'muted', q.answerDetail));
      add(fb);
      const actions = S.el('div', 'actions');
      actions.append(S.button(sess.idx + 1 >= sess.questions.length ? '查看结果' : '下一题', 'primary', () => {
        sess.idx++; sess.selected = ''; sess.checked = false; renderStudy();
      }));
      add(actions);
    } else {
      const actions = S.el('div', 'actions');
      actions.append(S.button('提交答案', 'primary', async () => {
        if (!sess.selected || S.busy) return;
        S.busy = true;
        sess.checked = true;
        const ok = sess.selected === q.answer;
        sess.results.push({ q, selected: sess.selected, correct: ok });
        S.stats.answered++;
        if (ok) S.stats.correct++;
        try {
          await S.saveAttempt(q, sess.selected, ok);
          await S.saveStats();
        } catch (e) { console.error('存档失败', e); }
        S.busy = false;
        window.renderStats();
        renderStudy();
      }, !sess.selected));
      actions.append(S.button('结束本轮', 'ghost', () => { S.session = null; renderStudySetup(); }));
      add(actions);
    }
  }

  function renderStudyDone() {
    setStatsVisibility(false);
    clear();
    const sess = S.session;
    if (!sess.questions.length) {
      add(header('暂无可用题目', '当前选择的题型没有匹配的单词或例句。请更换题型，或补充带例句的词条后再试。'));
      const actions = S.el('div', 'actions');
      actions.append(S.button('重新选择题型', 'primary', () => { S.session = null; renderStudySetup(); }));
      add(actions);
      return;
    }
    const correct = sess.results.filter(r => r.correct).length;
    add(header('练习完成！', '本轮共 ' + sess.results.length + ' 题，答对 ' + correct + ' 题。'));
    const score = S.el('div', 'score-card');
    score.append(S.el('strong', '', sess.results.length ? Math.round(correct / sess.results.length * 100) : 0 + '%'));
    score.append(S.el('span', '', '本轮正确率'));
    add(score);
    const list = S.el('div', 'result-list');
    sess.results.forEach((r, i) => {
      const row = S.el('div', 'result-row');
      row.append(S.el('span', 'idx', String(i + 1)));
      const info = S.el('div', 'result-info');
      const head = S.el('div', 'result-head');
      head.append(S.el('strong', '', r.q.word));
      head.append(S.el('span', 'result-type', r.q.typeLabel));
      info.append(head);
      info.append(S.el('div', 'result-status ' + (r.correct ? 'ok' : 'no'), r.correct ? '✓ 正确' : '✗ 错误 · 正确答案：' + r.q.answer));
      row.append(info);
      list.append(row);
    });
    add(list);
    const actions = S.el('div', 'actions');
    actions.append(S.button('再来一轮', 'primary', () => { S.session = null; renderStudySetup(); }));
    actions.append(S.button('查看存档', 'ghost', () => { window.switchTab('history'); }));
    add(actions);
  }

  function renderHistory() {
    setStatsVisibility(false);
    clear();
    add(header('答题存档', '所有做过的题目都已自动保存，点击可查看详情。共 ' + S.index.questionIds.length + ' 条记录。'));
    if (S.detail) return renderHistoryDetail();
    if (!S.index.questionIds.length) {
      add(S.el('p', 'notice', '还没有答题记录，先去做几道题吧。'));
      return;
    }
    if (S.historyLoaded === 0) { S.loadAttemptsPage().then(() => renderHistory()); return; }
    const ids = S.index.questionIds.slice().reverse().slice(0, S.historyLoaded);
    const list = S.el('div', 'history-list');
    ids.forEach(id => {
      const rec = S.cache[id];
      if (!rec) return;
      const btn = S.button('', 'history-item', () => { S.detail = rec; renderHistory(); });
      const top = S.el('div', 'history-top');
      top.append(S.el('span', 'badge ' + (rec.correct ? 'ok' : 'no'), rec.correct ? '正确' : '错误'));
      top.append(S.el('span', 'badge type', rec.typeLabel));
      top.append(S.el('time', '', new Date(rec.createdAt).toLocaleString()));
      btn.append(top);
      btn.append(S.el('strong', '', rec.word + ' · ' + rec.prompt));
      btn.append(S.el('small', '', '你的答案：' + (rec.selected || '未作答') + ' ｜ 正确答案：' + rec.answer));
      list.append(btn);
    });
    add(list);
    if (S.historyLoaded < S.index.questionIds.length) {
      add(S.button('加载更多', 'ghost history-load-more', async () => { await S.loadAttemptsPage(); renderHistory(); }));
    }
  }

  function renderHistoryDetail() {
    const rec = S.detail;
    add(S.button('返回存档列表', 'ghost history-detail-back', () => { S.detail = null; renderHistory(); }));
    const card = S.el('div', 'question-card detail');
    card.append(S.el('div', 'detail-meta', rec.typeLabel + ' · ' + new Date(rec.createdAt).toLocaleString()));
    card.append(S.el('div', 'q-prompt', rec.prompt));
    if (rec.hint) card.append(S.el('div', 'q-hint', rec.hint));
    const opts = S.el('div', 'options');
    rec.options.forEach((opt, i) => {
      const row = S.el('div', 'option readonly');
      row.append(S.el('span', 'opt-label', String.fromCharCode(65 + i)));
      row.append(S.el('span', 'opt-text', opt));
      if (opt === rec.answer) row.classList.add('correct');
      else if (opt === rec.selected) row.classList.add('wrong');
      opts.append(row);
    });
    card.append(opts);
    add(card);
    const fb = S.el('div', 'feedback ' + (rec.correct ? 'ok' : 'no'));
    fb.append(S.el('strong', '', rec.correct ? '✓ 当时回答正确' : '✗ 当时回答错误'));
    fb.append(S.el('p', '', '正确答案：' + rec.answer));
    if (rec.answerDetail) fb.append(S.el('p', 'muted', rec.answerDetail));
    add(fb);
  }

  function renderWords() {
    setStatsVisibility(false);
    clear();
    add(header('词库 · 中考', '共 ' + WORDS.length + ' 个单词。可搜索单词或释义。'));
    const wrap = S.el('div', 'search-wrap');
    const input = S.el('input', 'search-input');
    input.type = 'search';
    input.placeholder = '搜索单词、释义或例句…';
    input.value = S.wordQuery || '';
    const listBox = S.el('div', 'word-list');
    function draw() {
      listBox.replaceChildren();
      const kw = (S.wordQuery || '').trim().toLowerCase();
      const items = WORDS.filter(w => !kw ||
        w.word.toLowerCase().indexOf(kw) >= 0 ||
        w.meaning.toLowerCase().indexOf(kw) >= 0 ||
        (w.example || '').toLowerCase().indexOf(kw) >= 0 ||
        (w.level || '').toLowerCase().indexOf(kw) >= 0);
      if (!items.length) { listBox.append(S.el('p', 'notice', '没有匹配的单词。')); return; }
      items.forEach(w => {
        const card = S.el('div', 'word-card');
        const head = S.el('div', 'word-head');
        head.append(S.el('strong', '', w.word));
        if (w.phonetic) head.append(S.el('span', 'phonetic', w.phonetic));
        if (w.level) head.append(S.el('span', 'word-level', w.level));
        card.append(head);
        card.append(S.el('div', '', w.meaning));
        if (w.example) card.append(S.el('div', 'word-example', w.example));
        if (w.translation) card.append(S.el('div', 'muted', w.translation));
        listBox.append(card);
      });
    }
    input.addEventListener('input', () => { S.wordQuery = input.value; draw(); });
    wrap.append(input);
    add(wrap);
    add(listBox);
    draw();
  }

  window.VocabView = {
    render() {
      if (S.tab === 'study') renderStudy();
      else if (S.tab === 'history') renderHistory();
      else renderWords();
    },
    renderStudySetup, renderStudy, renderHistory, renderWords
  };
})();
