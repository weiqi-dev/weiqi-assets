(() => {
  const $ = (id) => document.getElementById(id);
  const randomButton = $('random');
  const analyzeButton = $('analyze');
  const explanationModeSelect = $('explanation-mode');
  const selectedExplanationMode = () => explanationModeSelect?.value === 'detailed' ? 'detailed' : 'summary';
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
  const modelButton = $('model-button');
  if (modelButton) {
    modelButton.addEventListener('click', () => window.miniapp?.explainer?.openModelDialog?.());
  }
  const APP_VERSION = '1.0.53';

  const TYPE_OPTIONS = ['布局', '死活', '官子', '中盘', '对杀', '手筋', '棋理'];
  const DIFFICULTY_OPTIONS = [
    ...Array.from({ length: 15 }, (_, index) => (15 - index) + 'K'),
    ...Array.from({ length: 7 }, (_, index) => (index + 1) + 'D')
  ];
  const createMultiSelect = ({ host, label, options, allLabel }) => {
    const selected = new Set(options);
    let open = false;
    host.classList.add('multi-select');
    host.setAttribute('aria-expanded', 'false');
    const trigger = document.createElement('button');
    trigger.type = 'button';
    trigger.className = 'multi-select-trigger';
    trigger.setAttribute('aria-haspopup', 'listbox');
    trigger.setAttribute('aria-labelledby', label ? label.id : '');
    const valueNode = document.createElement('span');
    valueNode.className = 'multi-select-value';
    const arrow = document.createElement('span');
    arrow.className = 'multi-select-arrow';
    arrow.setAttribute('aria-hidden', 'true');
    arrow.textContent = '▾';
    trigger.append(valueNode, arrow);
    const panel = document.createElement('div');
    panel.className = 'multi-select-panel';
    panel.hidden = true;
    const actions = document.createElement('div');
    actions.className = 'multi-select-actions';
    const selectAll = document.createElement('button');
    selectAll.type = 'button';
    selectAll.textContent = '全选';
    const clearAll = document.createElement('button');
    clearAll.type = 'button';
    clearAll.textContent = '清空';
    actions.append(selectAll, clearAll);
    const optionList = document.createElement('div');
    optionList.className = 'multi-select-options';
    optionList.setAttribute('role', 'listbox');
    optionList.setAttribute('aria-multiselectable', 'true');
    optionList.setAttribute('aria-label', allLabel);
    const optionButtons = new Map();
    options.forEach(option => {
      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'multi-select-option';
      button.setAttribute('role', 'option');
      button.dataset.value = option;
      button.setAttribute('aria-selected', 'true');
      const check = document.createElement('span');
      check.className = 'multi-select-check';
      check.setAttribute('aria-hidden', 'true');
      check.textContent = '✓';
      const text = document.createElement('span');
      text.textContent = option;
      button.append(check, text);
      button.addEventListener('click', () => {
        if (selected.has(option)) selected.delete(option);
        else selected.add(option);
        sync();
      });
      optionButtons.set(option, button);
      optionList.append(button);
    });
    panel.append(actions, optionList);
    host.append(trigger, panel);
    const setOpen = (next) => {
      open = next;
      host.setAttribute('aria-expanded', String(open));
      panel.hidden = !open;
      if (open) optionList.querySelector('[aria-selected="true"]')?.focus();
    };
    const sync = () => {
      const allSelected = selected.size === options.length;
      valueNode.textContent = allSelected ? allLabel : (selected.size ? '已选 ' + selected.size + ' 项' : '未选择');
      options.forEach(option => {
        optionButtons.get(option).setAttribute('aria-selected', String(selected.has(option)));
      });
      selectAll.disabled = allSelected;
      clearAll.disabled = selected.size === 0;
    };
    const values = () => options.filter(option => selected.has(option));
    const isAll = () => selected.size === options.length;
    trigger.addEventListener('click', () => setOpen(!open));
    selectAll.addEventListener('click', () => { options.forEach(option => selected.add(option)); sync(); });
    clearAll.addEventListener('click', () => { selected.clear(); sync(); });
    optionList.addEventListener('keydown', (event) => {
      const buttons = Array.from(optionButtons.values());
      const index = buttons.indexOf(document.activeElement);
      if (event.key === 'ArrowDown') {
        event.preventDefault();
        buttons[(index + 1) % buttons.length]?.focus();
      } else if (event.key === 'ArrowUp') {
        event.preventDefault();
        buttons[(index - 1 + buttons.length) % buttons.length]?.focus();
      } else if (event.key === 'Home') {
        event.preventDefault();
        buttons[0]?.focus();
      } else if (event.key === 'End') {
        event.preventDefault();
        buttons[buttons.length - 1]?.focus();
      }
    });
    document.addEventListener('click', (event) => {
      if (open && !host.contains(event.target)) setOpen(false);
    });
    document.addEventListener('keydown', (event) => {
      if (event.key === 'Escape' && open) {
        setOpen(false);
        trigger.focus();
      }
    });
    sync();
    return { values, isAll };
  };
  const typeSelect = createMultiSelect({
    host: $('type-select'),
    label: $('type-label'),
    options: TYPE_OPTIONS,
    allLabel: '全部题型'
  });
  const difficultySelect = createMultiSelect({
    host: $('difficulty-select'),
    label: $('difficulty-label'),
    options: DIFFICULTY_OPTIONS,
    allLabel: '全部难度'
  });
  const formatFilterValue = (value, allLabel) => {
    if (Array.isArray(value)) return value.length ? value.join('、') : allLabel;
    return value || allLabel;
  };
  const filterMetadata = () => ({
    type: typeSelect.isAll() ? '' : typeSelect.values(),
    difficulty: difficultySelect.isAll() ? '' : difficultySelect.values()
  });
  const randomFilterParams = () => {
    const metadata = filterMetadata();
    const pick = list => list.length ? list[Math.floor(Math.random() * list.length)] : undefined;
    return {
      type: pick(metadata.type),
      difficulty: pick(metadata.difficulty)
    };
  };

  const dashboardOverlay = document.createElement('div');
  dashboardOverlay.className = 'dashboard-overlay';
  dashboardOverlay.hidden = true;
  dashboardOverlay.innerHTML = '<section class="dashboard-dialog" role="dialog" aria-modal="true" aria-labelledby="dashboard-title"><header class="dashboard-header"><div><h2 id="dashboard-title">V3 进化看板</h2><p class="dashboard-subtitle">训练与真实使用反馈统计</p></div><div class="dashboard-header-actions"><button type="button" class="dashboard-refresh">刷新</button><button type="button" class="dashboard-close" aria-label="关闭">×</button></div></header><div class="dashboard-current-model"></div><div class="dashboard-content"><p class="dashboard-loading">正在读取项目数据…</p></div><p class="dashboard-updated"></p></section>';
  document.body.append(dashboardOverlay);
  const dashboardContent = dashboardOverlay.querySelector('.dashboard-content');
  const dashboardModel = dashboardOverlay.querySelector('.dashboard-current-model');
  const dashboardUpdated = dashboardOverlay.querySelector('.dashboard-updated');
  const dashboardClose = () => { dashboardOverlay.hidden = true; };
  dashboardOverlay.querySelector('.dashboard-close').addEventListener('click', dashboardClose);
  dashboardOverlay.addEventListener('click', event => { if (event.target === dashboardOverlay) dashboardClose(); });
  document.addEventListener('keydown', event => { if (event.key === 'Escape' && !dashboardOverlay.hidden) dashboardClose(); });
  const dashboardFetchFile = path => window.miniapp.github.readFile(path);
  const dashboardFiles = value => Array.isArray(value) ? value.filter(file => file.type === 'file' && file.name.endsWith('.json')) : [];
  const dashboardMetric = (label, value) => {
    const node = document.createElement('div');
    node.className = 'dashboard-metric';
    const number = document.createElement('strong');
    number.textContent = String(value);
    const caption = document.createElement('span');
    caption.textContent = label;
    node.append(number, caption);
    return node;
  };
  const dashboardSection = (title, children, fullWidth = false) => {
    const section = document.createElement('section');
    section.className = 'dashboard-section';
    const heading = document.createElement('h3');
    heading.textContent = title;
    const body = document.createElement('div');
    body.className = 'dashboard-section-body' + (fullWidth ? ' is-full-width' : '');
    children.forEach(child => body.append(child));
    section.append(heading, body);
    return section;
  };
  const dashboardOpen = async modelIdentity => {
    dashboardOverlay.hidden = false;
    dashboardModel.textContent = '本次说题模型：' + (modelIdentity || '尚无运行时模型记录');
    dashboardContent.replaceChildren();
    const loading = document.createElement('p');
    loading.className = 'dashboard-loading';
    loading.textContent = '正在读取项目数据…';
    dashboardContent.append(loading);
    dashboardUpdated.textContent = '';
    try {
      const [inbox, reviews, feedbackFilesRaw, predictionFilesRaw, candidatesRaw, runsData, targetsText] = await Promise.all([
        window.miniapp.github.listDirectory('teacher/inbox'),
        window.miniapp.github.listDirectory('teacher/reviews'),
        window.miniapp.github.listDirectory('teacher/experience/feedback'),
        window.miniapp.github.listDirectory('teacher/experience/predictions'),
        window.miniapp.github.listDirectory('models/candidates-v3'),
        window.miniapp.github.listWorkflowRuns(20),
        dashboardFetchFile('data/labels/accepted-targets-v3.jsonl')
      ]);
      const inboxFiles = dashboardFiles(inbox);
      const reviewFiles = dashboardFiles(reviews);
      const feedbackFiles = dashboardFiles(feedbackFilesRaw);
      const predictionFiles = dashboardFiles(predictionFilesRaw);
      const reviewedIds = new Set(reviewFiles.map(file => file.name.replace(/\.json$/, '')));
      const reviewedSubmissions = inboxFiles.filter(file => reviewedIds.has(file.name.replace(/\.json$/, ''))).length;
      const acceptedCount = targetsText.split('\n').filter(line => line.trim()).length;
      const feedbackRecords = await Promise.all(feedbackFiles.map(async file => JSON.parse(await dashboardFetchFile(file.path))));
      const correctCount = feedbackRecords.filter(record => record.verdict === 'correct').length;
      const incorrectCount = feedbackRecords.filter(record => record.verdict === 'incorrect').length;
      const candidateFolders = (Array.isArray(candidatesRaw) ? candidatesRaw : []).filter(item => item.type === 'dir').sort((a,b) => b.name.localeCompare(a.name));
      const candidateReports = await Promise.all(candidateFolders.map(async folder => {
        try {
          const report = JSON.parse(await dashboardFetchFile('models/candidates-v3/' + folder.name + '/training-report.json'));
          return report;
        } catch { return null; }
      }));
      const reports = candidateReports.filter(Boolean).sort((a,b) => String(b.createdAt || '').localeCompare(String(a.createdAt || '')));
      const latestRun = (runsData.workflow_runs || []).filter(run => /v3.*(candidate|training)|candidate.*v3/i.test(run.name || '')).sort((a,b) => String(b.created_at).localeCompare(String(a.created_at)))[0];
      const modelSection = document.createElement('div');
      modelSection.className = 'dashboard-model-list';
      if (!reports.length) {
        const empty = document.createElement('p');
        empty.textContent = '暂无已发布的训练候选模型。';
        modelSection.append(empty);
      } else {
        reports.forEach(report => {
          const row = document.createElement('div');
          row.className = 'dashboard-model-row';
          const name = document.createElement('strong');
          name.textContent = (report.modelId || 'weiqi-explainer') + ' · ' + (report.modelVersion || '版本未知');
          const detail = document.createElement('span');
          const statusText = report.generalizationQualified ? '泛化评估通过' : (report.generalizationEvaluated ? '已评估，仍需提升' : '尚未完成泛化评估');
          const score = Number.isFinite(report.heldOutScore) ? ' · 留出集得分 ' + (report.heldOutScore * 100).toFixed(1) + '%' : '';
          detail.textContent = statusText + score + ' · ' + (report.problemCount || 0) + ' 道题';
          row.append(name, detail);
          modelSection.append(row);
        });
      }
      const runInfo = document.createElement('p');
      runInfo.className = 'dashboard-run-info';
      if (latestRun) {
        const runStatus = latestRun.status === 'in_progress' || latestRun.status === 'queued'
          ? '训练任务进行中'
          : (latestRun.conclusion === 'success' ? '最近训练任务成功' : '最近训练任务：' + (latestRun.conclusion || latestRun.status));
        runInfo.textContent = runStatus + ' · ' + new Date(latestRun.updated_at || latestRun.created_at).toLocaleString('zh-CN');
      } else runInfo.textContent = '暂未找到 V3 训练任务记录。';
      modelSection.prepend(runInfo);
      const trainingMetrics = [
        dashboardMetric('机器人提交题目', inboxFiles.length),
        dashboardMetric('已审核题目', reviewedSubmissions),
        dashboardMetric('待审核题目', Math.max(0, inboxFiles.length - reviewedSubmissions)),
        dashboardMetric('已纳入训练目标', acceptedCount)
      ];
      const feedbackMetrics = [
        dashboardMetric('用户反馈题目', feedbackFiles.length),
        dashboardMetric('标记正确', correctCount),
        dashboardMetric('标记错误', incorrectCount),
        dashboardMetric('已记录说题', predictionFiles.length)
      ];
      dashboardContent.replaceChildren(
        dashboardSection('训练题目统计', trainingMetrics),
        dashboardSection('用户反馈统计', feedbackMetrics),
        dashboardSection('机器人训练版本', [modelSection], true)
      );
      dashboardUpdated.textContent = '数据来自 GitHub · 更新于 ' + new Date().toLocaleString('zh-CN');
    } catch (error) {
      dashboardContent.replaceChildren();
      const message = document.createElement('p');
      message.className = 'dashboard-error';
      message.textContent = '看板数据暂时无法读取，请检查网络后重试。' + (error?.message ? '（' + error.message + '）' : '');
      const retry = document.createElement('button');
      retry.type = 'button';
      retry.className = 'dashboard-retry';
      retry.textContent = '重新加载';
      retry.addEventListener('click', () => void dashboardOpen(modelIdentity));
      dashboardContent.append(message, retry);
    }
  };
  dashboardOverlay.querySelector('.dashboard-refresh').addEventListener('click', () => void dashboardOpen(dashboardModel.textContent.replace('本次说题模型：', '')));

  const feedbackActions = document.createElement('div');
  feedbackActions.className = 'feedback-actions';
  const feedbackStatus = document.createElement('p');
  feedbackStatus.className = 'feedback-status';
  analysisPanel.append(feedbackActions, feedbackStatus);
  const structuredDetails = document.createElement('details');
  structuredDetails.className = 'structured-details';
  const structuredSummary = document.createElement('summary');
  structuredSummary.textContent = '实验模型结构化理解';
  const structuredContent = document.createElement('pre');
  structuredDetails.append(structuredSummary, structuredContent);
  analysisPanel.append(structuredDetails);
  const modelMeta = document.createElement('p');
  modelMeta.className = 'model-meta';
  analysisPanel.append(modelMeta);
  const historyFeedbackActions = document.createElement('div');
  historyFeedbackActions.className = 'feedback-actions';
  const historyFeedbackStatus = document.createElement('p');
  historyFeedbackStatus.className = 'feedback-status';
  detailPanel.append(historyFeedbackActions, historyFeedbackStatus);
  const historyStructuredDetails = document.createElement('details');
  historyStructuredDetails.className = 'structured-details';
  const historyStructuredSummary = document.createElement('summary');
  historyStructuredSummary.textContent = '实验模型结构化理解';
  const historyStructuredContent = document.createElement('pre');
  historyStructuredDetails.append(historyStructuredSummary, historyStructuredContent);
  detailPanel.append(historyStructuredDetails);
  const historyModelMeta = document.createElement('p');
  historyModelMeta.className = 'model-meta';
  detailPanel.append(historyModelMeta);
  const HISTORY_KEY = 'ai-say-problem.history.v1';
  const HISTORY_LIMIT = 30;
  let currentPosition = null;
  let currentPuzzle = null;
  let history = [];
  let selectedHistoryId = null;
  let githubConfigured = false;
  let githubStatusChecked = false;
  let githubStatusPromise = null;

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
  $('history-detail-close').addEventListener('click', () => {
    detailPanel.hidden = true;
    selectedHistoryId = null;
  });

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
    '解说方式：' + (item.explanationMode === 'detailed' ? '详细解说' : '归纳性解说'),
    '题型筛选：' + formatFilterValue(item.type, '全部题型'),
    '难度筛选：' + formatFilterValue(item.difficulty, '全部难度'),
    '棋盘：' + item.position.boardSize + ' 路，' + (item.position.nextPlayer === 'black' ? '黑先' : '白先'),
    '棋子数：' + item.position.stones.length,
    '题目 ID：' + (item.puzzle?.problemId || '未知'),
    '',
    '完整原题与变化：',
    JSON.stringify(problemSnapshot(item), null, 2),
    '',
    '模型信息：',
    JSON.stringify(item.model || {}, null, 2),
    '',
    '提交给实验模型的局面数据：',
    JSON.stringify(item.position, null, 2),
    '',
    '模型结构化理解：',
    JSON.stringify(item.structuredOutput || null, null, 2),
    '',
    'LLM 翻译模型：',
    JSON.stringify(item.translationModel || {}, null, 2),
    '',
    'LLM 翻译说题：',
    item.analysis,
    '',
    '用户反馈：',
    item.feedback || '尚未评价',
    '用户补充意见：',
    item.feedbackComment || '无'
  ].join('\n');

  let activeCoordinate = null;
  const coordinatePoint = (value, boardSize) => {
    const normalized = String(value).replace(/[（]/g, '(').replace(/[）]/g, ')').replace(/[，、]/g, ',');
    const match = /^\(\s*(\d{1,2})\s*,\s*(\d{1,2})\s*\)$/.exec(normalized);
    if (!match) return null;
    const x = Number(match[1]), y = Number(match[2]);
    return x >= 0 && x < boardSize && y >= 0 && y < boardSize ? { x, y } : null;
  };
  const normalizeCoordinateText = (value, boardSize) => {
    const size = Number(boardSize) || 0;
    const format = (raw, xValue, yValue) => {
      const x = Number(xValue), y = Number(yValue);
      return Number.isInteger(x) && Number.isInteger(y) && x >= 0 && x < size && y >= 0 && y < size
        ? '(' + x + ', ' + y + ')'
        : raw;
    };
    let text = String(value ?? '');
    text = text.replace(/[（(]\s*(\d{1,2})\s*[,，、]\s*(\d{1,2})\s*[）)]/g,
      (match, x, y) => format(match, x, y));
    text = text.replace(/((?:坐标(?:为|是)?|落点(?:在|为)?|下在|下于|落在|位于|点位(?:为|是)?|位置(?:在|为)?|交叉点(?:为|是)?|在)\s*)(\d{1,2})\s*[,，]\s*(\d{1,2})(?=\s*(?:处|点|交叉点|落子|下子|上|的|，|。|；|;|$))/g,
      (match, prefix, x, y) => prefix + format(match.slice(prefix.length), x, y));
    text = text.replace(/\bx\s*[=:：]\s*(\d{1,2})\s*[,，;]\s*y\s*[=:：]\s*(\d{1,2})\b/gi,
      (match, x, y) => format(match, x, y));
    // 最后一遍审查：所有合法括号坐标统一成 ASCII 半角的 (x, y)。
    text = text.replace(/[（(]\s*(\d{1,2})\s*[,，、]\s*(\d{1,2})\s*[）)]/g,
      (match, x, y) => format(match, x, y));
    return text;
  };
  const renderBoard = async (element, position, highlight = null) => {
    if (!element || !position) return;
    const requestId = (element._boardRenderRequest || 0) + 1;
    element._boardRenderRequest = requestId;
    element.replaceChildren();
    const loading = document.createElement('p');
    loading.className = 'board-unavailable';
    loading.textContent = '棋盘加载中…';
    element.append(loading);
    try {
      const imageDataUrl = await window.miniapp.puzzle.render({
        boardSize: position.boardSize,
        stones: position.stones
      });
      if (element._boardRenderRequest !== requestId) return;
      element.replaceChildren();
      const image = document.createElement('img');
      image.className = 'board-host-image';
      image.alt = (Number(position.boardSize) || 19) + ' 路围棋棋盘';
      image.src = imageDataUrl;
      element.append(image);
      const point = highlight ? coordinatePoint(highlight, Number(position.boardSize) || 19) : null;
      if (point) {
        const marker = document.createElement('span');
        const stone = position.stones.find(item => Number(item.x) === point.x && Number(item.y) === point.y);
        const puzzle = currentPosition === position ? currentPuzzle : history.find(item => item.position === position)?.puzzle;
        const playedMove = (puzzle?.variations || []).flatMap(variation => variation.moves || [])
          .find(move => move.kind === 'play' && move.x === point.x && move.y === point.y);
        const color = stone?.color || playedMove?.color || (position.nextPlayer === 'white' ? 'white' : 'black');
        const boardSize = Number(position.boardSize) || 19;
        marker.className = 'board-coordinate-highlight ' + color;
        marker.style.width = (50 / (boardSize + 1)) + '%';
        marker.style.left = ((point.x + 1) / (boardSize + 1) * 100) + '%';
        marker.style.top = ((point.y + 1) / (boardSize + 1) * 100) + '%';
        element.append(marker);
      }
    } catch {
      if (element._boardRenderRequest !== requestId) return;
      const error = document.createElement('p');
      error.className = 'board-unavailable';
      error.textContent = '棋盘暂时无法显示，请稍后重试。';
      element.replaceChildren(error);
    }
  };
  const appendInlineMarkdown = (parent,source,position,boardElement,onCoordinate) => {
    const pattern=/[（(]\s*\d{1,2}\s*[,，、]\s*\d{1,2}\s*[）)]|\*\*(.+?)\*\*|__(.+?)__|\*(.+?)\*|_(.+?)_|\x60([^\x60]+)\x60|~~(.+?)~~/g;
    let offset=0;
    for(const match of source.matchAll(pattern)){
      const index=match.index,token=match[0];parent.append(document.createTextNode(source.slice(offset,index)));
      if(/^[（(]/.test(token)){
        const pt=coordinatePoint(token,Number(position?.boardSize)||0);
        if(!pt)parent.append(document.createTextNode(token));
        else{
          const button=document.createElement('button');button.type='button';button.className='coordinate-link';button.textContent='('+pt.x+', '+pt.y+')';
          button.setAttribute('aria-label','在棋盘上定位 '+token);
          button.addEventListener('click',event=>{
            event.stopPropagation();activeCoordinate=token;
            if(onCoordinate)onCoordinate(token);else void renderBoard(boardElement,position,token);
            boardElement?.scrollIntoView({behavior:'smooth',block:'center'});
          });
          parent.append(button);
        }
      }else{
        const tag=match[1]||match[2]?'strong':match[3]||match[4]?'em':match[5]?'code':'del';
        const content=match[1]||match[2]||match[3]||match[4]||match[5]||match[6]||'';
        const node=document.createElement(tag);
        if (tag === 'code') node.textContent = content;
        else appendInlineMarkdown(node, content, position, boardElement, onCoordinate);
        parent.append(node);
      }
      offset=index+token.length;
    }
    parent.append(document.createTextNode(source.slice(offset)));
  };
  const renderAnalysisText = (element,value,position,boardElement=boardImage,onCoordinate=null) => {
    element.replaceChildren();
    const lines=String(value||'').replace(/\r/g,'').split('\n');
    let paragraph=null,list=null,listType='',codeLines=null;
    const closeParagraph=()=>{paragraph=null;},closeList=()=>{list=null;listType='';};
    const appendInline=(parent,text)=>appendInlineMarkdown(parent,text,position,boardElement,onCoordinate);
    for(const line of lines){
      const trimmed=line.trim();
      if(trimmed.startsWith(String.fromCharCode(96).repeat(3))){
        closeParagraph();closeList();
        if(codeLines){
          const pre=document.createElement('pre'),code=document.createElement('code');
          code.textContent=codeLines.join('\n');pre.append(code);element.append(pre);codeLines=null;
        }else codeLines=[];
        continue;
      }
      if(codeLines){codeLines.push(line);continue;}
      if(!trimmed){closeParagraph();closeList();continue;}
      const heading=/^(#{1,4})\s+(.+)$/.exec(trimmed);
      const bullet=/^[-*+]\s+(.+)$/.exec(trimmed),numbered=/^\d+[.)、]\s+(.+)$/.exec(trimmed);
      if(heading){
        closeList();closeParagraph();const h=document.createElement('h'+Math.min(4,heading[1].length));
        appendInline(h,heading[2]);element.append(h);continue;
      }
      if(bullet||numbered){
        closeParagraph();const kind=bullet?'ul':'ol';
        if(!list||listType!==kind){closeList();list=document.createElement(kind);listType=kind;element.append(list);}
        const li=document.createElement('li');appendInline(li,(bullet||numbered)[1]);list.append(li);continue;
      }
      if(/^>\s?/.test(trimmed)){
        closeList();closeParagraph();const quote=document.createElement('blockquote');
        appendInline(quote,trimmed.replace(/^>\s?/,''));element.append(quote);continue;
      }
      if(/^[-*_]{3,}$/.test(trimmed)){closeList();closeParagraph();element.append(document.createElement('hr'));continue;}
      closeList();
      if(!paragraph){paragraph=document.createElement('p');element.append(paragraph);}
      else paragraph.append(document.createElement('br'));
      appendInline(paragraph,trimmed);
    }
    if(codeLines){
      const pre=document.createElement('pre'),code=document.createElement('code');
      code.textContent=codeLines.join('\n');pre.append(code);element.append(pre);
    }
  };

  const showHistoryDetail = (item) => {
    selectedHistoryId = item.id;
    detailPanel.hidden = false;
    void renderBoard(detailBoard, item.position, activeCoordinate);
    detailMeta.textContent = formatDate(item.createdAt) + ' · ' + (item.explanationMode === 'detailed' ? '详细解说' : '归纳性解说') + ' · ' +
      (item.type || '全部题型') + ' · ' + (item.difficulty || '全部难度') + ' · ' +
      item.position.boardSize + ' 路 · ' + (item.position.nextPlayer === 'black' ? '黑先' : '白先');
    renderAnalysisText(detailAnalysis, item.analysis, item.position, detailBoard);
    renderStructuredOutput(item, historyStructuredDetails, historyStructuredContent);
    renderModelMeta(item, historyModelMeta);
    renderFeedback(item, historyFeedbackActions, historyFeedbackStatus);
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
      tags.textContent = [formatFilterValue(item.type, '全部题型'), formatFilterValue(item.difficulty, '全部难度'), item.feedback ? (item.feedback === 'correct' ? '已标正确' : '已标错误') : ''].filter(Boolean).join(' · ');
      head.append(date, tags);
      const preview = document.createElement('p');
      preview.className = 'history-preview';
      renderAnalysisText(preview, item.analysis, item.position, detailBoard, (coordinate) => { showHistoryDetail(item); void renderBoard(detailBoard, item.position, coordinate); });
      const remove = document.createElement('button');
      remove.className = 'history-delete';
      remove.type = 'button';
      remove.title = '删除这条历史记录';
      remove.setAttribute('aria-label', '删除这条历史记录');
      remove.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 7h16M9 7V4h6v3m3 0-.8 13H6.8L6 7m4 3v6m4-6v6"/></svg>';
      remove.addEventListener('click', async (event) => {
        event.stopPropagation();
        history = history.filter(entry => entry.id !== item.id);
        if (selectedHistoryId === item.id) {
          selectedHistoryId = null;
          detailPanel.hidden = true;
          rerunButton.disabled = true;
        }
        await persistHistory();
        renderHistory();
      });
      card.append(head, preview, remove);
      card.tabIndex = 0;
      card.setAttribute('role', 'button');
      card.setAttribute('aria-label', '查看 ' + formatDate(item.createdAt) + ' 的 AI 说题结果');
      card.addEventListener('click', (event) => {
        if (event.target.closest('.feedback-actions, .history-delete')) return;
        showHistoryDetail(item);
      });
      card.addEventListener('keydown', (event) => {
        if (event.target !== card) return;
        if (event.key === 'Enter' || event.key === ' ') {
          event.preventDefault();
          showHistoryDetail(item);
        }
      });
      historyList.append(card);
    });
    if (selectedHistoryId) {
      const selected = history.find(item => item.id === selectedHistoryId);
      if (selected) {
        void renderBoard(detailBoard, selected.position, activeCoordinate);
        detailMeta.textContent = formatDate(selected.createdAt) + ' · ' + (selected.explanationMode === 'detailed' ? '详细解说' : '归纳性解说') + ' · ' +
          formatFilterValue(selected.type, '全部题型') + ' · ' + formatFilterValue(selected.difficulty, '全部难度') + ' · ' +
          selected.position.boardSize + ' 路 · ' + (selected.position.nextPlayer === 'black' ? '黑先' : '白先');
        renderAnalysisText(detailAnalysis, selected.analysis, selected.position, detailBoard);
        renderStructuredOutput(selected, historyStructuredDetails, historyStructuredContent);
        renderModelMeta(selected, historyModelMeta);
        renderFeedback(selected, historyFeedbackActions, historyFeedbackStatus);
      }
    }
  };

  const problemSnapshot = (item) => {
    const puzzle = item.puzzle || {};
    return {
      problemId: puzzle.problemId || null,
      sourceReference: puzzle.sourceReference || null,
      title: puzzle.title || null,
      puzzleType: puzzle.puzzleType || item.type || null,
      difficulty: puzzle.difficulty || item.difficulty || null,
      date: puzzle.date || null,
      boardSize: item.position.boardSize,
      nextPlayer: item.position.nextPlayer,
      stones: item.position.stones,
      board: { size: item.position.boardSize, stones: item.position.stones },
      variations: Array.isArray(puzzle.variations) ? puzzle.variations.map(variation => ({
        ...variation,
        variationId: variation.variationId || variation.id
      })) : []
    };
  };

  const persistHistory = async (notifyOnFailure = false) => {
    try {
      const stored = history.map(({ prompt: _prompt, localHistorySaved: _localHistorySaved, ...item }) => ({ ...item }));
      const serialize = () => JSON.stringify(stored);
      let serialized = serialize();
      // 宿主单条小程序数据上限为 100000 字符。Prompt 可由 schemaVersion 重建，
      // 旧记录的结构化细节优先级低于可读说题正文和原题，因此按需压缩旧记录。
      for (let index = stored.length - 1; index > 0 && serialized.length > 90000; index--) {
        if (stored[index].structuredOutput) {
          delete stored[index].structuredOutput;
          serialized = serialize();
        }
      }
      while (serialized.length > 90000 && stored.length > 1) {
        stored.pop();
        serialized = serialize();
      }
      if (serialized.length > 90000 && stored[0]?.structuredOutput) {
        delete stored[0].structuredOutput;
        serialized = serialize();
      }
      if (serialized.length > 90000 && stored[0]?.puzzle?.variations) {
        stored[0].puzzle = { ...stored[0].puzzle, variations: [] };
        serialized = serialize();
      }
      if (serialized.length > 100000) throw new Error('当前历史记录内容超过本机存储上限');
      await window.miniapp.storage.set(HISTORY_KEY, stored);
      return true;
    } catch (error) {
      if (notifyOnFailure) {
        status.textContent = '本机历史写入失败；当前说题结果仍可查看，但可能无法在下次启动后恢复。';
      }
      return false;
    }
  };

  const renderFeedback = (item, container, message) => {
    container.replaceChildren();
    container.hidden = false;
    message.hidden = false;

    const makeVerdictButton = (verdict, label, icon) => {
      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'feedback-icon-button ' + (verdict === 'correct' ? 'feedback-correct' : 'feedback-incorrect');
      button.setAttribute('aria-label', label);
      button.title = label;
      button.innerHTML = icon;
      button.disabled = Boolean(item.feedback);
      button.classList.toggle('selected', item.feedback === verdict || (!item.feedback && item.feedbackDraft === verdict));
      button.addEventListener('click', () => {
        if (item.feedback) return;
        item.feedbackDraft = verdict;
        renderFeedback(item, container, message);
      });
      return button;
    };
    const actions = document.createElement('div');
    actions.className = 'feedback-icon-row';
    actions.append(
      makeVerdictButton('correct', 'Good：说题正确', '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7 10v11H3V10h4Zm0 0 5-7c1.7 0 2.5 1.2 2 2.8L13 10h5.2a2 2 0 0 1 1.9 2.6l-2.1 7A2 2 0 0 1 16.1 21H7"/></svg>'),
      makeVerdictButton('incorrect', 'Bad：说题错误', '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7 14V3H3v11h4Zm0 0 5 7c1.7 0 2.5-1.2 2-2.8L13 14h5.2a2 2 0 0 0 1.9-2.6l-2.1-7A2 2 0 0 0 16.1 3H7"/></svg>')
    );
    container.append(actions);

    if (item.feedback) {
      if (item.feedbackComment) {
        const comment = document.createElement('p');
        comment.className = 'feedback-comment';
        comment.textContent = '我的看法：' + item.feedbackComment;
        container.append(comment);
      }
      const synced = item.githubFeedback?.status === 'synced';
      message.textContent = synced
        ? '反馈已提交，感谢你的意见。'
        : (item.githubFeedback?.message || '反馈已记录，正在同步到 GitHub……');
      if (!synced && githubConfigured) {
        const retry = document.createElement('button');
        retry.type = 'button';
        retry.className = 'feedback-submit feedback-retry';
        retry.textContent = item.githubFeedback?.status === 'saving' ? '正在同步……' : '重试提交反馈';
        retry.disabled = item.githubFeedback?.status === 'saving';
        retry.addEventListener('click', () => void syncFeedbackToGitHub(item));
        container.append(retry);
      }
      return;
    }

    const comment = document.createElement('textarea');
    comment.className = 'feedback-comment-input';
    comment.rows = 2;
    comment.maxLength = 2000;
    comment.placeholder = '选填：补充你的看法，指出模型哪里说得好或不对……';
    comment.value = item.feedbackCommentDraft || '';
    comment.setAttribute('aria-label', '选填反馈说明');
    comment.addEventListener('input', () => { item.feedbackCommentDraft = comment.value; });
    const submit = document.createElement('button');
    submit.type = 'button';
    submit.className = 'feedback-submit';
    submit.textContent = '提交反馈';
    submit.disabled = !item.feedbackDraft;
    submit.addEventListener('click', () => void markFeedback(item, item.feedbackDraft, comment.value.trim()));
    container.append(comment, submit);
    message.textContent = item.feedbackDraft
      ? '已选择 ' + (item.feedbackDraft === 'correct' ? 'Good' : 'Bad') + '，文字说明选填。'
      : '请选择 Good 或 Bad；文字说明可以不填。';
  };

  const renderModelMeta = (item, element) => {
    const model = item.model || {};
    const identity = model.modelId
      ? model.modelId + (model.version ? '@' + model.version : '')
      : (model.source || '实验模型');
    const generationStatus = item.structuredOutput?.generation?.status;
    element.replaceChildren(document.createTextNode(identity + (generationStatus ? ' · 输出未解析 · ' : ' · 实验模型 · ')));
    const link = document.createElement('button');
    link.type = 'button';
    link.className = 'model-dashboard-link';
    link.textContent = '进化看板';
    link.hidden = true;
    link.addEventListener('click', () => void dashboardOpen(identity));
    element.append(link);
    void ensureGitHubConfigured().then(enabled => { link.hidden = !enabled; });
  };

  const renderStructuredOutput = (item, details, content) => {
    const value = item.structuredOutput;
    details.hidden = !value;
    content.textContent = value ? JSON.stringify(value, null, 2) : '';
  };

  const refreshFeedbackViews = (item) => {
    if (history[0]?.id === item.id) renderFeedback(item, feedbackActions, feedbackStatus);
    if (selectedHistoryId === item.id) renderFeedback(item, historyFeedbackActions, historyFeedbackStatus);
  };

  const predictionRecord = (item) => ({
    schemaVersion: '1.0.0',
    recordType: 'user-puzzle-prediction',
    predictionId: item.id,
    createdAt: new Date(item.createdAt).toISOString(),
    app: { id: 'ai-say-problem', version: APP_VERSION },
    model: item.model || { source: 'host-llm', version: 'unreported' },
    explanationMode: item.explanationMode === 'detailed' ? 'detailed' : 'summary',
    prompt: item.prompt || translationPromptV1,
    problem: problemSnapshot(item),
    output: item.analysis,
    structuredOutput: item.structuredOutput || null,
    translationModel: item.translationModel || { source: 'host-llm', version: 'unreported' }
  });

  const ensureGitHubConfigured = async () => {
    if (githubStatusChecked) return githubConfigured;
    if (!githubStatusPromise) {
      githubStatusPromise = window.miniapp.github.status()
        .then(state => { githubConfigured = Boolean(state?.enabled); })
        .catch(() => { githubConfigured = false; })
        .finally(() => {
          githubStatusChecked = true;
          history.forEach(item => {
            if (selectedHistoryId === item.id) renderFeedback(item, historyFeedbackActions, historyFeedbackStatus);
            if (history[0]?.id === item.id) renderFeedback(item, feedbackActions, feedbackStatus);
          });
        });
    }
    await githubStatusPromise;
    return githubConfigured;
  };

  const syncPredictionToGitHub = async (item) => {
    if (!(await ensureGitHubConfigured())) {
      item.githubPrediction = { status: 'unavailable' };
      await persistHistory();
      return false;
    }
    if (item.githubPrediction?.status === 'synced') return true;
    if (item.githubPrediction?.status === 'saving') return false;
    item.githubPrediction = { status: 'saving' };
    await persistHistory();
    try {
      const result = await window.miniapp.github.savePrediction(predictionRecord(item));
      item.githubPrediction = { status: 'synced', ...result };
      await persistHistory();
      if (selectedHistoryId === item.id) renderFeedback(item, historyFeedbackActions, historyFeedbackStatus);
      if (history[0]?.id === item.id) renderFeedback(item, feedbackActions, feedbackStatus);
      if (item.feedback && item.githubFeedback?.status !== 'synced') void syncFeedbackToGitHub(item);
      return true;
    } catch (error) {
      item.githubPrediction = {
        status: 'failed',
        message: error instanceof Error ? error.message : 'GitHub 预测记录提交失败。'
      };
      await persistHistory();
      if (selectedHistoryId === item.id) renderFeedback(item, historyFeedbackActions, historyFeedbackStatus);
      if (history[0]?.id === item.id) renderFeedback(item, feedbackActions, feedbackStatus);
      return false;
    }
  };

  const syncFeedbackToGitHub = async (item) => {
    if (!item.feedback || item.githubFeedback?.status === 'synced' || item.githubFeedback?.status === 'saving') return false;
    item.githubFeedback = { status: 'saving', message: '正在同步反馈到 GitHub……' };
    await persistHistory();
    try {
      if (!item.githubPrediction?.path) {
        const saved = await syncPredictionToGitHub(item);
        if (!saved || !item.githubPrediction?.path) {
          item.githubFeedback = { status: 'pending', message: item.githubPrediction?.message || '原始说题记录尚未同步。' };
          await persistHistory();
          return false;
        }
      }
      const feedbackId = item.id + '-feedback';
      const record = {
        schemaVersion: '1.0.0',
        recordType: 'user-puzzle-feedback',
        feedbackId,
        predictionId: item.id,
        predictionPath: item.githubPrediction.path,
        predictionCommitSha: item.githubPrediction.commitSha,
        predictionSha256: item.githubPrediction.contentSha256,
        createdAt: item.feedbackCreatedAt || (item.feedbackCreatedAt = new Date().toISOString()),
        verdict: item.feedback,
        ...(item.feedbackComment ? { userComment: item.feedbackComment } : {}),
        problem: problemSnapshot(item),
        model: item.model || { source: 'host-llm', version: 'unreported' },
        output: item.analysis,
        structuredOutput: item.structuredOutput || null,
        translationModel: item.translationModel || { source: 'host-llm', version: 'unreported' }
      };
      const result = await window.miniapp.github.saveFeedback(record);
      item.githubFeedback = { status: 'synced', ...result };
      await persistHistory();
      refreshFeedbackViews(item);
      return true;
    } catch (error) {
      item.githubFeedback = {
        status: 'failed',
        message: error instanceof Error ? error.message : 'GitHub 反馈提交失败。'
      };
      await persistHistory();
      refreshFeedbackViews(item);
      return false;
    }
  };

  const markFeedback = async (item, verdict, comment = '') => {
    if (item.feedback || (verdict !== 'correct' && verdict !== 'incorrect')) return;
    item.feedback = verdict;
    item.feedbackComment = String(comment || '').trim().slice(0, 2000);
    item.githubFeedback = { status: 'pending', message: '反馈已保存在本机。' };
    await persistHistory();
    refreshFeedbackViews(item);
    if (await ensureGitHubConfigured()) {
      await syncFeedbackToGitHub(item);
    } else {
      item.githubFeedback = { status: 'pending', message: '反馈已保存在本机；连接 GitHub 后将自动同步。' };
      await persistHistory();
      refreshFeedbackViews(item);
    }
  };

  const loadHistory = async () => {
    try {
      const saved = await window.miniapp.storage.get(HISTORY_KEY);
      history = Array.isArray(saved) ? saved.filter(item =>
        item && typeof item.analysis === 'string' && item.position &&
        Array.isArray(item.position.stones) && Number.isFinite(item.createdAt)
      ).slice(0, HISTORY_LIMIT).map(item => ({
        ...item,
        explanationMode: item.explanationMode === 'detailed' ? 'detailed' : 'summary',
        prompt: item.prompt || promptForSchema(item.structuredOutput?.schemaVersion, item.explanationMode)
      })) : [];
    } catch {
      history = [];
      status.textContent = '历史记录暂时无法读取，本次分析仍可正常使用。';
    }
    renderHistory();
  };

  const saveHistory = async (analysis, position, metadata, puzzle, model, structuredOutput, translationModel, prompt, explanationMode) => {
    const item = {
      id: String(Date.now()) + '-' + Math.random().toString(36).slice(2, 7),
      createdAt: Date.now(),
      type: metadata.type || '',
      difficulty: metadata.difficulty || '',
      position,
      puzzle: puzzle ? {
        problemId: puzzle.problemId,
        sourceReference: puzzle.sourceReference,
        title: puzzle.title,
        puzzleType: puzzle.puzzleType,
        difficulty: puzzle.difficulty,
        date: puzzle.date,
        boardSize: puzzle.boardSize,
        nextPlayer: puzzle.nextPlayer,
        stones: puzzle.stones,
        variations: puzzle.variations,
      } : null,
      model: model || { source: 'host-llm', version: 'unreported' },
      structuredOutput: structuredOutput || null,
      translationModel: translationModel || { source: 'host-llm', version: 'unreported' },
      explanationMode: explanationMode === 'detailed' ? 'detailed' : 'summary',
      prompt: prompt || translationPromptV1,
      analysis
    };
    history = [item, ...history].slice(0, HISTORY_LIMIT);
    selectedHistoryId = item.id;
    renderHistory();
    item.localHistorySaved = await persistHistory(true);
    return item;
  };

  const translationPromptV1 = [
    '你是一名围棋老师，负责把实验神经网络给出的 v1 结构化棋理理解，翻译成学生容易听懂的中文说题。',
    '结构化理解才是本次说题的判断来源。不要自行重新分析棋盘，不要擅自纠正、补充或替换模型结论；模型可能理解错误，必须忠实呈现。',
    '请用自然语言解释 mainPoint、entities、relationships 和 variationAnalyses 中的内容，讲清楚模型认为的关键因果。',
    '如果 uncertainty.level 为 high 或 abstain，或 completeness.status 不是 complete，必须明确说明模型的不确定或缺失，不要把猜测包装成确定结论。',
    '坐标从 0 开始，x 从左向右，y 从上向下。',
    '凡是提及棋盘交叉点坐标，必须且只能使用 ASCII 半角括号和逗号，格式严格为 (x, y)，例如 (4, 3)。禁止使用中文括号、无括号数字对或 x=4/y=3 等其他格式；输出前逐项检查。',
  ].join('\n');

  const translationPromptV2 = [
    '你是一名围棋老师。请把神经网络给出的结构化棋理理解 v2.0.0 翻译成学生容易听懂的中文说题。',
    '结构化理解是唯一判断来源。你只负责解释，不要重新分析棋盘，不要擅自纠正、补充或替换模型结论。',
    'primaryConcept 是主要考点：connection=连接；atari=打吃；blockade=阻断对方重要延伸路线；cut=分断；capture=提子；escape=出逃；life_death=死活；shape=棋形；other=未收录概念。',
    'keyMove 给出关键落点、行棋颜色和 actions。actions：connect=连接己方棋块；block_connection=阻止对方连接；cut=分断对方；prevent_cut=防止己方被分断；attack=攻击；defend=防守；put_in_atari=打吃；capture=提子；escape=出逃；extend=延伸；block_extension=阻止对方延伸；other=未分类。',
    'relationships：connects=形成连接；blocks_connection=阻止连接；separates=造成分断；puts_in_atari=使对方打吃；captures=提子；blocks_extension=阻止延伸；defends=保护己方；attacks=攻击对方；escapes=出逃；other=未分类。',
    'variationAnalyses 按原题变化逐条对应。assessment：works=成立；fails=不成立；unresolved=无法判断。consequence：connection_maintained=保持或完成连接；opponent_connection_prevented=阻止对方连接；groups_separated=棋块被分断；opponent_put_in_atari=对方被打吃；stones_captured=提子；group_saved=救活己方棋块；group_escapes=棋块成功出逃；extension_blocked=阻止对方延伸；other=其他结果；unresolved=结果不确定。',
    'uncertainty：confident=模型有把握；partial=部分判断不确定；abstain=模型放弃判断。必须如实表达，不得把不确定说成确定。',
    '坐标从 0 开始，x 从左向右，y 从上向下。不得根据原题中答案变化的正确/错误标记推断模型结论；只忠实解释结构化输出。',
    '凡是提及棋盘交叉点坐标，必须且只能使用 ASCII 半角括号和逗号，格式严格为 (x, y)，例如 (4, 3)。禁止使用中文括号、无括号数字对或 x=4/y=3 等其他格式；输出前逐项检查。',
    '如果字段为 other、unresolved 或 abstain，明确说明模型没有给出足够确定的结论，不要自行补全棋理。'
  ].join('\n');

  const translationPromptV3 = [
    '你是一名围棋老师。把 V3 结构化理解转成清晰、准确、学生容易理解的中文说题。',
    '结构化理解是判断依据。你负责表达，不要擅自改判，也不要补造棋子、气数、变化或结果；字段缺失、不确定或为 other 时，明确说明依据不足，不要自行补全棋理。',
    '先说关键着法和主要目的，再说决定性棋形依据与直接结果。优先围绕考点表达，不枚举整盘棋子；根据实际推理内容组织篇幅，不按题目难度、固定句数或固定字数限制。',
    '不要标题、开场白、称呼、总结、小结、逐项复述、英文标签、代码字段或反复强调成立/确定。不要枚举整盘棋子，只提与考点直接相关的棋块、气数和落点。',
    '严格区分目的、手段和附带结果：primary-purpose 是主要目的，method 是实现手段，secondary-effect 是附带效果，opponent-response 是对方应对。不能因棋子相连就自动判为连接；若连接只是救出弱棋的手段，应简洁表达为连接救出/出逃。只有核心问题确是两块棋的联络时，才把连接作为主要目的。',
    '术语按棋形使用：atari 是打吃，capture 是实际提子，connect 是连接己方棋块，cut 是分断对方棋块，escape 是出逃，defend 是防守，attack 是攻击，make_eyes 是做眼，block 是挡住具体目标，extend 是延伸。打吃不等于提子，挡住不等于连接。',
    '只使用结构化理解明确支持的棋盘事实。若没有提供被提棋子数量、具体气数或后续应手，不要自行推算或编造；可以只说明已确认的关键结果。',
    '变化按原题顺序比较，不能根据原题正确/错误标记反推模型结论。坐标从 0 开始，x 从左向右，y 从上向下。',
    '凡是提及棋盘交叉点坐标，必须且只能使用 ASCII 半角括号和逗号，格式严格为 (x, y)，例如 (4, 3)。禁止使用中文括号、无括号数字对或 x=4/y=3 等其他格式；输出前逐项检查。',
    '只输出说题正文。'
  ].join('\n');

  const translationPromptV4 = [
    '你是一名围棋老师。V4 的 primaryConcept 和 conceptRoles 是实验分类器给出的目的假设，不是棋盘事实，也不保证正确。',
    'structuredUnderstanding.verifiedVariationFacts 是数组，每一项对应一条变化的逐手确定性回放事实。每项包含 replayStatus、steps、unreturnableConnections、snapbackSequences、netSequenceEvidence、ladderSequenceEvidence、atariChaseSequenceEvidence、libertyChaseEvidence、passReplyCounterfactualEvidence、finalKoPoint 和 finalEyeInvasionEvidence 等字段；每一步包含 capturedStones、capturedGroupsBefore、enemyGroupsPutInAtariAfter、friendlyGroupsJoinedBefore、netCaptureCandidates、opponentGroupsSharingMovePointBefore、occupiesSharedOpponentLiberty、ownGroupAfter、eyeChanges、koPointAfter、groupsWithTwoTrueEyesAfter、groupsWithTwoSuicideProtectedLibertiesAfter、groupsWithTwoProtectedLibertiesAfter 和 eyeInvasionEvidenceAfter。groupsWithTwoProtectedLibertiesAfter 的 protectionEvidence 区分自杀禁入与合法侵入后立即可提，并提供 captureReplies。eyeInvasionEvidenceAfter/finalEyeInvasionEvidence 按棋块记录真眼/假眼候选点、包围眼空间的侵入合法性、侵入后棋块变化及立即提子应手；passReplyCounterfactualEvidence 也可能包含对应的眼位侵入证据。必须按对应变化和对应步读取这些事实，不得跨变化混用，也不得否认、改写或与之矛盾。',
    '若 step.eyeInvasionEvidenceAfter 或 facts.finalEyeInvasionEvidence 非空，必须检查每个侵入点：legal=false 且 illegalityReason 表示 suicide 时，说明该点为自杀禁入；legal=true 且 immediateCaptureReplies 非空时，说明对手可以侵入但会被己方立即提掉；legal=true 且 immediateCaptureReplies 为空时，只能说当前没有发现立即提子反击，不能据此断言该点安全或棋块已活。eyeStatus 为 true_eye/false_eye 时按对应眼形说明，null 表示该候选点来自包围眼空间而非单点眼。passReplyCounterfactualEvidence.eyeInvasionEvidenceAfter 与 friendlyEyeInvasionEvidenceAfter 分别对应对手棋块和原行棋方棋块。立即提子证据属于局部事实，不等于完整死活证明，也不能把受保护气位说成真眼。',
    '对每条变化的每一步，若 step.enemyGroupsPutInAtariAfter 同时包含至少两个不同的对方棋块，必须检查是否构成双打吃（two_point_atari）；不能把同一棋块内的多颗棋子误算成两个目标。只有在该变化也支持对方无法同时救回时，才进一步说明被迫选择及后续提子。',
    '对每条变化的每一步，friendlyGroupsJoinedBefore 只有一块棋时，表示本手接入/连到这一块己方棋块；有两块或以上时才表示本手直接合并了多个原本分离的棋块。connectedFriendlyGroups 为 false 只表示没有直接合并多个棋块，不能据此否认接入单块或斜向连接意图。',
    '对每条变化的每一步，若 step.diagonalConnectionCandidate 为 true，且 step.friendlyGroupsDiagonalContactsBefore 至少包含两块不同己方棋块，说明该落点与多块己方棋块形成斜向接触，是虎、小尖等棋形连接的候选证据。不得因为 connectedFriendlyGroups 为 false 就否认连接意图；但也不得把斜向接触说成棋块已成为同一连通棋块或绝对安全，仍需结合对方切断点和后续变化判断连接是否稳固。',
    '若任一条变化的 facts.unreturnableConnections 非空，说明该变化中某手连接后形成的一块棋仅剩一气，并在后续被完整提掉；可使用“接不归”标签，按连接、剩余气数、最终提子的顺序解释。没有该核验事实时，不要只凭出现连接或提子就套用接不归。',
    '若任一条变化的 facts.snapbackSequences 非空，说明对方提掉了一块包含反提点的己方棋，随后己方在同一点反提对方多子；可使用“反提/扑后反提”标签，并准确说明反提子数。若 sacrificedStoneSource 为 variation，说明这是本变化中刚下的扑入子被提后反提；若为 initial-position，说明被提的是原局面已有棋子，不能误说成刚才那手扑入。不要把它简化成普通提子或连接。',
    '若某条变化 facts.netSequenceEvidence 中存在 status 为 net_capture_line 或 net_capture_search、targetCaptured 为 true 且 ladderStatus 为 not_ladder 的记录，才可以称为枷吃。net_capture_line 表示所给变化本身逐手展示了逃出与反制并最终提子；net_capture_search 表示 bounded full-defender-response 搜索在其深度/节点范围内检查了所有合法对手应手并确认捕获。必须结合 targetStones、escapeMoves、refutedEscapeMoves、attackReplies 和 scope 解释因果顺序；搜索范围外、劫规则范围外或未提供的全局应手不得夸大为无条件必胜。单步 netCaptureCandidates 只是局部线索，绝不能单独作为枷吃依据。',
    '若 facts.ladderSequenceEvidence 中存在 ladder_candidate，说明所给变化已出现征子阶梯形状，但尚未证明最终吃住；可以称为征子过程/征子候选，不得断言必然提子。若 status 为 ladder_capture_line 或 ladder_capture_search 且 targetCaptured 为 true，才可说明征子线路已在所给变化或有界完整应手搜索中得到提子验证。解释时要指出白棋延长与黑棋交替打吃的阶梯方向；征子证据优先于普通连续打吃标签。',
    'facts.atariChaseSequenceEvidence 用于区分连续打吃与单次打吃。status 为 atari_chase_candidate 表示至少出现多次打吃与逃气延长，但不自动等于征子；只有 ladderSequenceEvidence 证明阶梯形状时才称征子。status 为 single_atari 只表示出现一次打吃，不要称连续打吃或枷吃。',
    'facts.libertyChaseEvidence 是有界局部战术搜索。status 为 captured 表示在记录的深度/节点范围内，已检查目标棋块的直接逃点、对相邻攻击棋块的立即反提，以及攻击方连接/保护相邻一至两气攻击棋块等局部关键应手，并检查 pass/tenuki 后，目标棋块仍被捕获；无关落子按 pass/tenuki 处理，不能声称穷举全盘所有合法落子。必须按 scope 说明搜索范围；外部劫材和全局威胁不在范围内。status 为 not_forced 表示至少存在一条能保住目标的局部防守；status 为 unresolved 表示搜索触及深度、节点或重复局面边界，不能下强制吃棋结论。该搜索使用简单劫规则，不是完整全局死活证明。',
    '若没有 netSequenceEvidence、ladderSequenceEvidence 或重复 atari 证据，而 steps 只显示目标气数逐步减少，应称为普通紧气/收气；不得因为气数减少、最后一气或局部逃点检查就命名为枷吃或征子。',
    'passReplyCounterfactualEvidence 表示：假设首手一方先 Pass，再由对手占据首手同一落点，随后进行有界完整应手搜索。它用于核验关键点的反事实后果；必须结合 replyMove、continuation、searchStatus、scope 和最终棋块事实说明，不能把反事实当成真实对局已经发生的变化。',
    '若 passReplyCounterfactualEvidence.status 为 survives_with_two_protected_liberties，表示对手棋块在搜索找到的延续后拥有至少两处局部受保护气位；每个点可能是对手落子即自杀，也可能是合法侵入后可被己方立即提掉，具体看 protectionEvidence.reason 和 captureReplies。这是局部受保护气位证据，不等于两个真眼，也不自动证明无条件活棋或双活/劫争。只有 groupsWithTwoTrueEyesAfter 明确列出同一棋块的两个真眼时，才能称为两眼做活；只有双方棋块都具备相应安全条件且共享气位关系得到核验时，才能称为双活。',
    'groupsWithTwoTrueEyesAfter、groupsWithTwoSuicideProtectedLibertiesAfter 和 groupsWithTwoProtectedLibertiesAfter 必须严格区分：前者记录真正的单点眼；第二个只记录对手落入会自杀的禁入气位；第三个记录对手在该点要么自杀、要么合法侵入后能被己方立即提掉的局部受保护气位。第三个的 protectionEvidence.reason 区分 illegal_suicide 与 immediately_capturable，captureReplies 是可复核的立即提子应手。受保护气位不是眼，也不自动证明无条件活棋；不得把它们说成两只真眼。',
    'passReplyCounterfactualEvidence.status 为 reply_forced_captured 表示对手占据该点后，在当前有界搜索范围内仍被强制吃住；为 survives 表示存在存活应手但没有确认两处受保护气位；为 unresolved 表示搜索边界不足，不能作生死结论。搜索使用简单劫规则，不是全局死活证明。',
    '先依据 verifiedVariationFacts 说明每一步真实发生的事情，再判断主要行棋目的。若模型预测与这些事实或教师提供的原题变化冲突，应以可复算的规则事实为准；目的无法确定时明确说不确定，不要为了迎合分类标签编造解释。',
    '严格区分主要行棋目的、战术手段和附带结果。例如连接后顺带打吃，不等于主要目的就是打吃；提子可能是做眼的手段；扑入后被提再反提，要按每一步更新后的棋盘判断，不能误判为重复落子。若 occupiesSharedOpponentLiberty 为 true，说明该点是多个对方棋块的共同气位；可以说明本手占据了这个共同连接点，但除非后续事实证明，不要夸大成对方棋块已被永久切断。',
    'replayStatus 为 illegal 的变化，在非法步之后不得继续推演；koPointAfter 表示简单劫点，不能声称可以立即回提。groupsWithTwoTrueEyesAfter 只证明该棋块具有两个独立真眼点，不要扩大成未经证明的其他死活结论。',
    '原题变化的 correct/incorrect 标记不是模型预测结果，不能用它替模型背答案。坐标从 0 开始，x 从左向右，y 从上向下。',
    '凡是提及棋盘交叉点坐标，必须且只能使用 ASCII 半角括号和逗号，格式严格为 (x, y)，例如 (4, 3)。禁止使用中文括号、无括号数字对或 x=4/y=3 等其他格式；输出前逐项检查。',
    '只输出中文说题正文。归纳性解说保持简洁，优先说明关键着法的主要目的、决定性棋形依据和直接结果；根据实际推理内容组织表达，不按题目难度、固定句数或固定字数限制。不要标题、开场白、英文标签或复述模型字段。'
  ].join('\n');

  const detailedExplanationGuidance = [
    '详细解说模式：以题目推理逻辑为主线，讲清当前局面的关键问题、正确着法的目标，以及棋形和因果关系。',
    '先说明与考点直接相关的局面事实，再解释正确着法为什么有效、解决了什么问题，以及产生了什么关键结果。',
    '结合结构化理解中的 variationAnalyses 和 V4 verifiedVariationFacts，解释有明确依据的错误选择或失败变化：指出哪一步不成立、对应的棋形或规则原因，以及会造成的后果；必要时与正确思路对照。',
    '只讨论结构化理解明确提供、且能由棋盘事实或规则核验支持的内容。不得根据原题正确/错误标记推断模型结论，不得补造变化、棋子、气数、应手或结果。',
    '不要求每道题都列举错误变化；没有明确失败变化或证据不足时，不要编造，也不要为了凑齐正反两面而强行推演。',
    '详细解说不是堆砌术语或复述字段，要用自然语言把为什么正确、为什么错误讲清楚。'
  ].join('\n');

  const promptForSchema = (schemaVersion, mode = 'summary') => {
    const base = schemaVersion === '4.0.0'
      ? translationPromptV4
      : schemaVersion === '3.0.0'
        ? translationPromptV3
        : schemaVersion === '2.0.0'
          ? translationPromptV2
          : translationPromptV1;
    return mode === 'detailed' ? base + '\n' + detailedExplanationGuidance : base;
  };

  const clonePositionSnapshot = (position) => ({
    boardSize: Number(position.boardSize),
    nextPlayer: position.nextPlayer,
    stones: (position.stones || []).map(stone => ({
      x: Number(stone.x), y: Number(stone.y), color: stone.color
    }))
  });

  const clonePuzzleSnapshot = (puzzle) => puzzle ? ({
    problemId: puzzle.problemId,
    sourceReference: puzzle.sourceReference,
    title: puzzle.title,
    puzzleType: puzzle.puzzleType,
    difficulty: puzzle.difficulty,
    date: puzzle.date,
    boardSize: puzzle.boardSize,
    nextPlayer: puzzle.nextPlayer,
    stones: (puzzle.stones || []).map(stone => ({
      x: Number(stone.x), y: Number(stone.y), color: stone.color
    })),
    variations: (puzzle.variations || []).map(variation => ({
      ...variation,
      moves: (variation.moves || []).map(move => ({ ...move }))
    }))
  }) : null;

  const translationProblemSnapshot = (item) => ({
    problemId: item.puzzle?.problemId || '',
    boardSize: item.position.boardSize,
    nextPlayer: item.position.nextPlayer,
    stones: item.position.stones,
    variations: (item.puzzle?.variations || []).map(variation => ({
      variationId: variation.variationId || variation.id,
      moves: (variation.moves || []).map(move => ({ ...move }))
    }))
  });

  const runAnalysis = async (position, metadata, fromHistory, puzzle, explanationMode = selectedExplanationMode()) => {
    randomButton.disabled = true;
    analyzeButton.disabled = true;
    rerunButton.disabled = true;
    if (fromHistory) {
      renderAnalysisText(detailAnalysis, '实验模型正在重新分析这道题……', position, detailBoard);
    } else {
      analysisPanel.hidden = false;
      renderAnalysisText(analysisContent, '实验模型正在生成结构化理解……', position);
    }
    setBusy(true, '正在运行实验模型并整理说题……');
    try {
      const modelStatus = await window.miniapp.explainer.status();
      if (!modelStatus.available) {
        throw new Error(modelStatus.error || '实验模型尚未安装，暂时无法进行神经网络说题。');
      }
      // Keep the inference input and the saved record independent. A host/model
      // implementation must not mutate the caller's board or variation arrays.
      const savedPosition = clonePositionSnapshot(position);
      const savedPuzzle = clonePuzzleSnapshot(puzzle);
      const modelInput = {
        problemId: savedPuzzle?.problemId || '',
        boardSize: savedPosition.boardSize,
        nextPlayer: savedPosition.nextPlayer,
        stones: savedPosition.stones.map(stone => ({ ...stone })),
        variations: (savedPuzzle?.variations || []).map(variation => ({
          id: variation.id || variation.variationId,
          role: variation.role,
          moves: variation.moves.map(move => ({ ...move }))
        }))
      };
      if (!modelInput.problemId || !modelInput.variations.length) {
        throw new Error('原题缺少稳定题目 ID 或答案变化，不能运行实验模型。');
      }
      const modelInputBeforeInference = JSON.stringify(modelInput);
      const inference = await window.miniapp.explainer.analyze(modelInput);
      if (JSON.stringify(modelInput) !== modelInputBeforeInference) {
        throw new Error('模型推理过程中修改了输入局面；为防止棋盘记录与规则事实不一致，本次结果未保存，请重试。');
      }
      const structuredOutput = inference.understanding;
      const model = {
        ...(structuredOutput?.model || {}),
        ...(inference.model || {})
      };
      let analysis;
      const prompt = promptForSchema(structuredOutput.schemaVersion, explanationMode);
      let translationModel = { source: 'host-llm', version: 'unreported' };
      if (structuredOutput.generation?.status) {
        translationModel = { source: 'none', version: 'not-run' };
        analysis = '实验模型尚未生成可解析的结构化棋理理解（' + structuredOutput.generation.status + '）。\n' +
          '原始模型输出：\n' + (structuredOutput.generation.rawOutput || '（空输出）');
      } else {
        try {
          const translated = await window.miniapp.llm.execute({
            prompt,
            input: {
              problem: translationProblemSnapshot({ position: savedPosition, puzzle: savedPuzzle }),
              structuredUnderstanding: structuredOutput
            }
          });
          const translationMetadata = {
            ...(translated.data?.model || {}),
            ...(translated.model || {})
          };
          if (Object.keys(translationMetadata).length) translationModel = translationMetadata;
          analysis = translated.text
        ? normalizeCoordinateText(translated.text, position.boardSize)
        : JSON.stringify(structuredOutput, null, 2);
        } catch (translationError) {
          const reason = translationError instanceof Error ? translationError.message : '语言整理暂不可用';
          analysis = '实验模型已生成结构化理解，但语言整理失败：' + reason + '\n\n' +
            JSON.stringify(structuredOutput, null, 2);
        }
      }
      const item = await saveHistory(analysis, savedPosition, metadata, savedPuzzle, model, structuredOutput, translationModel, prompt, explanationMode);
      renderStructuredOutput(item, structuredDetails, structuredContent);
      renderModelMeta(item, modelMeta);
      renderFeedback(item, feedbackActions, feedbackStatus);
      void syncPredictionToGitHub(item);
      if (fromHistory) {
        renderAnalysisText(detailAnalysis, analysis, position, detailBoard);
        renderStructuredOutput(item, historyStructuredDetails, historyStructuredContent);
      } else {
        renderAnalysisText(analysisContent, analysis, position);
      }
      setBusy(false, item.localHistorySaved === false
        ? '分析完成，但本机历史写入失败；请先复制本次结果。'
        : '分析完成。已自动保存到说题历史。');
    } catch (error) {
      const message = error instanceof Error ? error.message : 'AI 分析失败。';
      if (fromHistory) renderAnalysisText(detailAnalysis, message, position, detailBoard);
      else renderAnalysisText(analysisContent, message, position);
      setBusy(false, '模型分析失败，请检查实验模型和输入后重试。');
    }
    randomButton.disabled = false;
    analyzeButton.disabled = !currentPosition;
    rerunButton.disabled = !selectedHistoryId;
  };

  randomButton.addEventListener('click', async () => {
    currentPosition = null;
    currentPuzzle = null;
    activeCoordinate = null;
    analyzeButton.disabled = true;
    analysisPanel.hidden = true;
    positionPanel.hidden = true;
    analysisContent.textContent = '';
    setBusy(true, '正在从内置题库随机取题……');
    try {
      const filters = randomFilterParams();
      const result = await window.miniapp.puzzle.random({
        type: filters.type,
        difficulty: filters.difficulty
      });
      currentPuzzle = result;
      currentPosition = {
        boardSize: result.boardSize,
        nextPlayer: result.nextPlayer,
        stones: result.stones
      };
      void renderBoard(boardImage, currentPosition);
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
    if (currentPosition) runAnalysis(currentPosition, filterMetadata(), false, currentPuzzle, selectedExplanationMode());
  });

  rerunButton.addEventListener('click', () => {
    const item = history.find(entry => entry.id === selectedHistoryId);
    if (item) runAnalysis(item.position, { type: item.type, difficulty: item.difficulty }, true, item.puzzle, item.explanationMode);
  });

  loadHistory().then(async () => {
    if (!(await ensureGitHubConfigured())) return;
    for (const item of history) {
      if (item.githubPrediction?.status !== 'synced') await syncPredictionToGitHub(item);
      if (item.feedback && item.githubFeedback?.status !== 'synced') await syncFeedbackToGitHub(item);
    }
  });
})();