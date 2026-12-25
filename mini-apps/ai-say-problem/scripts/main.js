(() => {
  const $ = (id) => document.getElementById(id);
  const type = $('type');
  const difficulty = $('difficulty');
  const randomButton = $('random');
  const analyzeButton = $('analyze');
  const positionPanel = $('position');
  const boardImage = $('board');
  const positionMeta = $('position-meta');
  const analysisPanel = $('analysis');
  const analysisContent = $('analysis-content');
  const historyList = $('history-list');
  const historyCount = $('history-count');
  const status = $('status');
  const sayTab = $('say-tab');
  const historyTab = $('history-tab');
  const sayPage = $('say-page');
  const historyPage = $('history-page');
  const detailPanel = $('history-detail');
  const detailBoard = $('history-board');
  const detailMeta = $('history-detail-meta');
  const detailAnalysis = $('history-detail-analysis');
  const rerunButton = $('history-rerun');
  const HISTORY_KEY = 'ai-say-problem.history.v1';
  const HISTORY_LIMIT = 30;
  let currentPosition = null;
  let history = [];
  let selectedHistoryId = null;

  const switchTab = (name) => {
    const showSay = name === 'say';
    sayTab.classList.toggle('active', showSay);
    historyTab.classList.toggle('active', !showSay);
    sayTab.setAttribute('aria-selected', String(showSay));
    historyTab.setAttribute('aria-selected', String(!showSay));
    sayPage.hidden = !showSay;
    historyPage.hidden = showSay;
  };
  sayTab.addEventListener('click', () => switchTab('say'));
  historyTab.addEventListener('click', () => switchTab('history'));

  for (let k = 15; k >= 1; k--) {
    const option = document.createElement('option');
    option.value = k + 'K';
    option.textContent = k + 'K';
    difficulty.append(option);
  }
  for (let d = 1; d <= 7; d++) {
    const option = document.createElement('option');
    option.value = d + 'D';
    option.textContent = d + 'D';
    difficulty.append(option);
  }

  const setBusy = (busy, message) => {
    randomButton.disabled = busy;
    analyzeButton.disabled = busy || !currentPosition;
    rerunButton.disabled = busy || !selectedHistoryId;
    status.textContent = message;
  };

  const formatDate = (timestamp) => new Date(timestamp).toLocaleString('zh-CN', {
    year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit'
  });
  const copyText = async (text) => window.miniapp.clipboard.writeText(text);

  const buildCopyText = (item) => [
    'AI说题分析',
    '时间：' + formatDate(item.createdAt),
    '题型筛选：' + (item.type || '全部题型'),
    '难度筛选：' + (item.difficulty || '全部难度'),
    '棋盘：' + item.position.boardSize + ' 路，' + (item.position.nextPlayer === 'black' ? '黑先' : '白先'),
    '棋子数：' + item.position.stones.length,
    '',
    '提交给 AI 的局面数据：',
    JSON.stringify(item.position, null, 2),
    '',
    'AI 分析：',
    item.analysis
  ].join('\n');

  const boardDataUrl = (position) => {
    const size = Number(position.boardSize) || 9;
    const pad = 24;
    const cell = 36;
    const extent = pad * 2 + cell * (size - 1);
    const lines = Array.from({ length: size }, (_, i) => {
      const p = pad + i * cell;
      return '<line x1="' + pad + '" y1="' + p + '" x2="' + (extent - pad) + '" y2="' + p + '"/>' +
        '<line x1="' + p + '" y1="' + pad + '" x2="' + p + '" y2="' + (extent - pad) + '"/>';
    }).join('');
    const stones = position.stones.map(stone => {
      const x = pad + Number(stone.x) * cell;
      const y = pad + Number(stone.y) * cell;
      return '<circle cx="' + x + '" cy="' + y + '" r="' + (cell * .43) + '" fill="' +
        (stone.color === 'black' ? '#171917' : '#fff') + '" stroke="#282820" stroke-width="1.2"/>';
    }).join('');
    const svg = '<svg xmlns="http://www.w3.org/2000/svg" width="' + extent + '" height="' + extent +
      '" viewBox="0 0 ' + extent + ' ' + extent + '"><rect width="100%" height="100%" rx="8" fill="#dfb978"/>' +
      '<g stroke="#59482f" stroke-width="1.25">' + lines + '</g>' + stones + '</svg>';
    return 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg);
  };

  const showHistoryDetail = (item) => {
    selectedHistoryId = item.id;
    detailPanel.hidden = false;
    detailBoard.src = boardDataUrl(item.position);
    detailMeta.textContent = formatDate(item.createdAt) + ' · ' +
      (item.type || '全部题型') + ' · ' + (item.difficulty || '全部难度') + ' · ' +
      item.position.boardSize + ' 路 · ' + (item.position.nextPlayer === 'black' ? '黑先' : '白先');
    detailAnalysis.textContent = item.analysis;
    rerunButton.disabled = false;
    detailPanel.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  const renderHistory = () => {
    historyCount.textContent = String(history.length);
    historyList.replaceChildren();
    if (!history.length) {
      const empty = document.createElement('p');
      empty.className = 'history-empty';
      empty.textContent = '还没有说题记录。完成一次 AI 分析后会自动保存。';
      historyList.append(empty);
      detailPanel.hidden = true;
      return;
    }
    history.forEach((item) => {
      const card = document.createElement('article');
      card.className = 'history-item';
      const head = document.createElement('div');
      head.className = 'history-item-head';
      const date = document.createElement('span');
      date.className = 'history-date';
      date.textContent = formatDate(item.createdAt);
      const tags = document.createElement('span');
      tags.className = 'history-tags';
      tags.textContent = [item.type || '全部题型', item.difficulty || '全部难度'].join(' · ');
      head.append(date, tags);
      const preview = document.createElement('p');
      preview.className = 'history-preview';
      preview.textContent = item.analysis;
      const actions = document.createElement('div');
      actions.className = 'history-actions';
      const open = document.createElement('button');
      open.className = 'history-open';
      open.textContent = '查看题目与分析';
      open.addEventListener('click', () => showHistoryDetail(item));
      const copy = document.createElement('button');
      copy.className = 'history-copy';
      copy.textContent = '复制完整记录';
      copy.addEventListener('click', async () => {
        copy.disabled = true;
        try {
          await copyText(buildCopyText(item));
          copy.textContent = '已复制';
        } catch (error) {
          status.textContent = error instanceof Error ? error.message : '复制失败，请重试。';
          copy.textContent = '复制失败';
        } finally {
          copy.disabled = false;
          window.setTimeout(() => { copy.textContent = '复制完整记录'; }, 1600);
        }
      });
      actions.append(open, copy);
      card.append(head, preview, actions);
      historyList.append(card);
    });
    if (selectedHistoryId) {
      const selected = history.find(item => item.id === selectedHistoryId);
      if (selected) {
        detailBoard.src = boardDataUrl(selected.position);
        detailMeta.textContent = formatDate(selected.createdAt) + ' · ' +
          (selected.type || '全部题型') + ' · ' + (selected.difficulty || '全部难度') + ' · ' +
          selected.position.boardSize + ' 路 · ' + (selected.position.nextPlayer === 'black' ? '黑先' : '白先');
        detailAnalysis.textContent = selected.analysis;
      }
    }
  };

  const loadHistory = async () => {
    try {
      const saved = await window.miniapp.storage.get(HISTORY_KEY);
      history = Array.isArray(saved) ? saved.filter(item =>
        item && typeof item.analysis === 'string' && item.position &&
        Array.isArray(item.position.stones) && Number.isFinite(item.createdAt)
      ).slice(0, HISTORY_LIMIT) : [];
    } catch {
      history = [];
      status.textContent = '历史记录暂时无法读取，本次分析仍可正常使用。';
    }
    renderHistory();
  };

  const saveHistory = async (analysis, position, metadata) => {
    const item = {
      id: String(Date.now()) + '-' + Math.random().toString(36).slice(2, 7),
      createdAt: Date.now(),
      type: metadata.type || '',
      difficulty: metadata.difficulty || '',
      position,
      analysis
    };
    history = [item, ...history].slice(0, HISTORY_LIMIT);
    selectedHistoryId = item.id;
    renderHistory();
    try {
      await window.miniapp.storage.set(HISTORY_KEY, history);
    } catch {
      status.textContent = '分析已完成，但历史记录保存失败；可先复制本次结果。';
    }
    return item;
  };

  const analysisPrompt = [
    '你是一名围棋老师。请根据输入的棋盘数据，独立读懂当前局面，并向学生讲清楚最重要的棋理。',
    '先判断棋盘上实际发生了什么，再说明关键着法、局部变化及其原因。请以棋盘为依据，不要猜测题目类型或难度，也不要罗列与当前局面无关的棋理。',
    '坐标从 0 开始，x 从左向右，y 从上向下。若有无法确定的判断，请说明具体原因。'
  ].join('\\n');

  const runAnalysis = async (position, metadata, fromHistory) => {
    randomButton.disabled = true;
    analyzeButton.disabled = true;
    rerunButton.disabled = true;
    if (fromHistory) {
      detailAnalysis.textContent = 'AI 正在重新分析这道题……';
    } else {
      analysisPanel.hidden = false;
      analysisContent.textContent = '正在分析当前棋盘……';
    }
    setBusy(true, 'AI 正在逐块检查棋形和气数……');
    try {
      const result = await window.miniapp.llm.execute({
        prompt: analysisPrompt,
        input: {
          boardSize: position.boardSize,
          nextPlayer: position.nextPlayer,
          stones: position.stones.map(stone => ({ x: stone.x, y: stone.y, color: stone.color }))
        }
      });
      const analysis = result.text || '模型没有返回可显示的分析内容。';
      await saveHistory(analysis, position, metadata);
      if (fromHistory) {
        detailAnalysis.textContent = analysis;
      } else {
        analysisContent.textContent = analysis;
      }
      setBusy(false, '分析完成。已自动保存到说题历史。');
    } catch (error) {
      const message = error instanceof Error ? error.message : 'AI 分析失败。';
      if (fromHistory) detailAnalysis.textContent = message;
      else analysisContent.textContent = message;
      setBusy(false, 'AI 分析失败，请重试。');
    }
    randomButton.disabled = false;
    analyzeButton.disabled = !currentPosition;
    rerunButton.disabled = !selectedHistoryId;
  };

  randomButton.addEventListener('click', async () => {
    currentPosition = null;
    analyzeButton.disabled = true;
    analysisPanel.hidden = true;
    positionPanel.hidden = true;
    analysisContent.textContent = '';
    setBusy(true, '正在从内置题库随机取题……');
    try {
      const result = await window.miniapp.puzzle.random({
        type: type.value || undefined,
        difficulty: difficulty.value || undefined
      });
      currentPosition = {
        boardSize: result.boardSize,
        nextPlayer: result.nextPlayer,
        stones: result.stones
      };
      boardImage.src = result.imageDataUrl;
      positionMeta.textContent = result.boardSize + ' 路棋盘 · ' +
        (result.nextPlayer === 'black' ? '黑先' : '白先') + ' · ' + result.stones.length + ' 子';
      positionPanel.hidden = false;
      analyzeButton.disabled = false;
      setBusy(false, '棋盘已就绪。点击「AI 说题」观察模型能否读懂局面。');
    } catch (error) {
      setBusy(false, error instanceof Error ? error.message : '取题失败，请重试。');
    }
  });

  analyzeButton.addEventListener('click', () => {
    if (currentPosition) runAnalysis(currentPosition, { type: type.value, difficulty: difficulty.value }, false);
  });

  rerunButton.addEventListener('click', () => {
    const item = history.find(entry => entry.id === selectedHistoryId);
    if (item) runAnalysis(item.position, { type: item.type, difficulty: item.difficulty }, true);
  });

  loadHistory();
})();