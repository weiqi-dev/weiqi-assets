(() => {
  const $ = (id) => document.getElementById(id);
  const state = { watchlist: [], current: null, quotes: new Map() };
  const STORAGE_KEY = 'stock-watchlist-v1';
  const QUOTE_URL = 'https://qt.gtimg.cn/q=';

  function normalizeCode(raw) {
    const value = String(raw || '').trim();
    if (/^(sh|sz)\\d{6}$/i.test(value)) return value.toLowerCase();
    if (/^hk\\d{5}$/i.test(value)) return value.toLowerCase();
    if (/^us[a-z][a-z0-9.]*$/i.test(value)) return 'us' + value.slice(2).toUpperCase();
    if (/^\\d{6}$/.test(value)) {
      if (value.startsWith('6')) return 'sh' + value;
      if (value.startsWith('0') || value.startsWith('3')) return 'sz' + value;
    }
    if (/^\\d{5}$/.test(value)) return 'hk' + value;
    if (/^[A-Za-z][A-Za-z0-9.]*$/.test(value)) return 'us' + value.toUpperCase();
    throw new Error('代码格式不正确。沪市用 sh600519，深市用 sz000001，港股用 hk00700，美股用 usAAPL。');
  }

  function setStatus(message, error = false) {
    $('status').textContent = message;
    $('status').classList.toggle('error', error);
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

  function el(tag, className, text) {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined) node.textContent = text;
    return node;
  }

  function quoteCard(quote, withActions = false) {
    const card = el('article', 'quote-card');
    const top = el('div', 'quote-top');
    const identity = el('div', 'identity');
    identity.append(el('strong', 'stock-name', quote.name), el('small', '', quote.code.toUpperCase()));
    const price = el('div', 'price-block');
    price.append(el('strong', 'price', quote.price), el('span', Number(quote.percent) >= 0 ? 'positive' : 'negative', quote.percent + '%'));
    top.append(identity, price);
    const change = el('p', 'change', '涨跌额 ' + quote.change + '　成交量 ' + quote.volume);
    card.append(top, change);
    if (withActions) {
      const actions = el('div', 'card-actions');
      const margin = el('button', 'quiet', '融资余额');
      margin.addEventListener('click', () => loadMargin(quote));
      const remove = el('button', 'quiet danger', '移除自选');
      remove.addEventListener('click', () => removeWatch(quote.code));
      actions.append(margin, remove);
      card.append(actions);
    }
    return card;
  }

  function renderCurrent() {
    const root = $('current-quote');
    root.replaceChildren();
    if (!state.current) {
      root.className = 'empty';
      root.textContent = '输入股票代码后查询行情。';
      $('add-button').disabled = true;
      return;
    }
    root.className = '';
    root.append(quoteCard(state.current));
    $('add-button').disabled = state.watchlist.includes(state.current.code);
    $('add-button').textContent = state.watchlist.includes(state.current.code) ? '已在自选' : '加入自选';
  }

  function renderWatchlist() {
    const root = $('watchlist');
    root.replaceChildren();
    if (!state.watchlist.length) {
      root.append(el('p', 'empty', '还没有自选股。查询股票后可以加入自选。'));
      return;
    }
    state.watchlist.forEach(code => {
      const quote = state.quotes.get(code);
      if (quote) root.append(quoteCard(quote, true));
      else {
        const pending = el('article', 'quote-card');
        pending.append(el('strong', 'stock-name', code.toUpperCase()), el('p', 'hint', '尚无行情数据'));
        const remove = el('button', 'quiet danger', '移除自选');
        remove.addEventListener('click', () => removeWatch(code));
        pending.append(remove);
        root.append(pending);
      }
    });
  }

  async function persistWatchlist() {
    await window.miniapp.storage.set(STORAGE_KEY, state.watchlist);
  }

  async function queryOne() {
    let code;
    try { code = normalizeCode($('stock-code').value); }
    catch (error) { setStatus(error.message, true); return; }
    setStatus('正在获取行情…');
    $('query-button').disabled = true;
    try {
      const quotes = await loadQuotes([code]);
      state.current = quotes.get(code) || null;
      if (!state.current) throw new Error('没有取得有效报价，请检查代码或稍后重试。');
      renderCurrent();
      setStatus('行情已更新。数据来自腾讯财经，可能存在延迟。');
    } catch (error) {
      state.current = null;
      renderCurrent();
      setStatus(error instanceof Error ? error.message : String(error), true);
    } finally {
      $('query-button').disabled = false;
    }
  }

  async function addCurrent() {
    if (!state.current || state.watchlist.includes(state.current.code)) return;
    state.watchlist.push(state.current.code);
    await persistWatchlist();
    renderCurrent();
    renderWatchlist();
    setStatus('已加入自选。');
  }

  async function removeWatch(code) {
    state.watchlist = state.watchlist.filter(item => item !== code);
    await persistWatchlist();
    renderCurrent();
    renderWatchlist();
    setStatus('已从自选中移除。');
  }

  async function refreshWatchlist() {
    if (!state.watchlist.length) {
      setStatus('自选列表为空。');
      return;
    }
    $('refresh-button').disabled = true;
    setStatus('正在刷新 ' + state.watchlist.length + ' 只自选股…');
    try {
      const quotes = await loadQuotes(state.watchlist);
      renderWatchlist();
      const missing = state.watchlist.filter(code => !quotes.has(code));
      setStatus(missing.length ? '刷新完成，以下代码未取得报价：' + missing.join('、') : '自选行情已全部更新。', missing.length > 0);
    } catch (error) {
      setStatus(error instanceof Error ? error.message : String(error), true);
    } finally {
      $('refresh-button').disabled = false;
    }
  }

  async function loadMargin(quote) {
    if (!quote.code.startsWith('sh') && !quote.code.startsWith('sz')) {
      setStatus('融资融券数据仅支持沪深 A 股。', true);
      return;
    }
    setStatus('正在查询 ' + quote.name + ' 的最新融资余额…');
    try {
      const code = quote.code.slice(2);
      const params = new URLSearchParams({
        reportName: 'RPTA_WEB_RZRQ_GGMX',
        columns: 'ALL',
        filter: '(SCODE="' + code + '")',
        pageNumber: '1',
        pageSize: '1',
        sortColumns: 'DATE',
        sortTypes: '-1'
      });
      const raw = await requestText('https://datacenter-web.eastmoney.com/api/data/v1/get?' + params.toString());
      const payload = JSON.parse(raw);
      const row = payload && payload.result && Array.isArray(payload.result.data) ? payload.result.data[0] : null;
      if (!row) throw new Error('东方财富没有返回融资余额数据。');
      const yi = value => (Number(value || 0) / 100000000).toFixed(2) + ' 亿元';
      const delta = Number(row.RZJME || 0);
      setStatus('融资数据日期 ' + String(row.DATE || '').slice(0, 10) +
        '：融资余额 ' + yi(row.RZYE) + '；融券余额 ' + yi(row.RQYE) +
        '；融资融券余额 ' + yi(row.RZRQYE) + '；融资余额变动 ' +
        (delta > 0 ? '↑' : delta < 0 ? '↓' : '') + yi(Math.abs(delta)));
    } catch (error) {
      setStatus(error instanceof Error ? error.message : String(error), true);
    }
  }

  async function init() {
    $('query-button').addEventListener('click', queryOne);
    $('stock-code').addEventListener('keydown', event => {
      if (event.key === 'Enter') queryOne();
    });
    $('add-button').addEventListener('click', addCurrent);
    $('refresh-button').addEventListener('click', refreshWatchlist);
    try {
      const saved = await window.miniapp.storage.get(STORAGE_KEY);
      if (Array.isArray(saved)) state.watchlist = [...new Set(saved.filter(value => typeof value === 'string').map(value => value.toLowerCase()))];
      renderWatchlist();
      if (state.watchlist.length) await refreshWatchlist();
    } catch (error) {
      setStatus('读取本地自选列表失败：' + (error instanceof Error ? error.message : String(error)), true);
    }
  }

  init();
})();