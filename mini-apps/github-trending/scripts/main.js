(() => {
  const $ = id => document.getElementById(id);
  const state = { period: 'weekly', projects: [], loading: false };
  const labels = { daily: '今日新星', weekly: '本周新星', monthly: '本月新星' };
  const number = value => {
    const parsed = Number(String(value || '').replace(/,/g, '').trim());
    return Number.isFinite(parsed) ? parsed : null;
  };
  const text = (root, selector) => root.querySelector(selector)?.textContent?.trim() || '';
  function status(message, error = false) {
    $('status').textContent = message;
    $('status').classList.toggle('error', error);
  }
  function render() {
    const query = $('search').value.trim().toLowerCase();
    const rows = state.projects.filter(project =>
      [project.repo, project.description, project.language].join(' ').toLowerCase().includes(query)
    );
    $('list-title').textContent = labels[state.period];
    $('count').textContent = rows.length + ' 个项目';
    const root = $('items');
    root.replaceChildren();
    if (!rows.length) {
      root.append(Object.assign(document.createElement('li'), { className: 'empty', textContent: query ? '没有匹配的项目。' : '当前榜单暂无项目。' }));
      return;
    }
    rows.forEach((project, index) => {
      const item = document.createElement('li');
      item.className = 'project';
      const top = document.createElement('div');
      top.className = 'project-top';
      const rank = document.createElement('span');
      rank.className = 'rank';
      rank.textContent = String(index + 1);
      const link = document.createElement('a');
      link.className = 'repo';
      link.href = 'https://github.com/' + project.repo;
      link.target = '_blank';
      link.rel = 'noopener noreferrer';
      link.textContent = project.repo;
      top.append(rank, link);
      const description = document.createElement('p');
      description.className = 'description';
      description.textContent = project.description || '暂无项目简介';
      const meta = document.createElement('div');
      meta.className = 'meta';
      const metrics = [
        ['+' + (project.growth ?? '—'), '新增 Star'],
        [project.totalStars ?? '—', 'Star'],
        [project.forks ?? '—', 'Fork']
      ];
      metrics.forEach(([value, label]) => {
        const metric = document.createElement('span');
        metric.textContent = value + ' ' + label;
        meta.append(metric);
      });
      if (project.language) {
        const language = document.createElement('span');
        language.className = 'language';
        language.textContent = project.language;
        meta.append(language);
      }
      item.append(top, description, meta);
      root.append(item);
    });
  }
  function parseTrending(html) {
    const doc = new DOMParser().parseFromString(html, 'text/html');
    return [...doc.querySelectorAll('article')].map(article => {
      const anchor = article.querySelector('h2 a[href^="/"]');
      const repo = anchor?.getAttribute('href')?.replace(/^\//, '').replace(/\/$/, '');
      if (!repo || !repo.includes('/')) return null;
      const description = text(article, 'p');
      const language = text(article, '[itemprop="programmingLanguage"]');
      const links = [...article.querySelectorAll('a[href]')];
      const starsLink = links.find(link => /\/stargazers\/?$/.test(link.getAttribute('href') || ''));
      const forksLink = links.find(link => /\/forks\/?$/.test(link.getAttribute('href') || ''));
      const rowText = article.innerText || article.textContent || '';
      const periodMatch = rowText.match(/([\d,]+)\s+stars?\s+(today|this week|this month)/i);
      const growth = periodMatch ? number(periodMatch[1]) : null;
      return {
        repo, description, language,
        growth,
        totalStars: starsLink?.textContent?.trim() || '—',
        forks: forksLink?.textContent?.trim() || '—'
      };
    }).filter(Boolean).sort((a, b) => (b.growth ?? -1) - (a.growth ?? -1));
  }
  async function load() {
    if (state.loading) return;
    state.loading = true;
    $('refresh').disabled = true;
    document.querySelectorAll('[data-period]').forEach(button => button.disabled = true);
    status('正在获取 ' + labels[state.period] + '…');
    try {
      const url = 'https://github.com/trending?since=' + state.period;
      const response = await window.miniapp.network.fetch(url);
      if (!response.ok) throw new Error('GitHub 请求失败：HTTP ' + response.status);
      const projects = parseTrending(response.text);
      if (!projects.length) throw new Error('未能解析 Trending 榜单，可能是 GitHub 页面结构发生变化。');
      state.projects = projects;
      render();
      status('已更新 · ' + new Date().toLocaleTimeString());
    } catch (error) {
      state.projects = [];
      render();
      status(error instanceof Error ? error.message : String(error), true);
    } finally {
      state.loading = false;
      $('refresh').disabled = false;
      document.querySelectorAll('[data-period]').forEach(button => {
        button.disabled = false;
        button.classList.toggle('active', button.dataset.period === state.period);
      });
    }
  }
  document.querySelectorAll('[data-period]').forEach(button => {
    button.addEventListener('click', () => {
      if (button.dataset.period === state.period) return;
      state.period = button.dataset.period;
      load();
    });
  });
  $('refresh').addEventListener('click', load);
  $('search').addEventListener('input', render);
  load();
})();
