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
  const HISTORY_KEY = 'ai-say-problem.history.v1';
  const HISTORY_LIMIT = 30;
  let currentPosition = null;
  let history = [];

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
    status.textContent = message;
  };

  const formatDate = (timestamp) => new Date(timestamp).toLocaleString('zh-CN', {
    month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit'
  });

  const copyText = async (text) => {
    await window.miniapp.clipboard.writeText(text);
  };

  const buildCopyText = (item) => [
    'AI说题分析',
    '时间：' + new Date(item.createdAt).toLocaleString('zh-CN'),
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

  const renderHistory = () => {
    historyCount.textContent = String(history.length);
    historyList.replaceChildren();
    if (!history.length) {
      const empty = document.createElement('p');
      empty.className = 'history-empty';
      empty.textContent = '还没有说题记录。完成一次 AI 分析后会自动保存。';
      historyList.append(empty);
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
      const copy = document.createElement('button');
      copy.className = 'history-copy';
      copy.textContent = '复制分析';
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
          window.setTimeout(() => { copy.textContent = '复制分析'; }, 1600);
        }
      });
      actions.append(copy);
      card.append(head, preview, actions);
      historyList.append(card);
    });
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

  const saveHistory = async (analysis) => {
    const item = {
      id: String(Date.now()) + '-' + Math.random().toString(36).slice(2, 7),
      createdAt: Date.now(),
      type: type.value,
      difficulty: difficulty.value,
      position: currentPosition,
      analysis
    };
    history = [item, ...history].slice(0, HISTORY_LIMIT);
    renderHistory();
    try {
      await window.miniapp.storage.set(HISTORY_KEY, history);
    } catch {
      status.textContent = '分析已完成，但历史记录保存失败；可先复制本次结果。';
    }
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

  analyzeButton.addEventListener('click', async () => {
    if (!currentPosition) return;
    analyzeButton.disabled = true;
    analysisPanel.hidden = false;
    analysisContent.textContent = '正在分析当前棋盘……';
    setBusy(true, 'AI 正在观察局面……');
    try {
      const result = await window.miniapp.llm.execute({
        prompt: [
          '你是一名围棋棋盘读题观察员。你只负责理解和描述当前局面，不负责解题。',
          '只根据本次输入回答，不要调用工具，不要查询外部信息，也不要使用其他题目资料。',
          '输入是结构化棋盘数据：boardSize 为棋盘路数；nextPlayer 为当前轮到的一方；stones 是棋子坐标数组，x 从左向右、y 从上向下，坐标从 0 开始。',
          '请先准确理解棋盘上的黑白棋分布，再用简洁中文输出以下四部分：',
          '一、局面描述：客观描述棋形和棋子分布。',
          '二、关键区域：指出值得关注的局部区域，并说明原因；坐标判断不确定时不要编造。',
          '三、可能题目意图：只提出有限的可能性，不要断言题目类型或目标。',
          '四、可能考点：说明局面可能涉及的围棋知识点。',
          '严格禁止给出答案、推荐着点、下一手、变化图或解题步骤；不要落子，不要假设输入中不存在的棋子。',
          '若无法从局面判断某项内容，请明确说明不确定。不要声称看到了图片或 SGF。'
        ].join('\n'),
        input: currentPosition
      });
      const analysis = result.text || '模型没有返回可显示的分析内容。';
      analysisContent.textContent = analysis;
      await saveHistory(analysis);
      setBusy(false, '分析完成。已自动保存到说题历史。');
    } catch (error) {
      analysisContent.textContent = error instanceof Error ? error.message : 'AI 分析失败。';
      setBusy(false, 'AI 分析失败，请重试。');
    }
    analyzeButton.disabled = false;
  });

  loadHistory();
})();
