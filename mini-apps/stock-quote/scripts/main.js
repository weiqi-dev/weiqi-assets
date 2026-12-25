(() => {
  const $ = (id) => document.getElementById(id);
  let gubaController;
  const state = {
    watchlist: [],
    currentQuotes: [],
    quotes: new Map(),
    margins: new Map(),
    expandedMargins: new Set(),
    loadingMargins: new Set(),
    querySequence: 0
  };
  const STORAGE_KEY = 'stock-watchlist-v1';
  const ACTIVE_TAB_STORAGE_KEY = 'stock-quote-active-tab-v1';
  const QUOTE_URL = 'https://qt.gtimg.cn/q=';
  const MAX_QUERY_STOCKS = 20;
  const GUBA_CACHE_KEY = 'stock-guba-analysis-cache-v3';
  const GUBA_CACHE_TTL = 30 * 60 * 1000;

  function normalizeCode(raw) {
    const value = String(raw || '').trim();
    if (/^(sh|sz)\d{6}$/i.test(value)) return value.toLowerCase();
    if (/^hk(?:\d{5}|[a-z][a-z0-9]*)$/i.test(value)) return 'hk' + value.slice(2).toUpperCase();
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
      || /^hk(?:\d{5}|[a-z][a-z0-9]*)$/i.test(value)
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
    const pattern = /v_(s_)?([^=]+)="([^"]*)"/g;
    let match;
    while ((match = pattern.exec(text))) {
      const rawCode = match[2].trim();
      const code = normalizeCode(rawCode.replace(/^r_(hk)/i, '$1'));
      const fields = match[3].split('~');
      const compact = Boolean(match[1]);
      const price = fields[3];
      const change = compact ? fields[4] : fields[31];
      const percent = compact ? fields[5] : fields[32];
      if (fields.length < 6 || !fields[1] || !price || !Number.isFinite(Number(price)) || Number(price) <= 0) continue;
      result.set(code, {
        code,
        name: fields[1],
        price,
        change: change || '--',
        percent: percent || '--',
        amount: (compact ? fields[7] : fields[37]) || '--'
      });
    }
    return result;
  }

  async function loadQuotes(codes) {
    const unique = [...new Set(codes)];
    if (!unique.length) return new Map();
    const text = await requestText(QUOTE_URL + unique.map(code => 's_' + (code.startsWith('hk') && !/^hk\d{5}$/.test(code) ? 'r_hk' + code.slice(2).toUpperCase() : code)).join(','));
    const quotes = parseQuotes(text);
    unique.forEach(code => {
      if (quotes.has(code)) state.quotes.set(code, quotes.get(code));
    });
    return quotes;
  }

  function parseTencentSearch(text) {
    const match = String(text || '').match(/v_hint="([^"]*)"/);
    if (!match || !match[1] || match[1].startsWith('N')) return [];
    const results = [];
    match[1].split('^').forEach(record => {
      const [market, rawCode] = record.split('~');
      if (!market || !rawCode) return;
      let code = '';
      if (market === 'sh' || market === 'sz' || market === 'hk') {
        code = market + rawCode;
      } else if (market === 'us') {
        code = 'us' + rawCode.split('.')[0].toUpperCase();
      }
      if (!code) return;
      try {
        code = normalizeCode(code);
        if (!results.includes(code)) results.push(code);
      } catch {
        // 忽略搜索接口返回的非证券记录。
      }
    });
    return results;
  }

  async function searchTencentSecurities(query) {
    const url = 'https://smartbox.gtimg.cn/s3/?v=2&t=all&c=1&q=' + encodeURIComponent(query);
    const text = await requestText(url);
    return parseTencentSearch(text);
  }

  async function resolveNaturalLanguage(input) {
    const result = await window.miniapp.llm.execute({
      prompt: '根据用户输入，提取用于证券搜索的名称关键词。保留用户原本的证券名称；用户查询一类证券时，可拆成多个具体名称；不确定时不要猜。只输出符合指定结构的 JSON。',
      input: { query: input },
      output: {
        format: 'json',
        schema: {
          type: 'object',
          required: ['queries'],
          additionalProperties: false,
          properties: {
            queries: {
              type: 'array',
              maxItems: 8,
              items: { type: 'string' }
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
    if (!data || !Array.isArray(data.queries)) throw new Error('AI 未能提取证券名称，请尝试输入更具体的名称。');
    const queries = [...new Set(data.queries.map(value => String(value || '').trim()).filter(Boolean))].slice(0, 8);
    if (!queries.length) throw new Error('没有识别到证券名称，请补充公司或指数名称。');

    const codes = [];
    for (const query of queries) {
      const found = await searchTencentSecurities(query);
      found.forEach(code => {
        if (!codes.includes(code)) codes.push(code);
      });
      if (codes.length >= MAX_QUERY_STOCKS) break;
    }
    if (!codes.length) {
      const fallback = await searchTencentSecurities(String(input || '').trim());
      fallback.forEach(code => {
        if (!codes.includes(code)) codes.push(code);
      });
    }
    if (!codes.length) throw new Error('证券搜索没有找到匹配结果，请尝试输入证券的完整名称或代码。');
    return codes.slice(0, MAX_QUERY_STOCKS);
  }

  function el(tag, className, text) {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined) node.textContent = text;
    return node;
  }

  function formatAmount(value) {
    const amount = Number(value);
    if (!Number.isFinite(amount) || amount < 0) return '--';
    if (amount >= 10000) return (amount / 10000).toFixed(2) + ' 亿元';
    return amount.toFixed(2) + ' 万元';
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
    card.append(top, el('p', 'change', '涨跌额 ' + quote.change + '　成交额 ' + formatAmount(quote.amount)));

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
    button.disabled = gubaController.isLoading(code);
    button.addEventListener('click', () => gubaController.analyze(code));
    return button;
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

  function switchTab(name, persist = true) {
    if (name !== 'query' && name !== 'watchlist') return;
    document.querySelectorAll('.tab').forEach(button => {
      const active = button.dataset.tab === name;
      button.classList.toggle('active', active);
      button.setAttribute('aria-selected', active ? 'true' : 'false');
    });
    $('query-panel').hidden = name !== 'query';
    $('watchlist-panel').hidden = name !== 'watchlist';
    if (persist) {
      window.miniapp.storage.set(ACTIVE_TAB_STORAGE_KEY, name).catch(error => {
        console.warn('[StockQuote] 保存当前标签页失败：', error);
      });
    }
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
      const savedTab = await window.miniapp.storage.get(ACTIVE_TAB_STORAGE_KEY);
      switchTab(savedTab === 'watchlist' ? 'watchlist' : 'query', false);
      renderWatchlist();
      if (state.watchlist.length) await refreshWatchlist();
    } catch (error) {
      setStatus('watch', '读取本地自选列表失败：' + (error instanceof Error ? error.message : String(error)), true);
    }
  }

  gubaController = window.StockQuoteGuba.create({
    getQuote: code => state.quotes.get(code),
    onLoadingChange: renderWatchlist
  });

  init();
})();