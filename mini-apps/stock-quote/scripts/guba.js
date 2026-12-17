(() => {
  const CACHE_KEY = 'stock-guba-analysis-cache-v3';
  const CACHE_TTL = 30 * 60 * 1000;

  function el(tag, className, text) {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined) node.textContent = text;
    return node;
  }

  function gubaApiUrl(forumCode) {
    const params = new URLSearchParams({
      code: forumCode,
      type: '0',
      index: '1',
      pageSize: '30',
      deviceid: '100',
      version: '200',
      product: 'Guba',
      plat: 'Web'
    });
    return 'https://gbapi.eastmoney.com/webarticlelist/api/Article/Articlelist?' + params.toString();
  }

  function parseGubaPosts(raw, expectedCode) {
    const source = String(raw || '').trim();
    if (!source || /^</.test(source) || /身份核实|访问验证|验证码|安全验证|访问过于频繁/i.test(source)) {
      throw new Error('东方财富股吧接口返回了验证页或非 JSON 内容，暂时无法获取帖子。');
    }

    let payload;
    try {
      payload = JSON.parse(source);
    } catch {
      throw new Error('东方财富股吧接口返回格式异常，不是有效 JSON。');
    }
    const posts = payload && Array.isArray(payload.re) ? payload.re
      : payload && payload.data && Array.isArray(payload.data.re) ? payload.data.re
      : null;
    if (!posts) {
      const message = payload && (payload.message || payload.msg || payload.ErrorMessage);
      throw new Error('东方财富股吧接口未返回帖子列表' + (message ? '：' + message : '。'));
    }
    if (!posts.length) {
      throw new Error('东方财富股吧接口当前没有返回帖子，不能据此判断市场情绪。');
    }

    const unique = new Map();
    for (const item of posts) {
      if (!item || typeof item !== 'object') continue;
      const itemCode = String(
        item.stock_code || item.stockCode || item.guba_code || item.gubaCode || item.code || ''
      ).replace(/^(sh|sz)/i, '');
      if (itemCode && itemCode !== expectedCode) {
        throw new Error('接口返回了其他股票的帖子，已停止分析以避免串股。');
      }
      const title = String(item.post_title || item.title || '').trim();
      if (!title) continue;
      const id = String(item.post_id || item.postId || item.article_id || item.articleId || '');
      const publishedAt = String(item.post_publish_time || item.publish_time || item.time || '').trim();
      const body = String(item.post_content || item.post_content_text || item.content || '').trim();
      const key = id || (title + '|' + publishedAt);
      if (unique.has(key)) continue;
      unique.set(key, {
        title: title.slice(0, 240),
        content: body.slice(0, 1600),
        publishedAt,
        author: String(item.user_nickname || item.userName || item.nickname || '').slice(0, 80),
        views: Number(item.post_click_count || item.click_count || 0) || 0,
        comments: Number(item.post_comment_count || item.comment_count || 0) || 0,
        url: String(item.post_url || item.url || '').slice(0, 500)
      });
    }
    const result = [...unique.values()];
    if (!result.length) {
      throw new Error('接口虽返回数据，但没有可用的帖子标题，不能形成舆情结论。');
    }
    return result.slice(0, 30);
  }

  async function fetchGubaPosts(forumCode) {
    const response = await window.miniapp.network.fetch(gubaApiUrl(forumCode));
    if (!response || !response.ok) {
      throw new Error('东方财富股吧接口请求失败' + (response && response.status ? '：HTTP ' + response.status : '。'));
    }
    return parseGubaPosts(response.text, forumCode);
  }

  function create({ getQuote, onLoadingChange }) {
    const loading = new Set();

    function closeDialog() {
      const dialog = document.getElementById('guba-dialog');
      if (dialog) dialog.remove();
    }

    function showDialog({ title, subtitle, content, refreshable = false, onRefresh }) {
      closeDialog();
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
          closeDialog();
          if (typeof onRefresh === 'function') onRefresh();
        });
        actions.append(refresh);
      }
      const close = el('button', 'guba-dialog-close', '关闭');
      close.type = 'button';
      close.setAttribute('aria-label', '关闭股吧分析');
      close.addEventListener('click', closeDialog);
      actions.append(close);
      header.append(heading, actions);

      const body = el('div', 'guba-dialog-content');
      body.textContent = content;
      dialog.append(header, body);
      overlay.append(dialog);
      overlay.addEventListener('click', event => {
        if (event.target === overlay) closeDialog();
      });
      document.body.append(overlay);
      close.focus();
    }

    async function readCache() {
      try {
        const value = await window.miniapp.storage.get(CACHE_KEY);
        return value && typeof value === 'object' ? value : {};
      } catch {
        return {};
      }
    }

    async function writeCache(cache) {
      try { await window.miniapp.storage.set(CACHE_KEY, cache); }
      catch { /* 缓存失败不影响本次展示。 */ }
    }

    async function analyze(code, options = {}) {
      if (loading.has(code)) return;
      const quote = getQuote(code);
      const stockName = quote ? quote.name : code.toUpperCase();
      const forumCode = /^(sh|sz)\d{6}$/.test(code) ? code.slice(2)
        : /^hk\d{5}$/.test(code) ? code.slice(2) : '';
      if (!forumCode) {
        showDialog({
          title: stockName + ' · 股吧看点',
          subtitle: code.toUpperCase() + ' · 东方财富股吧',
          content: '暂不支持该证券：未找到可确认的东方财富个股股吧代码。'
        });
        return;
      }

      loading.add(code);
      onLoadingChange();
      const forceRefresh = options.forceRefresh === true;
      try {
        const cache = await readCache();
        const cached = cache[code];
        if (!forceRefresh && cached && cached.expiresAt > Date.now() && cached.content) {
          showDialog({
            title: stockName + ' · 股吧看点',
            subtitle: code.toUpperCase() + ' · 缓存结果 · ' + new Date(cached.updatedAt).toLocaleString(),
            content: cached.content,
            refreshable: true,
            onRefresh: () => analyze(code, { forceRefresh: true })
          });
          return;
        }

        const posts = await fetchGubaPosts(forumCode);
        const timeValues = posts.map(post => post.publishedAt).filter(Boolean).sort();
        const timeScope = timeValues.length
          ? '帖子发布时间范围：' + timeValues[0] + ' 至 ' + timeValues[timeValues.length - 1]
          : '接口未提供可识别的帖子发布时间';
        const result = await window.miniapp.llm.execute({
          prompt: [
            '你是一名客观、审慎的证券舆情研究员。你只能分析 input.posts 中提供的东方财富股吧真实帖子，不得访问网页或引用其他来源。',
            '目标证券：' + stockName + '（' + code.toUpperCase() + '），东方财富股吧代码：' + forumCode + '。',
            '本批数据共 ' + posts.length + ' 条去重帖子。' + timeScope + '。接口每次最多取最近30条，不能将这批样本夸大为全部帖子或完整的最近24小时舆情。',
            '帖子字段包括标题、可能存在的正文、发布时间、作者、阅读数和评论数。正文缺失时只能依据标题与互动数据谨慎归纳，不得自行补写帖子内容。',
            '区分事实、用户观点和未经证实的传闻；过滤重复、刷屏和极端情绪表达。不得把少数言论说成整体共识，不得编造帖子数量、时间、情绪比例或因果关系。',
            '如果样本有限，明确说明样本限制；不能把阅读数或评论数直接等同于看多/看空。',
            '输出中文，控制在800字以内，建议300-500字。只输出普通文本，不得使用任何 Markdown 格式，不要表格、井号标题、星号加粗、项目符号、编号列表、引用符号或代码块。',
            '按四个自然段组织，每段开头使用普通文字标签：整体情绪：说明样本量、时间范围和总体倾向。多空分歧：概括各自核心理由。关键关注：指出值得留意的催化、争议或风险。简要结论：一句话概括舆情及局限。股吧言论不代表事实，也不构成投资建议。'
          ].join('\n'),
          input: {
            stock: { name: stockName, code: code.toUpperCase() },
            sampleCount: posts.length,
            posts
          }
        });
        const output = result && (result.text || (result.data && (
          typeof result.data === 'string' ? result.data : JSON.stringify(result.data)
        )));
        if (!output || !String(output).trim()) throw new Error('LLM 没有返回股吧分析内容。');
        const characters = Array.from(String(output).trim());
        const content = characters.length > 800
          ? characters.slice(0, 780).join('').replace(/\s+$/, '') + '\n\n（内容已按800字上限截断）'
          : characters.join('');
        cache[code] = { content, updatedAt: Date.now(), expiresAt: Date.now() + CACHE_TTL };
        await writeCache(cache);
        showDialog({
          title: stockName + ' · 股吧看点',
          subtitle: code.toUpperCase() + (forceRefresh ? ' · 已重新分析' : ' · 东方财富股吧 · ' + posts.length + '条帖子'),
          content,
          refreshable: true,
          onRefresh: () => analyze(code, { forceRefresh: true })
        });
      } catch (error) {
        showDialog({
          title: stockName + ' · 股吧看点',
          subtitle: code.toUpperCase() + ' · 东方财富股吧',
          content: '分析失败：' + (error instanceof Error ? error.message : String(error)),
          refreshable: true,
          onRefresh: () => analyze(code, { forceRefresh: true })
        });
      } finally {
        loading.delete(code);
        onLoadingChange();
      }
    }

    return { isLoading: code => loading.has(code), analyze };
  }

  window.StockQuoteGuba = { create };
})();