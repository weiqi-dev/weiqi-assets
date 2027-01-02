(() => {
  const $ = (id) => document.getElementById(id);
  const nav = document.querySelector('.tabs');
  const sayPage = $('say-page');
  const historyPage = $('history-page');
  if (!nav || !sayPage || !historyPage) return;

  const tab = document.createElement('button');
  tab.type = 'button';
  tab.className = 'tab';
  tab.id = 'comparison-tab';
  tab.setAttribute('role', 'tab');
  tab.setAttribute('aria-selected', 'false');
  tab.textContent = '模型对比';
  nav.append(tab);

  const page = document.createElement('section');
  page.id = 'comparison-page';
  page.className = 'tab-page';
  page.setAttribute('role', 'tabpanel');
  page.setAttribute('aria-labelledby', tab.id);
  page.hidden = true;
  page.innerHTML = `
    <section class="panel comparison-panel">
      <div class="section-heading">
        <div><h2>同一局面，双模型推理</h2><p class="muted" id="comparison-status">正在读取共同评估样本…</p></div>
        <button id="comparison-reload" class="secondary" type="button">刷新</button>
      </div>
      <label class="comparison-picker">评估题目<select id="comparison-problem"></select></label>
      <div class="comparison-board"><img id="comparison-board" alt="评估题目棋盘" /></div>
      <div class="comparison-meta" id="comparison-meta"></div>
      <div class="comparison-grid">
        <section class="comparison-model"><h3>weiqi-evolution</h3><p class="comparison-version" id="comparison-v4-version"></p><strong id="comparison-v4-primary"></strong><div id="comparison-v4-roles"></div></section>
        <section class="comparison-model"><h3>weiqi-plm</h3><p class="comparison-version" id="comparison-plm-version"></p><div id="comparison-plm-predictions"></div></section>
      </div>
      <section class="comparison-reference"><h3>教师审核参考（不输入模型）</h3><p id="comparison-reference"></p></section>
    </section>`;
  sayPage.after(page);

  let rows = [];
  let loaded = false;
  const setStatus = (message, error = false) => {
    $('comparison-status').textContent = message;
    $('comparison-status').classList.toggle('error', error);
  };
  const make = (tag, className, value) => {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (value !== undefined) node.textContent = value;
    return node;
  };
  const switchPage = (target) => {
    for (const [button, panel] of [[$('say-tab'), sayPage], [$('history-tab'), historyPage], [tab, page]]) {
      const active = button === target;
      button.classList.toggle('active', active);
      button.setAttribute('aria-selected', String(active));
      panel.hidden = !active;
    }
  };
  const load = async () => {
    setStatus('正在读取 PLM 与 V4 的共同评估样本…');
    const url = 'https://raw.githubusercontent.com/zhangbin2025/weiqi-plm/main/pipeline/current/model-comparison.jsonl';
    const response = await window.miniapp.fetch(url);
    if (!response.ok) throw new Error('读取比较数据失败（HTTP ' + response.status + '）。请稍后刷新，等待最新训练流水线完成。');
    rows = response.text.split('\\n').filter(Boolean).map(line => JSON.parse(line));
    if (!rows.length) throw new Error('当前还没有共同评估样本；请等待 PLM 流水线生成比较数据。');
    const picker = $('comparison-problem');
    picker.replaceChildren();
    rows.forEach((row, index) => {
      const option = document.createElement('option');
      option.value = String(index);
      option.textContent = row.title + ' · ' + row.difficulty + ' · ' + row.problemId.slice(-8);
      picker.append(option);
    });
    loaded = true;
    setStatus('已载入 ' + rows.length + ' 道共同评估题；两模型使用同一初始棋盘与答案变化。');
    await render(0);
  };
  const render = async (index) => {
    const row = rows[index];
    if (!row) return;
    $('comparison-meta').textContent = row.board.boardSize + ' 路 · ' + (row.board.nextPlayer === 'black' ? '黑先' : '白先') + ' · ' + row.board.stones.length + ' 子';
    $('comparison-v4-version').textContent = row.models.evolutionV4.model.version;
    $('comparison-v4-primary').textContent = '主旨：' + String(row.models.evolutionV4.primaryConcept || '未识别');
    const roles = $('comparison-v4-roles');
    roles.replaceChildren();
    (row.models.evolutionV4.conceptRoles || []).slice(0, 8).forEach(item => {
      const confidence = Number(item.roleConfidence ?? item.primaryConfidence ?? 0);
      roles.append(make('p', 'comparison-prediction', item.concept + ' · ' + item.role + ' · ' + (confidence * 100).toFixed(1) + '%'));
    });
    $('comparison-plm-version').textContent = row.models.plm.modelVersion;
    const predictions = $('comparison-plm-predictions');
    predictions.replaceChildren();
    row.models.plm.predictions.filter(item => item.predicted).sort((a,b) => b.probability-a.probability).slice(0, 10).forEach(item => {
      predictions.append(make('p', 'comparison-prediction', item.concept + ' · ' + (item.probability * 100).toFixed(1) + '% · 训练题 ' + item.trainingProblemCount));
    });
    if (!predictions.childElementCount) predictions.append(make('p', 'muted', '本题没有超过模型判定阈值的标签。'));
    $('comparison-reference').textContent = (row.reference.verifiedTags || []).join('、') || '无教师确认标签';
    try {
      $('comparison-board').src = await window.miniapp.puzzle.render(row.board);
    } catch (error) {
      $('comparison-board').removeAttribute('src');
      setStatus(error instanceof Error ? error.message : String(error), true);
    }
  };
  tab.addEventListener('click', () => {
    switchPage(tab);
    if (!loaded) load().catch(error => setStatus(error.message || String(error), true));
  });
  $('comparison-reload').addEventListener('click', () => {
    loaded = false;
    load().catch(error => setStatus(error.message || String(error), true));
  });
  $('comparison-problem').addEventListener('change', event => render(Number(event.target.value)));
  $('say-tab').addEventListener('click', () => switchPage($('say-tab')));
  $('history-tab').addEventListener('click', () => switchPage($('history-tab')));
})();