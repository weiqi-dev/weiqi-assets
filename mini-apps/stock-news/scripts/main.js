(() => {
  const $ = id => document.getElementById(id);
  const state = { page: 1, pageSize: 20, tag: '', items: [], loading: false };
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
  function render() {
    const root = $('news');
    root.replaceChildren();
    $('count').textContent = state.items.length ? state.items.length + ' 条' : '';
    if (!state.items.length) {
      root.append(node('p', 'empty', '当前条件下没有新闻。'));
      return;
    }
    state.items.forEach(item => {
      const card = node('article', 'news-item');
      const title = node('a', 'headline', item.title || '未命名新闻');
      const url = item.url || item.jumpUrl || item.link;
      if (typeof url === 'string' && /^https?:\/\//i.test(url)) {
        title.href = url;
        title.target = '_blank';
        title.rel = 'noopener noreferrer';
      } else {
        title.removeAttribute('href');
      }
      card.append(title);
      const meta = node('div', 'meta');
      if (item.ctime || item.time) meta.append(node('span', '', item.ctime || item.time));
      if (item.source) meta.append(node('span', '', item.source));
      if (item.tag || item.type) meta.append(node('span', 'tag', item.tag || item.type));
      card.append(meta);
      if (item.digest || item.content) card.append(node('p', 'digest', item.digest || item.content));
      root.append(card);
    });
  }
  async function load() {
    if (state.loading) return;
    state.loading = true;
    $('refresh').disabled = $('apply').disabled = $('prev').disabled = $('next').disabled = true;
    status('正在获取第 ' + state.page + ' 页…');
    try {
      const params = new URLSearchParams({
        page: String(state.page),
        tag: state.tag,
        track: 'website',
        pagesize: String(state.pageSize)
      });
      const response = await window.miniapp.network.fetch('https://news.10jqka.com.cn/tapp/news/push/stock/?' + params);
      if (!response.ok) throw new Error('新闻接口请求失败：HTTP ' + response.status);
      const data = JSON.parse(response.text);
      if (!data || !data.data || !Array.isArray(data.data.list)) throw new Error('新闻接口返回的数据格式不正确。');
      state.items = data.data.list;
      render();
      $('page').textContent = '第 ' + state.page + ' 页';
      $('prev').disabled = state.page <= 1;
      $('next').disabled = state.items.length < state.pageSize;
      status('已更新 · ' + new Date().toLocaleTimeString());
    } catch (error) {
      state.items = [];
      render();
      status(error instanceof Error ? error.message : String(error), true);
    } finally {
      state.loading = false;
      $('refresh').disabled = $('apply').disabled = false;
      if (state.page > 1) $('prev').disabled = false;
      if (state.items.length >= state.pageSize) $('next').disabled = false;
    }
  }
  $('refresh').addEventListener('click', load);
  $('apply').addEventListener('click', () => { state.tag = $('tag').value; state.page = 1; load(); });
  $('prev').addEventListener('click', () => { if (state.page > 1) { state.page--; load(); } });
  $('next').addEventListener('click', () => { if (state.items.length >= state.pageSize) { state.page++; load(); } });
  load();
})();