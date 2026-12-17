(() => {
  const $ = (id) => document.getElementById(id);
  const state = {
    watchlist: [],
    currentQuotes: [],
    quotes: new Map(),
    margins: new Map(),
    expandedMargins: new Set(),
    loadingMargins: new Set(),
    loadingGuba: new Set(),
    querySequence: 0
  };
  const STORAGE_KEY = 'stock-watchlist-v1';
  const QUOTE_URL = 'https://qt.gtimg.cn/q=';
  const MAX_QUERY_STOCKS = 20;
  const GUBA_CACHE_KEY = 'stock-guba-analysis-cache-v2';
  const GUBA_CACHE_TTL = 30 * 60 * 1000;

  function normalizeCode(raw) {
    const value = String(raw || '').trim();
    if (/^(sh|sz)\d{6}$/i.test(value)) return value.toLowerCase();
    if (/^hk\d{5}$/i.test(value)) return value.toLowerCase();
    if (/^us[a-z][a-z0-9.]*$/i.test(value)) return 'us' + value.slice(2).toUpperCase();
    if (/^\d{6}$/.test(value)) {
      if (value.startsWith('6')) return 'sh' + value;
      if (value.startsWith('0') || value.startsWith('3')) return 'sz' + value;
    }
    if (/^\d{5}$/.test(value)) return 'hk' + value;
    if (/^[A-Za-z][A-Za-z0-9.]*$/.test(value)) return 'us' + value.toUpperCase();
    throw new Error('无法识别股票代码：' + value);
  }

  function directCodes(input) {
    const parts = String(input || '').trim().split(/[\s,，、;；]+/).filter(Boolean);
    if (!parts.length) return null;
    const isExplicitCode = value =>
      /^(sh|sz)\d{6}$/i.test(value)
      || /^hk\d{5}$/i.test(value)
      || /^us[a-z][a-z0-9.]*$/i.test(value)
      || /^\d{6}$/.test(value)
      || /^\d{5}$/.test(value)
      || /^[A-Z][A-Z0-9.]*$/.test(value);
    if (!parts.every(isExplicitCode)) return null;
    try {
      return [...new Set(parts.map(normalizeCode))];
    } catch {
      return null;
    }
  }

  function isMarginEligibleStock(code) {
    return /^(sh(600|601|603|605|688|689)\d{3}|sz(000|001|002|003|300|301)\d{3})$/.test(code);
  }

  function setStatus(target, message, error = false) {
    const node = $(target === 'watch' ? 'watch-status' : 'query-status');
    node.textContent = message;
    node.classList.toggle('error', error);
  }

  async function requestText(url) {
    const response = await window.miniapp.network.fetch(url);
    if (!response.ok) throw new Error('网络请求失败：HTTP ' + response.status);
    return response.text;
  }

  function parseQuotes(text) {
    const result = new Map();
    const pattern = /v_s_([^=]+)="([^"]*)"/g;
    let match;
    while ((match = pattern.exec(text))) {
      const code = match[1].trim().toLowerCase();
      const fields = match[2].split('~');
      if (fields.length < 6 || !fields[1] || !fields[3] || fields[3] === '0.00') continue;
      result.set(code, {
        code,
        name: fields[1],
        price: fields[3],
        change: fields[4] || '--',
        percent: fields[5] || '--',
        volume: fields[6] || '--'
      });
    }
    return result;
  }

  async function loadQuotes(codes) {
    const unique = [...new Set(codes)];
    if (!unique.length) return new Map();
    const text = await requestText(QUOTE_URL + unique.map(code => 's_' + code).join(','));
    const quotes = parseQuotes(text);
    unique.forEach(code => {
      if (quotes.has(code)) state.quotes.set(code, quotes.get(code));
    });
    return quotes;
  }

  async function resolveNaturalLanguage(input) {
    const result = await window.miniapp.llm.execute({
      prompt: [
        '你是股票代码识别器。根据用户的自然语言，识别其明确想查询的证券，并返回可用于腾讯财经行情接口的标准代码。',
        '只返回确定的证券，不要编造代码；无法确定时返回空 stocks 数组。',
        '代码格式：沪市 sh 加 6 位数字，深市 sz 加 6 位数字，港股 hk 加 5 位数字，美股 us 加大写 ticker。',
        '例如：贵州茅台为 sh600519，腾讯控股为 hk00700；A股指数行情可识别为上证指数 sh000001、深证成指 sz399001、创业板指 sz399006；用户明确要求沪深300、上证50、中证500时，分别可识别 sh000300、sh000016、sh000905。',
        '不要把公司名称、指数名称或说明文字放入 code。最多返回 20 个证券，按用户表达的相关性排序。'
      ].join('\n'),
      input: { query: input },
      output: {
        format: 'json',
        schema: {
          type: 'object',
          required: ['stocks'],
          additionalProperties: false,
          properties: {
            stocks: {
              type: 'array',
              maxItems: MAX_QUERY_STOCKS,
              items: {
                type: 'object',
                required: ['code'],
                additionalProperties: false,
                properties: {
                  code: { type: 'string' }
                }
              }
            }
          }
        }
      }
    });
    let data = result.data;
    if (!data && result.text) {
      try { data = JSON.parse(result.text); }
      catch { throw new Error('AI 返回结果不是有效 JSON，请重试。'); }
    }
    if (!data || !Array.isArray(data.stocks)) throw new Error('AI 未能识别出股票代码，请尝试输入更具体的名称。');
    const codes = [];
    data.stocks.slice(0, MAX_QUERY_STOCKS).forEach(item => {
      try {
        const code = normalizeCode(item && item.code);
        if (!codes.includes(code)) codes.push(code);
      } catch {
        // 忽略模型返回的无效代码，不将其用于网络请求。
      }
    });
    if (!codes.length) throw new Error('没有识别到有效股票代码，请补充公司或指数名称。');
    return codes;
  }

  function el(tag, className, text) {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined) node.textContent = text;
    return node;
  }

  function quoteCard(quote, mode) {
    const card = el('article', 'quote-card');
    const top = el('div', 'quote-top');
    const identity = el('div', 'identity');
    identity.append(el('strong', 'stock-name', quote.name), el('small', '', quote.code.toUpperCase()));
    const price = el('div', 'price-block');
    const percent = Number(quote.percent);
    price.append(
      el('strong', 'price', quote.price),
      el('span', percent >= 0 ? 'positive' : 'negative', quote.percent + '%')
    );
    top.append(identity, price);
    card.append(top, el('p', 'change', '涨跌额 ' + quote.change + '　成交量 ' + quote.volume));

    const actions = el('div', 'card-actions');
    if (mode === 'query') {
      const added = state.watchlist.includes(quote.code);
      const add = el('button', added ? 'quiet' : 'secondary', added ? '已在自选' : '加入自选');
      add.disabled = added;
      add.addEventListener('click', () => addWatch(quote.code));
      actions.append(add);
    } else {
      const remove = el('button', 'quiet danger', '移除自选');
      remove.addEventListener('click', () => removeWatch(quote.code));
      actions.append(remove);
      if (isMarginEligibleStock(quote.code)) {
        const expanded = state.expandedMargins.has(quote.code);
        const toggle = el('button', 'secondary', expanded ? '收起融资融券' : '融资融券');
        toggle.setAttribute('aria-expanded', expanded ? 'true' : 'false');
        toggle.addEventListener('click', () => toggleMargin(quote.code));
        actions.append(toggle);
      }
      const guba = createGubaButton(quote.code);
      actions.append(guba);
    }
    card.append(actions);

    if (mode === 'watch' && isMarginEligibleStock(quote.code) && state.expandedMargins.has(quote.code)) {
      card.append(renderMarginPanel(quote.code));
    }
    return card;
  }

  function createGubaButton(code) {
    const button = el('button', 'secondary', '股吧看点');
    button.type = 'button';
    button.disabled = state.loadingGuba.has(code);
    button.addEventListener('click', () => analyzeGuba(code));
    return button;
  }

  function closeGubaDialog() {
    const dialog = $('guba-dialog');
    if (dialog) dialog.remove();
  }

  function showGubaDialog({ title, subtitle, content, refreshable = false, onRefresh }) {
    closeGubaDialog();
    const overlay = el('div', 'guba-dialog-backdrop');
    overlay.id = 'guba-dialog';
    overlay.setAttribute('role', 'presentation');
    const dialog = el('section', 'guba-dialog');
    dialog.setAttribute('role', 'dialog');
    dialog.setAttribute('aria-modal', 'true');
    dialog.setAttribute('aria-labelledby', 'guba-dialog-title');

    const header = el('div', 'guba-dialog-header');
    const heading = el('div', 'guba-dialog-heading');
    const titleNode = el('h2', '', title);
    titleNode.id = 'guba-dialog-title';
    heading.append(titleNode, el('p', 'guba-dialog-subtitle', subtitle));
    const actions = el('div', 'guba-dialog-actions');
    if (refreshable) {
      const refresh = el('button', 'guba-dialog-refresh', '刷新分析');
      refresh.type = 'button';
      refresh.addEventListener('click', () => {
        closeGubaDialog();
        if (typeof onRefresh === 'function') onRefresh();
      });
      actions.append(refresh);
    }
    const close = el('button', 'guba-dialog-close', '关闭');
    close.type = 'button';
    close.setAttribute('aria-label', '关闭股吧分析');
    close.addEventListener('click', closeGubaDialog);
    actions.append(close);
    header.append(heading, actions);

    const body = el('div', 'guba-dialog-content');
    body.textContent = content;
    dialog.append(header, body);
    overlay.append(dialog);
    overlay.addEventListener('click', event => {
      if (event.target === overlay) closeGubaDialog();
    });
    document.body.append(overlay);
    close.focus();
  }

  async function readGubaCache() {
    try {
      const value = await window.miniapp.storage.get(GUBA_CACHE_KEY);
      return value && typeof value === 'object' ? value : {};
    } catch {
      return {};
    }
  }

  async function writeGubaCache(cache) {
    try { await window.miniapp.storage.set(GUBA_CACHE_KEY, cache); }
    catch { /* 缓存写入失败不影响本次分析结果展示。 */ }
  }

  async function analyzeGuba(code, options = {}) {
    if (state.loadingGuba.has(code)) return;
    const quote = state.quotes.get(code);
    const stockName = quote ? quote.name : code.toUpperCase();
    const forumCode = /^(sh|sz)\\d{6}$/.test(code) ? code.slice(2)
      : /^hk\\d{5}$/.test(code) ? code.slice(2) : '';
    if (!forumCode) {
      showGubaDialog({
        title: stockName + ' · 股吧看点',
        subtitle: code.toUpperCase() + ' · 东方财富股吧',
        content: '暂不支持该证券：未找到可确认的东方财富个股股吧代码。'
      });
      return;
    }

    state.loadingGuba.add(code);
    renderWatchlist();
    const forceRefresh = options.forceRefresh === true;
    try {
      const cache = await readGubaCache();
      const cached = cache[code];
      if (!forceRefresh && cached && cached.expiresAt > Date.now() && cached.content) {
        showGubaDialog({
          title: stockName + ' · 股吧看点',
          subtitle: code.toUpperCase() + ' · 缓存结果 · ' + new Date(cached.updatedAt).toLocaleString(),
          content: cached.content,
          refreshable: true,
          onRefresh: () => analyzeGuba(code, { forceRefresh: true })
        });
        return;
      }

      const forumUrl = 'https://guba.eastmoney.com/list,' + forumCode + '.html';
      const result = await window.miniapp.llm.execute({
        prompt: [
          '你是一名客观、审慎的证券舆情研究员。请实际访问并分析东方财富网对应股票的股吧，不要只根据股票名称或行情常识推测。',
          '目标证券：' + stockName + '（' + code.toUpperCase() + '），东方财富股吧代码：' + forumCode + '。',
          '目标页面：' + forumUrl,
          '必须先使用 web_fetch 读取目标股吧页面；若返回内容被截断，使用 web_cache_read 获取完整内容。根据页面中的真实帖子标题、正文片段、发布时间、互动情况分析；必要时跟进有代表性的帖子链接。只分析页面实际提供的内容。',
          '优先观察最近发布的帖子（尽可能覆盖最近24小时；若页面没有时间信息或数据不足，明确说明实际覆盖范围），只提炼重复出现、具有代表性的观点，不逐条复述帖子。',
          '区分事实、用户观点和未经证实的传闻；过滤刷屏、情绪化表达和重复内容。不得把少数极端言论说成整体共识，不得编造帖子、数量、时间或情绪比例。',
          '如果页面访问失败、被拦截、内容为空或无法确认对应股票，明确报告失败原因，不要用其他来源或常识冒充股吧观点。',
          '输出必须简洁，中文总长度严格控制在800字以内，建议300-500字；不要表格，不要长篇背景介绍，不要逐帖罗列，不要重复结论。',
          '只输出普通文本，不得使用任何 Markdown 格式。不要使用井号标题、星号加粗、项目符号、编号列表、引用符号、代码块或 Markdown 表格。',
          '按以下四个自然段组织内容，每段开头使用普通文字标签，不添加 Markdown 符号：整体情绪：说明热度、样本范围和总体倾向。多空分歧：概括各自最核心的一两条理由。关键关注：指出值得留意的催化、争议或风险。简要结论：用一句话概括舆情及其局限。股吧言论不代表事实，也不构成投资建议。'
        ].join('\n'),
        input: {
          stock: { name: stockName, code: code.toUpperCase() },
          forumUrl
        }
      });
      const output = result && (result.text || (result.data && (
        typeof result.data === 'string' ? result.data : JSON.stringify(result.data)
      )));
      if (!output || !String(output).trim()) throw new Error('LLM 没有返回股吧分析内容。');
      const rawContent = String(output).trim();
      const characters = Array.from(rawContent);
      const content = characters.length > 800
        ? characters.slice(0, 780).join('').replace(/\\s+$/, '') + '\n\n（内容已按800字上限截断）'
        : rawContent;
      cache[code] = { content, updatedAt: Date.now(), expiresAt: Date.now() + GUBA_CACHE_TTL };
      await writeGubaCache(cache);
      showGubaDialog({
        title: stockName + ' · 股吧看点',
        subtitle: code.toUpperCase() + (forceRefresh ? ' · 已重新分析' : ' · 东方财富股吧'),
        content,
        refreshable: true,
        onRefresh: () => analyzeGuba(code, { forceRefresh: true })
      });
    } catch (error) {
      showGubaDialog({
        title: stockName + ' · 股吧看点',
        subtitle: code.toUpperCase() + ' · 东方财富股吧',
        content: '分析失败：' + (error instanceof Error ? error.message : String(error)),
        refreshable: true,
        onRefresh: () => analyzeGuba(code, { forceRefresh: true })
      });
    } finally {
      state.loadingGuba.delete(code);
      renderWatchlist();
    }
  }

  function renderMarginPanel(code) {
    const balance = el('div', 'balance-panel');
    const margin = state.margins.get(code);
    if (margin && margin.ok) {
      balance.append(
        balanceItem('融资余额', formatYi(margin.financingBalance)),
        balanceItem('融券余额', formatYi(margin.securitiesLendingBalance)),
        el('p', 'balance-meta', '数据日期：' + margin.date)
      );
    } else if (state.loadingMargins.has(code)) {
      balance.append(
        balanceItem('融资余额', '加载中…'),
        balanceItem('融券余额', '加载中…'),
        el('p', 'balance-meta', '正在获取最新融资融券数据…')
      );
    } else {
      balance.append(
        balanceItem('融资余额', '暂不可用'),
        balanceItem('融券余额', '暂不可用'),
        el('p', 'balance-meta', margin ? margin.error : '点击“融资融券”加载数据')
      );
    }
    return balance;
  }

  async function toggleMargin(code) {
    if (!isMarginEligibleStock(code)) return;
    if (state.expandedMargins.has(code)) {
      state.expandedMargins.delete(code);
      renderWatchlist();
      return;
    }
    state.expandedMargins.add(code);
    renderWatchlist();
    const cached = state.margins.get(code);
    if (cached && cached.ok || state.loadingMargins.has(code)) return;
    state.loadingMargins.add(code);
    renderWatchlist();
    try {
      state.margins.set(code, await loadMargin(code));
    } catch (error) {
      state.margins.set(code, { ok: false, error: error instanceof Error ? error.message : String(error) });
    } finally {
      state.loadingMargins.delete(code);
      if (state.expandedMargins.has(code)) renderWatchlist();
    }
  }

  function balanceItem(label, value) {
    const item = el('div', 'balance-item');
    item.append(el('span', 'balance-label', label), el('strong', 'balance-value', value));
    return item;
  }

  function formatYi(value) {
    if (value === null || value === undefined || !Number.isFinite(Number(value))) return '--';
    return (Number(value) / 100000000).toFixed(2) + ' 亿元';
  }

  function renderQueryResults() {
    const root = $('query-results');
    root.replaceChildren();
    $('result-count').textContent = state.currentQuotes.length ? state.currentQuotes.length + ' 个结果' : '';
    if (!state.currentQuotes.length) {
      root.append(el('p', 'empty', '没有可展示的行情结果。'));
      return;
    }
    state.currentQuotes.forEach(quote => root.append(quoteCard(quote, 'query')));
  }

  function renderWatchlist() {
    const root = $('watchlist');
    root.replaceChildren();
    if (!state.watchlist.length) {
      root.append(el('p', 'empty', '还没有自选股。请先在查询页添加。'));
      return;
    }
    state.watchlist.forEach(code => {
      const quote = state.quotes.get(code);
      if (quote) {
        root.append(quoteCard(quote, 'watch'));
      } else {
        const card = el('article', 'quote-card');
        card.append(el('strong', 'stock-name', code.toUpperCase()));
        card.append(el('p', 'hint', '尚未取得行情数据'));
        const actions = el('div', 'card-actions');
        const remove = el('button', 'quiet danger', '移除自选');
        remove.addEventListener('click', () => removeWatch(code));
        actions.append(remove);
        if (isMarginEligibleStock(code)) {
          const expanded = state.expandedMargins.has(code);
          const toggle = el('button', 'secondary', expanded ? '收起融资融券' : '融资融券');
          toggle.setAttribute('aria-expanded', expanded ? 'true' : 'false');
          toggle.addEventListener('click', () => toggleMargin(code));
          actions.append(toggle);
          if (expanded) card.append(renderMarginPanel(code));
        }
        actions.append(createGubaButton(code));
        card.append(actions);
        root.append(card);
      }
    });
  }

  async function persistWatchlist() {
    await window.miniapp.storage.set(STORAGE_KEY, state.watchlist);
  }

  async function loadMargin(code) {
    if (!code.startsWith('sh') && !code.startsWith('sz')) {
      return { ok: false, error: '融资融券数据仅支持沪深 A 股' };
    }
    const stockCode = code.slice(2);
    const params = new URLSearchParams({
      reportName: 'RPTA_WEB_RZRQ_GGMX',
      columns: 'ALL',
      filter: '(SCODE="' + stockCode + '")',
      pageNumber: '1',
      pageSize: '1',
      sortColumns: 'DATE',
      sortTypes: '-1'
    });
    const raw = await requestText('https://datacenter-web.eastmoney.com/api/data/v1/get?' + params.toString());
    const payload = JSON.parse(raw);
    const row = payload && payload.result && Array.isArray(payload.result.data) ? payload.result.data[0] : null;
    if (!row) return { ok: false, error: '暂无融资融券数据' };
    return {
      ok: true,
      date: String(row.DATE || '').slice(0, 10) || '--',
      financingBalance: Number(row.RZYE || 0),
      securitiesLendingBalance: Number(row.RQYE || 0)
    };
  }

  async function refreshWatchlist() {
    if (!state.watchlist.length) {
      renderWatchlist();
      setStatus('watch', '自选列表为空。');
      return;
    }
    $('refresh-button').disabled = true;
    setStatus('watch', '正在刷新 ' + state.watchlist.length + ' 只自选股的行情…');
    try {
      const quotes = await loadQuotes(state.watchlist);
      renderWatchlist();
      const missing = state.watchlist.filter(code => !quotes.has(code));
      const parts = ['自选行情已刷新'];
      if (missing.length) parts.push('行情未取得：' + missing.join('、'));
      setStatus('watch', parts.join('；'), missing.length > 0);
    } catch (error) {
      setStatus('watch', error instanceof Error ? error.message : String(error), true);
    } finally {
      $('refresh-button').disabled = false;
    }
  }

  async function queryStocks() {
    const input = $('stock-input').value.trim();
    if (!input) {
      setStatus('query', '请输入股票代码、公司名称或查询描述。', true);
      return;
    }
    const sequence = ++state.querySequence;
    $('query-button').disabled = true;
    state.currentQuotes = [];
    renderQueryResults();
    try {
      let codes = directCodes(input);
      if (codes) {
        setStatus('query', '识别到 ' + codes.length + ' 个股票代码，正在获取行情…');
      } else {
        setStatus('query', '正在使用 AI 识别股票或指数代码…');
        codes = await resolveNaturalLanguage(input);
        if (sequence !== state.querySequence) return;
        setStatus('query', '已识别 ' + codes.length + ' 个代码，正在获取行情…');
      }
      if (codes.length > MAX_QUERY_STOCKS) codes = codes.slice(0, MAX_QUERY_STOCKS);
      const quotes = await loadQuotes(codes);
      if (sequence !== state.querySequence) return;
      state.currentQuotes = codes.map(code => quotes.get(code)).filter(Boolean);
      renderQueryResults();
      const missing = codes.filter(code => !quotes.has(code));
      setStatus('query', state.currentQuotes.length
        ? '查询完成。' + (missing.length ? '未取得报价：' + missing.join('、') : '')
        : '没有取得有效报价，请检查代码或稍后重试。',
      state.currentQuotes.length === 0 || missing.length > 0);
    } catch (error) {
      if (sequence !== state.querySequence) return;
      setStatus('query', error instanceof Error ? error.message : String(error), true);
    } finally {
      if (sequence === state.querySequence) $('query-button').disabled = false;
    }
  }

  async function addWatch(code) {
    if (state.watchlist.includes(code)) return;
    state.watchlist.push(code);
    await persistWatchlist();
    renderQueryResults();
    renderWatchlist();
    setStatus('query', '已加入自选。');
  }

  async function removeWatch(code) {
    state.watchlist = state.watchlist.filter(item => item !== code);
    await persistWatchlist();
    renderQueryResults();
    renderWatchlist();
    setStatus('watch', '已从自选中移除。');
  }

  function switchTab(name) {
    document.querySelectorAll('.tab').forEach(button => {
      const active = button.dataset.tab === name;
      button.classList.toggle('active', active);
      button.setAttribute('aria-selected', active ? 'true' : 'false');
    });
    $('query-panel').hidden = name !== 'query';
    $('watchlist-panel').hidden = name !== 'watchlist';
  }

  async function init() {
    document.querySelectorAll('.tab').forEach(button => {
      button.addEventListener('click', () => switchTab(button.dataset.tab));
    });
    $('query-button').addEventListener('click', queryStocks);
    $('stock-input').addEventListener('keydown', event => {
      if (event.key === 'Enter' && (event.ctrlKey || event.metaKey)) queryStocks();
    });
    $('refresh-button').addEventListener('click', refreshWatchlist);
    try {
      const saved = await window.miniapp.storage.get(STORAGE_KEY);
      if (Array.isArray(saved)) {
        state.watchlist = [...new Set(saved.filter(value => typeof value === 'string').map(value => value.toLowerCase()))];
      }
      renderWatchlist();
      if (state.watchlist.length) await refreshWatchlist();
    } catch (error) {
      setStatus('watch', '读取本地自选列表失败：' + (error instanceof Error ? error.message : String(error)), true);
    }
  }

  init();
})();