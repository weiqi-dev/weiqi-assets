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
  const APP_VERSION = '1.0.17';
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
  const historyFeedbackElements = new Map();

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
    item.feedback || '尚未评价'
  ].join('\n');

  let activeCoordinate = null;
  const boardImages = {};
  const BOARD_IMAGE_BASE = 'https://bot.weiqi.lol/images/board/';
  const hostStars = {9:[[2,2],[2,6],[4,4],[6,2],[6,6]],13:[[3,3],[3,9],[6,6],[9,3],[9,9]],19:[[3,3],[3,9],[3,15],[9,3],[9,9],[9,15],[15,3],[15,9],[15,15]]};
  const loadBoardImage = name => {
    if (!boardImages[name]) {
      const image = new Image(); image.crossOrigin = 'anonymous';
      image.onload = () => document.querySelectorAll('.go-board-canvas').forEach(canvas => {
        if (canvas._boardPosition) drawBoard(canvas, canvas._boardPosition, canvas._boardHighlight);
      });
      image.src = BOARD_IMAGE_BASE + name; boardImages[name] = image;
    }
    return boardImages[name];
  };
  const coordinatePoint = (value, boardSize) => {
    const match = /^\(\s*(\d{1,2})\s*,\s*(\d{1,2})\s*\)$/.exec(value);
    if (!match) return null;
    const x=Number(match[1]), y=Number(match[2]);
    return x>=0&&x<boardSize&&y>=0&&y<boardSize?{x,y}:null;
  };
  const drawBoard = (canvas,position,highlight=null) => {
    if(!canvas||!position)return;
    const size=Number(position.boardSize)||19;
    const width=Math.max(240,canvas.parentElement?.clientWidth||360);
    const dpr=Math.min(window.devicePixelRatio||1,2);
    const cell=width/(size+1),pixelSize=Math.round(width*dpr);
    if(canvas.width!==pixelSize||canvas.height!==pixelSize){
      canvas.width=pixelSize;canvas.height=pixelSize;
      canvas.style.width=width+'px';canvas.style.height=width+'px';
    }
    const ctx=canvas.getContext('2d');ctx.setTransform(dpr,0,0,dpr,0,0);
    const bg=loadBoardImage('chessBoard_1.png');
    if(bg.complete&&bg.naturalWidth)ctx.drawImage(bg,0,0,width,width);
    else{ctx.fillStyle='#DCB35C';ctx.fillRect(0,0,width,width);}
    ctx.strokeStyle='#8B7355';ctx.lineWidth=Math.max(1,cell*.015);
    for(let i=1;i<=size;i++){
      const p=i*cell;ctx.beginPath();ctx.moveTo(cell,p);ctx.lineTo(size*cell,p);ctx.stroke();
      ctx.beginPath();ctx.moveTo(p,cell);ctx.lineTo(p,size*cell);ctx.stroke();
    }
    ctx.fillStyle='#333';
    for(const pt of hostStars[size]||[]){
      ctx.beginPath();ctx.arc((pt[0]+1)*cell,(pt[1]+1)*cell,Math.max(2,cell*.1),0,Math.PI*2);ctx.fill();
    }
    for(const stone of position.stones||[]){
      const x=(Number(stone.x)+1)*cell,y=(Number(stone.y)+1)*cell;
      const img=loadBoardImage(stone.color==='black'?'blackStone1001.png':'whiteStone1001.png');
      if(img.complete&&img.naturalWidth)ctx.drawImage(img,x-cell*.5,y-cell*.5,cell,cell);
      else{
        const g=ctx.createRadialGradient(x-cell*.15,y-cell*.15,cell*.05,x,y,cell*.5);
        g.addColorStop(0,stone.color==='black'?'#666':'#fff');g.addColorStop(1,stone.color==='black'?'#000':'#ccc');
        ctx.beginPath();ctx.arc(x,y,cell*.5,0,Math.PI*2);ctx.fillStyle=g;ctx.fill();
        ctx.strokeStyle=stone.color==='black'?'#000':'#999';ctx.stroke();
      }
    }
    const pt=highlight?coordinatePoint(highlight,size):null;
    if(pt){
      const x=(pt.x+1)*cell,y=(pt.y+1)*cell;
      ctx.beginPath();ctx.arc(x,y,cell*.34,0,Math.PI*2);
      ctx.fillStyle='rgba(66,133,244,.18)';ctx.fill();
      ctx.strokeStyle='#4285f4';ctx.lineWidth=Math.max(2,cell*.06);ctx.stroke();
    }
    canvas._boardPosition=position;canvas._boardHighlight=highlight;
  };
  const renderBoard = (element,position,highlight=null) => {
    if(!element||!position)return;
    let canvas=element.querySelector('canvas.go-board-canvas');
    if(!canvas){
      element.replaceChildren();canvas=document.createElement('canvas');
      canvas.className='go-board-canvas';canvas.setAttribute('role','img');
      canvas.setAttribute('aria-label',(Number(position.boardSize)||19)+' 路围棋棋盘');element.append(canvas);
    }
    drawBoard(canvas,position,highlight);
  };
  const appendInlineMarkdown = (parent,source,position,boardElement,onCoordinate) => {
    const pattern=/\(\s*\d{1,2}\s*,\s*\d{1,2}\s*\)|\*\*(.+?)\*\*|__(.+?)__|\*(.+?)\*|_(.+?)_|\x60([^\x60]+)\x60|~~(.+?)~~/g;
    let offset=0;
    for(const match of source.matchAll(pattern)){
      const index=match.index,token=match[0];parent.append(document.createTextNode(source.slice(offset,index)));
      if(token.startsWith('(')){
        const pt=coordinatePoint(token,Number(position?.boardSize)||0);
        if(!pt)parent.append(document.createTextNode(token));
        else{
          const button=document.createElement('button');button.type='button';button.className='coordinate-link';button.textContent=token;
          button.setAttribute('aria-label','在棋盘上定位 '+token);
          button.addEventListener('click',event=>{
            event.stopPropagation();activeCoordinate=token;
            if(onCoordinate)onCoordinate(token);else renderBoard(boardElement,position,token);
            boardElement?.scrollIntoView({behavior:'smooth',block:'center'});
          });
          parent.append(button);
        }
      }else{
        const tag=match[1]||match[2]?'strong':match[3]||match[4]?'em':match[5]?'code':'del';
        const content=match[1]||match[2]||match[3]||match[4]||match[5]||match[6]||'';
        const node=document.createElement(tag);node.textContent=content;parent.append(node);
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
    renderBoard(detailBoard, item.position, activeCoordinate);
    detailMeta.textContent = formatDate(item.createdAt) + ' · ' +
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
    historyFeedbackElements.clear();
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
      tags.textContent = [item.type || '全部题型', item.difficulty || '全部难度', item.feedback ? (item.feedback === 'correct' ? '已标正确' : '已标错误') : ''].filter(Boolean).join(' · ');
      head.append(date, tags);
      const preview = document.createElement('p');
      preview.className = 'history-preview';
      renderAnalysisText(preview, item.analysis, item.position, detailBoard, (coordinate) => { showHistoryDetail(item); renderBoard(detailBoard, item.position, coordinate); });
      const remove = document.createElement('button');
      remove.className = 'history-delete';
      remove.type = 'button';
      remove.title = '删除这条历史记录';
      remove.setAttribute('aria-label', '删除这条历史记录');
      remove.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 7h16M9 7V4h6v3m3 0-.8 13H6.8L6 7m4 3v6m4-6v6"/></svg>';
      remove.addEventListener('click', async (event) => {
        event.stopPropagation();
        historyFeedbackElements.delete(item.id);
        history = history.filter(entry => entry.id !== item.id);
        if (selectedHistoryId === item.id) {
          selectedHistoryId = null;
          detailPanel.hidden = true;
          rerunButton.disabled = true;
        }
        await persistHistory();
        renderHistory();
      });
      const cardFeedbackActions = document.createElement('div');
      cardFeedbackActions.className = 'feedback-actions history-feedback-actions';
      const cardFeedbackStatus = document.createElement('p');
      cardFeedbackStatus.className = 'feedback-status';
      historyFeedbackElements.set(item.id, { actions: cardFeedbackActions, status: cardFeedbackStatus });
      renderFeedback(item, cardFeedbackActions, cardFeedbackStatus);
      card.append(head, preview, cardFeedbackActions, cardFeedbackStatus, remove);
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
        renderBoard(detailBoard, selected.position, activeCoordinate);
        detailMeta.textContent = formatDate(selected.createdAt) + ' · ' +
          (selected.type || '全部题型') + ' · ' + (selected.difficulty || '全部难度') + ' · ' +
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

  const persistHistory = async () => {
    try { await window.miniapp.storage.set(HISTORY_KEY, history); }
    catch { status.textContent = '本机历史保存失败；GitHub 已提交的记录不受影响。'; }
  };

  const renderFeedback = (item, container, message) => {
    container.replaceChildren();
    container.hidden = !githubConfigured;
    message.hidden = !githubConfigured;
    if (!githubConfigured) return;
    const correct = document.createElement('button');
    correct.className = 'feedback-correct';
    correct.textContent = item.feedback === 'correct' ? '已标记正确' : '正确';
    correct.disabled = Boolean(item.feedback);
    correct.addEventListener('click', () => void markFeedback(item, 'correct'));
    const incorrect = document.createElement('button');
    incorrect.className = 'feedback-incorrect';
    incorrect.textContent = item.feedback === 'incorrect' ? '已标记错误' : '错误';
    incorrect.disabled = Boolean(item.feedback);
    incorrect.addEventListener('click', () => void markFeedback(item, 'incorrect'));
    container.append(correct, incorrect);
    message.textContent = !item.feedback
      ? '只需判断这次说题是否正确，不需要提供正确答案。'
      : (item.feedback === 'correct' ? '已标记正确。' : '已标记错误。');
  };

  const renderModelMeta = (item, element) => {
    const model = item.model || {};
    const identity = model.modelId
      ? model.modelId + (model.version ? '@' + model.version : '')
      : (model.source || '实验模型');
    const generationStatus = item.structuredOutput?.generation?.status;
    element.textContent = identity + (generationStatus ? ' · 输出未解析' : ' · 实验模型');
  };

  const renderStructuredOutput = (item, details, content) => {
    const value = item.structuredOutput;
    details.hidden = !value;
    content.textContent = value ? JSON.stringify(value, null, 2) : '';
  };

  const refreshFeedbackViews = (item) => {
    if (history[0]?.id === item.id) renderFeedback(item, feedbackActions, feedbackStatus);
    if (selectedHistoryId === item.id) renderFeedback(item, historyFeedbackActions, historyFeedbackStatus);
    const elements = historyFeedbackElements.get(item.id);
    if (elements) renderFeedback(item, elements.actions, elements.status);
  };

  const predictionRecord = (item) => ({
    schemaVersion: '1.0.0',
    recordType: 'user-puzzle-prediction',
    predictionId: item.id,
    createdAt: new Date(item.createdAt).toISOString(),
    app: { id: 'ai-say-problem', version: APP_VERSION },
    model: item.model || { source: 'host-llm', version: 'unreported' },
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
            const elements = historyFeedbackElements.get(item.id);
            if (elements) renderFeedback(item, elements.actions, elements.status);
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

  const markFeedback = async (item, verdict) => {
    if (!githubConfigured || item.feedback) return;
    item.feedback = verdict;
    item.githubFeedback = { status: 'pending' };
    await persistHistory();
    refreshFeedbackViews(item);
    await syncFeedbackToGitHub(item);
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

  const saveHistory = async (analysis, position, metadata, puzzle, model, structuredOutput, translationModel, prompt) => {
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
        variations: puzzle.variations
      } : null,
      model: model || { source: 'host-llm', version: 'unreported' },
      structuredOutput: structuredOutput || null,
      translationModel: translationModel || { source: 'host-llm', version: 'unreported' },
      prompt: prompt || translationPromptV1,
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

  const translationPromptV1 = [
    '你是一名围棋老师，负责把实验神经网络给出的 v1 结构化棋理理解，翻译成学生容易听懂的中文说题。',
    '结构化理解才是本次说题的判断来源。不要自行重新分析棋盘，不要擅自纠正、补充或替换模型结论；模型可能理解错误，必须忠实呈现。',
    '请用自然语言解释 mainPoint、entities、relationships 和 variationAnalyses 中的内容，讲清楚模型认为的关键因果。',
    '如果 uncertainty.level 为 high 或 abstain，或 completeness.status 不是 complete，必须明确说明模型的不确定或缺失，不要把猜测包装成确定结论。',
    '坐标从 0 开始，x 从左向右，y 从上向下。'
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
    '如果字段为 other、unresolved 或 abstain，明确说明模型没有给出足够确定的结论，不要自行补全棋理。'
  ].join('\n');

  const translationProblemSnapshot = (item) => {
    const snapshot = problemSnapshot(item);
    snapshot.variations = snapshot.variations.map(variation => ({
      variationId: variation.variationId,
      moves: variation.moves
    }));
    return snapshot;
  };

  const runAnalysis = async (position, metadata, fromHistory, puzzle) => {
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
      const modelInput = {
        problemId: puzzle?.problemId || '',
        boardSize: position.boardSize,
        nextPlayer: position.nextPlayer,
        stones: position.stones,
        variations: Array.isArray(puzzle?.variations) ? puzzle.variations.map(variation => ({
          id: variation.id,
          role: variation.role,
          moves: variation.moves
        })) : []
      };
      if (!modelInput.problemId || !modelInput.variations.length) {
        throw new Error('原题缺少稳定题目 ID 或答案变化，不能运行实验模型。');
      }
      const inference = await window.miniapp.explainer.analyze(modelInput);
      const structuredOutput = inference.understanding;
      const model = {
        ...(structuredOutput?.model || {}),
        ...(inference.model || {})
      };
      let analysis;
      let prompt = structuredOutput.schemaVersion === '2.0.0' ? translationPromptV2 : translationPromptV1;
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
              problem: translationProblemSnapshot({ position, puzzle, type: metadata.type, difficulty: metadata.difficulty }),
              structuredUnderstanding: structuredOutput
            }
          });
          const translationMetadata = {
            ...(translated.data?.model || {}),
            ...(translated.model || {})
          };
          if (Object.keys(translationMetadata).length) translationModel = translationMetadata;
          analysis = translated.text || JSON.stringify(structuredOutput, null, 2);
        } catch (translationError) {
          const reason = translationError instanceof Error ? translationError.message : '语言整理暂不可用';
          analysis = '实验模型已生成结构化理解，但语言整理失败：' + reason + '\n\n' +
            JSON.stringify(structuredOutput, null, 2);
        }
      }
      const item = await saveHistory(analysis, position, metadata, puzzle, model, structuredOutput, translationModel, prompt);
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
      setBusy(false, '分析完成。已自动保存到说题历史。');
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
      const result = await window.miniapp.puzzle.random({
        type: type.value || undefined,
        difficulty: difficulty.value || undefined
      });
      currentPuzzle = result;
      currentPosition = {
        boardSize: result.boardSize,
        nextPlayer: result.nextPlayer,
        stones: result.stones
      };
      renderBoard(boardImage, currentPosition);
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
    if (currentPosition) runAnalysis(currentPosition, { type: type.value, difficulty: difficulty.value }, false, currentPuzzle);
  });

  rerunButton.addEventListener('click', () => {
    const item = history.find(entry => entry.id === selectedHistoryId);
    if (item) runAnalysis(item.position, { type: item.type, difficulty: item.difficulty }, true, item.puzzle);
  });

  loadHistory().then(async () => {
    if (!(await ensureGitHubConfigured())) return;
    for (const item of history) {
      if (item.githubPrediction?.status !== 'synced') await syncPredictionToGitHub(item);
      if (item.feedback && item.githubFeedback?.status !== 'synced') await syncFeedbackToGitHub(item);
    }
  });
})();