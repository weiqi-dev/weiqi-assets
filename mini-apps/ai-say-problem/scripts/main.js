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
    modelButton.addEventListener('click', () => window.miniapp?.plm?.openModelDialog?.());
  }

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

  const structuredDetails = document.createElement('details');
  structuredDetails.className = 'structured-details';
  const structuredSummary = document.createElement('summary');
  structuredSummary.textContent = 'PLM模型结构化理解';
  const structuredContent = document.createElement('pre');
  structuredDetails.append(structuredSummary, structuredContent);
  analysisPanel.append(structuredDetails);
  const modelMeta = document.createElement('p');
  modelMeta.className = 'model-meta';
  analysisPanel.append(modelMeta);
  const historyStructuredDetails = document.createElement('details');
  historyStructuredDetails.className = 'structured-details';
  const historyStructuredSummary = document.createElement('summary');
  historyStructuredSummary.textContent = 'PLM模型结构化理解';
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
    '提交给PLM模型的局面数据：',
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
    ''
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
      tags.textContent = [formatFilterValue(item.type, '全部题型'), formatFilterValue(item.difficulty, '全部难度')].filter(Boolean).join(' · ');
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
        if (event.target.closest('.history-delete')) return;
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

  const renderStructuredOutput = (item, details, content) => {
    const value = item.structuredOutput;
    details.hidden = !value;
    content.textContent = value ? JSON.stringify(value, null, 2) : '';
  };

  const renderModelMeta = (item, element) => {
    const model = item.model || {};
    const identity = model.modelId
      ? model.modelId + (model.version ? '@' + model.version : '')
      : (model.source || 'PLM模型');
    const generationStatus = item.structuredOutput?.generation?.status;
    element.textContent = identity + (generationStatus ? ' · 输出未解析' : ' · PLM模型');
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
      prompt: prompt || translationPromptPlm,
      analysis
    };
    history = [item, ...history].slice(0, HISTORY_LIMIT);
    selectedHistoryId = item.id;
    renderHistory();
    item.localHistorySaved = await persistHistory(true);
    return item;
  };

  const translationPromptPlm = [
    '你是一名围棋老师，负责把 weiqi-plm 输出的结构化棋理理解转成清晰、准确、学生容易听懂的中文说题。',
    'PLM是本次棋理判断的唯一模型来源。你只负责解释和组织语言，不得自行重新判断棋理、改变概念预测、补造棋盘事实或推演未提供的变化结果。',
    'structuredUnderstanding.concepts 是PLM阈值判定的概念，rankedConcepts 是按模型概率排序的候选。概率和训练样本数是模型元数据，不是棋理事实；不得将低样本标签或模型预测表述为教师已确认结论。',
    '如果 concepts 为空，必须明确说明PLM没有给出达到判定阈值的棋理概念，不要根据棋盘或答案自行补一个考点。可以说明模型排名靠前的候选及其不确定性，但不能把候选说成已识别事实。',
    '原题棋盘和答案变化只用于帮助学生理解PLM已识别的概念及其对应位置；不得根据变化的 correct/incorrect 标记自行推导新的棋理结论。输入未提供的气数、提子数量、死活结果、强制应手或因果关系一律不得编造。',
    '严格区分打吃与提子、连接与接触、做眼与受保护气位、征子与普通连续打吃、枷吃与一般紧气。只有PLM输出明确识别的概念才可作为本次考点；若证据不足，应如实说明。',
    '先简洁说明PLM识别到的主要棋理，再结合模型提供的证据特征解释为什么模型关注该处。不要逐项复述JSON，不要展示英文字段、概率表或代码。',
    '坐标从0开始，x从左向右，y从上向下。提及棋盘交叉点坐标时必须使用ASCII半角括号和逗号，格式为 (x, y)。只输出说题正文。',
  ].join('\\n');

  const promptForSchema = (mode = 'summary') => mode === 'detailed'
    ? translationPromptPlm + '\\n' + '详细解说时，可多解释PLM已输出的证据特征和模型不确定性，但不得自行补充模型没有给出的棋理事实。'
    : translationPromptPlm;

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
      renderAnalysisText(detailAnalysis, 'PLM模型正在重新分析这道题……', position, detailBoard);
    } else {
      analysisPanel.hidden = false;
      renderAnalysisText(analysisContent, 'PLM模型正在生成结构化理解……', position);
    }
    setBusy(true, '正在运行PLM模型并整理说题……');
    try {
      const modelStatus = await window.miniapp.plm.status();
      if (!modelStatus.available) {
        throw new Error(modelStatus.error || 'PLM模型尚未安装，暂时无法进行神经网络说题。');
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
        throw new Error('原题缺少稳定题目 ID 或答案变化，不能运行PLM模型。');
      }
      const modelInputBeforeInference = JSON.stringify(modelInput);
      const inference = await window.miniapp.plm.analyze(modelInput);
      if (JSON.stringify(modelInput) !== modelInputBeforeInference) {
        throw new Error('模型推理过程中修改了输入局面；为防止棋盘记录与规则事实不一致，本次结果未保存，请重试。');
      }
      const structuredOutput = inference.understanding;
      const model = {
        ...(structuredOutput?.model || {}),
        ...(inference.model || {})
      };
      let analysis;
      const prompt = promptForSchema(explanationMode);
      let translationModel = { source: 'host-llm', version: 'unreported' };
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
        analysis = 'PLM已生成结构化理解，但语言整理失败：' + reason + '\\n\\n' +
          JSON.stringify(structuredOutput, null, 2);
      }
      const item = await saveHistory(analysis, savedPosition, metadata, savedPuzzle, model, structuredOutput, translationModel, prompt, explanationMode);
      renderStructuredOutput(item, structuredDetails, structuredContent);
      renderModelMeta(item, modelMeta);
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
      setBusy(false, '模型分析失败，请检查PLM模型和输入后重试。');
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

  void loadHistory();
})();