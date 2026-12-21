(() => {
  const $ = id => document.getElementById(id);
  const state = {
    page: 1,
    pageSize: 20,
    items: [],
    seen: new Set(),
    loading: false,
    hasMore: true,
    summarizing: false
  };

  function node(tag, cls, value) {
    const el = document.createElement(tag);
    if (cls) el.className = cls;
    if (value !== undefined) el.textContent = value;
    return el;
  }

  function status(message, error = false) {
    $('status').textContent = message;
    $('status').classList.toggle('error', error);
  }

  function itemKey(item) {
    return String(item.id || item.newsId || item.url || item.jumpUrl || item.title || '');
  }

  function formatNewsTime(value) {
    if (value === undefined || value === null || value === '') return '';
    const raw = String(value).trim();
    let date;
    if (/^\d+(?:\.\d+)?$/.test(raw)) {
      const timestamp = Number(raw);
      date = new Date(timestamp < 1e12 ? timestamp * 1000 : timestamp);
    } else {
      date = new Date(raw);
    }
    if (Number.isNaN(date.getTime())) return raw;
    return new Intl.DateTimeFormat('zh-CN', {
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      hour12: false
    }).format(date);
  }
  function render() {
    const root = $('news');
    root.replaceChildren();
    $('count').textContent = state.items.length ? '已加载 ' + state.items.length + ' 条' : '';
    if (!state.items.length) {
      root.append(node('p', 'empty', '暂时没有新闻。'));
      return;
    }
    state.items.forEach((item, index) => {
      const card = node('article', 'news-item');
      const title = node('button', 'headline', item.title || '未命名新闻');
      title.type = 'button';
      title.setAttribute('aria-expanded', 'false');
      title.setAttribute('aria-controls', 'digest-' + index);
      const digest = node('p', 'digest', item.digest || item.content || '暂无新闻摘要。');
      digest.id = 'digest-' + index;
      digest.hidden = true;
      title.addEventListener('click', () => {
        digest.hidden = !digest.hidden;
        title.setAttribute('aria-expanded', String(!digest.hidden));
      });
      card.append(title);
      const meta = node('div', 'meta');
      if (item.ctime || item.time) meta.append(node('span', '', formatNewsTime(item.ctime || item.time)));
      if (item.source) meta.append(node('span', '', item.source));
      const rawTags = item.tag || item.type;
      const tags = (Array.isArray(rawTags) ? rawTags : String(rawTags || '').split(/[,，]/))
        .map(tag => String(tag).trim())
        .filter(Boolean);
      tags.forEach(tag => meta.append(node('span', 'tag', tag)));
      card.append(meta, digest);
      root.append(card);
    });
    $('summarize').disabled = state.summarizing || !state.items.length;
  }

  const RETRY_DELAYS = [500, 1000, 2000, 4000];
  const RETRYABLE_STATUSES = new Set([403, 408, 425, 429, 500, 502, 503, 504]);

  const wait = ms => new Promise(resolve => setTimeout(resolve, ms));

  async function fetchNewsWithRetry(targetUrl, headers) {
    let lastError;
    for (let attempt = 0; attempt <= RETRY_DELAYS.length; attempt++) {
      try {
        const response = await window.miniapp.network.fetch(targetUrl, headers);
        if (response.ok || !RETRYABLE_STATUSES.has(response.status)) {
          if (!response.ok) throw new Error('新闻接口请求失败：HTTP ' + response.status);
          return response;
        }
        lastError = new Error('新闻接口请求失败：HTTP ' + response.status);
      } catch (error) {
        lastError = error instanceof Error ? error : new Error(String(error));
        const statusMatch = /^新闻接口请求失败：HTTP (\\d+)$/.exec(lastError.message);
        if (statusMatch && !RETRYABLE_STATUSES.has(Number(statusMatch[1]))) throw lastError;
      }

      if (attempt === RETRY_DELAYS.length) break;
      status((lastError?.message || '网络请求失败') + '，正在重试（' + (attempt + 1) + '/' + RETRY_DELAYS.length + '）');
      await wait(RETRY_DELAYS[attempt]);
    }
    throw lastError || new Error('新闻接口请求失败');
  }

  async function loadMore() {
    if (state.loading || !state.hasMore) return;
    state.loading = true;
    $('loading').hidden = false;
    $('end').hidden = true;
    $('refresh').disabled = true;
    try {
      const params = new URLSearchParams({
        page: String(state.page),
        tag: '',
        track: 'website',
        pagesize: String(state.pageSize)
      });
      const targetUrl = 'https://news.10jqka.com.cn/tapp/news/push/stock/?' + params;
      const response = await fetchNewsWithRetry(targetUrl, {
        Accept: 'application/json, text/plain, */*',
        'Accept-Language': 'zh-CN,zh;q=0.9,en;q=0.8',
        'User-Agent': 'Mozilla/5.0',
        Referer: 'https://news.10jqka.com.cn/',
        'X-Requested-With': 'XMLHttpRequest'
      });
      const data = JSON.parse(response.text);
      if (!data || !data.data || !Array.isArray(data.data.list)) {
        throw new Error('新闻接口返回的数据格式不正确。');
      }
      const batch = data.data.list;
      let added = 0;
      batch.forEach(item => {
        const key = itemKey(item);
        if (!key || state.seen.has(key)) return;
        state.seen.add(key);
        state.items.push(item);
        added++;
      });
      state.page++;
      state.hasMore = batch.length >= state.pageSize && added > 0;
      render();
      status('已更新 · ' + new Date().toLocaleTimeString());
      if (!state.hasMore) $('end').hidden = false;
    } catch (error) {
      status(error instanceof Error ? error.message : String(error), true);
    } finally {
      state.loading = false;
      $('loading').hidden = true;
      $('refresh').disabled = false;
    }
  }

  async function summarize() {
    if (state.summarizing || !state.items.length) return;
    state.summarizing = true;
    $('summarize').disabled = true;
    try {
      const titles = state.items.map((item, index) =>
        (index + 1) + '. ' + (item.title || '未命名新闻')
      );
      const result = await window.miniapp.llm.execute({
        prompt: '你是一名客观、审慎的财经新闻编辑。请只根据输入的新闻标题，用中文对当前新闻做一份简明但有实质内容的综合分析，全文不超过500字，通常控制在250至400字。不要为了追求短而只写几句空泛概括。先归并重复新闻，再提炼主要财经主题、重要事件及其可能反映的市场关注点；说明不同主题之间的联系，必要时指出值得继续关注的变化或风险。以清晰的小标题或3至5个要点组织内容，避免逐条复述标题。不补充标题没有的信息；无法确认的影响应明确使用审慎措辞，不作行情预测，不给投资建议。直接输出分析，不写开场白和客套结尾。',
        input: { newsTitles: titles }
      });
      const output = result && (result.text || (result.data && JSON.stringify(result.data)));
      if (!output) throw new Error('LLM 没有返回汇总内容。');
      const compact = output.trim();
      await window.miniapp.output.show({
        title: '财经快讯 AI 汇总',
        subtitle: '基于当前已加载的 ' + state.items.length + ' 条新闻标题',
        markdown: compact
      });
    } catch (error) {
      status('AI 汇总失败，请稍后重试。', true);
      await window.miniapp.output.show({ title: '财经快讯 AI 汇总', markdown: '汇总失败：' + (error instanceof Error ? error.message : String(error)) });
    } finally {
      state.summarizing = false;
      $('summarize').disabled = !state.items.length;
      $('summarize').textContent = 'AI';
    }
  }

  function onScroll() {
    if (state.loading || !state.hasMore) return;
    const scroller = document.scrollingElement || document.documentElement;
    if (scroller.scrollTop + window.innerHeight >= scroller.scrollHeight - 360) loadMore();
  }

  $('refresh').addEventListener('click', () => {
    state.page = 1;
    state.items = [];
    state.seen.clear();
    state.hasMore = true;
    $('end').hidden = true;
    render();
    loadMore();
  });
  $('summarize').addEventListener('click', summarize);
  window.addEventListener('scroll', onScroll, { passive: true });
  loadMore();
})();