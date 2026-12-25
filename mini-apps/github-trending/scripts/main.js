(() => {
  const $ = id => document.getElementById(id);
  const state = { period: 'weekly', projects: [], loading: false, summarizing: false };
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
    $('list-title').textContent = labels[state.period];
    $('count').textContent = state.projects.length + ' 个项目';
    const root = $('items');
    root.replaceChildren();
    if (!state.projects.length) {
      root.append(Object.assign(document.createElement('li'), { className: 'empty', textContent: '当前榜单暂无项目。' }));
      $('summarize').disabled = true;
      return;
    }
    state.projects.forEach((project, index) => {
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
      link.textContent = project.repo;
      link.addEventListener('click', event => {
        event.preventDefault();
        window.miniapp.navigation.open({ path: link.href }).catch(error => {
          status(error instanceof Error ? error.message : String(error), true);
        });
      });
      top.append(rank, link);
      const description = document.createElement('p');
      description.className = 'description';
      description.textContent = project.description || '暂无项目简介';
      const meta = document.createElement('div');
      meta.className = 'meta';
      [
        ['+' + (project.growth ?? '—'), '新增 Star'],
        [project.totalStars ?? '—', 'Star'],
        [project.forks ?? '—', 'Fork']
      ].forEach(([value, label]) => {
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
    $('summarize').disabled = state.summarizing;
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
      return {
        repo, description, language,
        growth: periodMatch ? number(periodMatch[1]) : null,
        totalStars: starsLink?.textContent?.trim() || '—',
        forks: forksLink?.textContent?.trim() || '—'
      };
    }).filter(Boolean).sort((a, b) => (b.growth ?? -1) - (a.growth ?? -1));
  }
  async function load() {
    if (state.loading) return;
    state.loading = true;
    $('refresh').disabled = true;
    $('summarize').disabled = true;
    document.querySelectorAll('[data-period]').forEach(button => button.disabled = true);
    status('正在获取 ' + labels[state.period] + '…');
    try {
      const response = await window.miniapp.network.fetch('https://github.com/trending?since=' + state.period);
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
  async function summarize() {
    if (state.summarizing || !state.projects.length) return;
    state.summarizing = true;
    $('summarize').disabled = true;
    const period = labels[state.period];
    const projects = state.projects.slice(0, 25).map((project, index) => ({
      rank: index + 1,
      repository: project.repo,
      description: project.description,
      language: project.language,
      starsAdded: project.growth,
      totalStars: project.totalStars,
      forks: project.forks
    }));
    try {
      const result = await window.miniapp.llm.execute({
        prompt: '你是一名资深开源项目观察员。请只根据输入的 GitHub Trending 当前榜单数据，解读这些热门项目。榜单周期：' + period + '。请用中文输出，最多5个简短要点，内容清晰完整：概括热门项目主要解决什么问题、所属技术方向及用途；归纳榜单中值得关注的技术主题或项目类型；挑选少量有代表性的项目解释其简介所表达的价值；结合新增 Star 等榜单数据说明热度特点。必须只解读输入中的项目，不得搜索、补充或举出榜外项目；项目功能只能依据提供的仓库名称、简介、语言等字段，不得臆测未提供的功能、质量或实际表现；区分榜单热度与技术价值，不把 Star 增长当作质量证明。不要给投资建议，不写开场白和结尾。',
        input: { period, projects }
      });
      const output = result && (result.text || (result.data && JSON.stringify(result.data)));
      if (!output) throw new Error('LLM 没有返回解读内容。');
      await window.miniapp.output.show({
        title: '热门项目解读',
        subtitle: labels[state.period] + ' · 当前榜单 ' + state.projects.length + ' 个项目',
        markdown: output.trim(),
        chatHandoff: {
          type: 'github-trending-projects',
          title: 'GitHub 新星项目 · ' + period + '讨论',
          context: {
            period,
            capturedAt: new Date().toISOString(),
            summary: output.trim(),
            projects
          }
        }
      });
    } catch (error) {
      status('AI 解读失败，请稍后重试。', true);
      await window.miniapp.output.show({ title: '热门项目解读', markdown: '解读失败：' + (error instanceof Error ? error.message : String(error)) });
    } finally {
      state.summarizing = false;
      $('summarize').disabled = !state.projects.length;
      $('summarize').textContent = 'AI';
    }
  }
  document.querySelectorAll('[data-period]').forEach(button => {
    button.addEventListener('click', () => {
      if (button.dataset.period === state.period) return;
      state.period = button.dataset.period;
      document.querySelectorAll('[data-period]').forEach(item => {
        item.classList.toggle('active', item === button);
      });
      load();
    });
  });
  $('refresh').addEventListener('click', load);
  $('summarize').addEventListener('click', summarize);
  load();
})();
