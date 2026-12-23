(() => {
  const CACHE_KEY = 'stock-guba-analysis-cache-v5';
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

    function showDialog({ title, subtitle, content, refreshable = false, onRefresh, chatContext }) {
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
      if (chatContext && Array.isArray(chatContext.posts) && chatContext.posts.length) {
        const chat = el('button', 'guba-dialog-chat');
        chat.type = 'button';
        chat.setAttribute('aria-label', '在 Chat 中继续追问');
        chat.title = '在 Chat 中继续追问';
        const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
        svg.setAttribute('viewBox', '0 0 24 24');
        svg.setAttribute('width', '19');
        svg.setAttribute('height', '19');
        svg.setAttribute('fill', 'none');
        svg.setAttribute('stroke', 'currentColor');
        svg.setAttribute('stroke-width', '1.8');
        svg.setAttribute('stroke-linecap', 'round');
        svg.setAttribute('stroke-linejoin', 'round');
        const path = document.createElementNS('http://www.w3.org/2000/svg', 'path');
        path.setAttribute('d', 'M21 11.5a8.4 8.4 0 0 1-.9 3.8 8.5 8.5 0 0 1-7.6 4.7 8.4 8.4 0 0 1-3.8-.9L3 21l1.9-5.7a8.4 8.4 0 0 1-.9-3.8 8.5 8.5 0 0 1 4.7-7.6 8.4 8.4 0 0 1 3.8-.9h.5a8.5 8.5 0 0 1 8 8z');
        svg.append(path);
        chat.append(svg);
        chat.addEventListener('click', async () => {
          chat.disabled = true;
          try {
            await window.miniapp.navigation.open({
              path: '/assistant/chat.html',
              label: '继续分析股吧言论',
              handoff: {
                type: 'stock-guba-analysis',
                title: chatContext.stockName + ' · 股吧深度分析',
                context: {
                  stock: { name: chatContext.stockName, code: chatContext.code },
                  source: '东方财富股吧',
                  analyzedAt: new Date(chatContext.updatedAt).toISOString(),
                  analysis: chatContext.content,
                  posts: chatContext.posts
                }
              }
            });
          } catch (error) {
            chat.disabled = false;
            chat.title = '打开 Chat 失败：' + (error instanceof Error ? error.message : String(error));
          }
        });
        actions.append(chat);
      }
      if (refreshable) {
        const refresh = el('button', 'guba-dialog-refresh');
        refresh.type = 'button';
        refresh.setAttribute('aria-label', '刷新分析');
        refresh.title = '刷新分析';
        const refreshSvg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
        refreshSvg.setAttribute('viewBox', '0 0 24 24');
        refreshSvg.setAttribute('width', '18');
        refreshSvg.setAttribute('height', '18');
        refreshSvg.setAttribute('fill', 'none');
        refreshSvg.setAttribute('stroke', 'currentColor');
        refreshSvg.setAttribute('stroke-width', '1.8');
        refreshSvg.setAttribute('stroke-linecap', 'round');
        refreshSvg.setAttribute('stroke-linejoin', 'round');
        const refreshPath = document.createElementNS('http://www.w3.org/2000/svg', 'path');
        refreshPath.setAttribute('d', 'M20 7v5h-5 M4 17v-5h5 M5.6 9a7 7 0 0 1 11.6-2L20 12 M4 12l2.8 5a7 7 0 0 0 11.6-2');
        refreshSvg.append(refreshPath);
        refresh.append(refreshSvg);
        refresh.addEventListener('click', () => {
          closeDialog();
          if (typeof onRefresh === 'function') onRefresh();
        });
        actions.append(refresh);
      }
      const close = el('button', 'guba-dialog-close');
      close.type = 'button';
      close.setAttribute('aria-label', '关闭弹层');
      close.title = '关闭';
      const closeSvg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
      closeSvg.setAttribute('viewBox', '0 0 24 24');
      closeSvg.setAttribute('width', '18');
      closeSvg.setAttribute('height', '18');
      closeSvg.setAttribute('fill', 'none');
      closeSvg.setAttribute('stroke', 'currentColor');
      closeSvg.setAttribute('stroke-width', '1.8');
      closeSvg.setAttribute('stroke-linecap', 'round');
      closeSvg.setAttribute('stroke-linejoin', 'round');
      const closePath = document.createElementNS('http://www.w3.org/2000/svg', 'path');
      closePath.setAttribute('d', 'M18 6 6 18 M6 6l12 12');
      closeSvg.append(closePath);
      close.append(closeSvg);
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
            chatContext: { stockName, code, content: cached.content, posts: cached.posts, updatedAt: cached.updatedAt },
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
            '你是一个懂股票、但说话像普通投资者朋友一样自然的人。请把股吧帖子整理成一段容易看懂的聊天式观察，不要写成券商研报、会议纪要或机器生成的分析报告。',
            '只能根据 input.posts 中提供的东方财富股吧帖子分析，不得访问网页或引用其他来源。目标证券：' + stockName + '（' + code.toUpperCase() + '），股吧代码：' + forumCode + '。',
            '本批共有 ' + posts.length + ' 条去重帖子。' + timeScope + '。接口每次最多取最近30条，不代表全部帖子或完整的最近24小时舆情。',
            '说人话，少用“情绪面、基本面预期差、博弈、催化、风险偏好”等行话；确实需要用专业词时，顺手用大白话解释。不要套固定模板，不要每段都加生硬的小标题，也不要为了显得专业而堆砌术语。',
            '像朋友聊行情一样，先讲大家最近主要在聊什么、整体偏乐观还是偏担心；再说看多和看空的人各自在担心或期待什么；最后点出哪些说法值得留意、哪些只是猜测。语气自然、平实，有分寸，不煽动情绪，也不要故意唱反调。',
            '帖子正文缺失时只能根据标题和互动数据谨慎归纳，不得补写帖子内容。区分事实、个人观点和未经证实的传闻；不能把少数发言说成大家都这么想，也不能编造数量、时间、情绪比例或因果关系。阅读数和评论数不等于看多或看空。',
            '样本不足就直接说样本有限、暂时看不出明确倾向。不要根据股吧发言预测股价，也不要给买卖建议。',
            '中文输出，建议200至400字，最多500字。用两三段自然的口语化文字即可；不要 Markdown、表格、编号、项目符号或固定格式标题。结尾自然提醒：股吧讨论只是市场声音，不代表事实。'
          ].join('\\n'),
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
        const updatedAt = Date.now();
        cache[code] = { content, posts, stockName, code, updatedAt, expiresAt: updatedAt + CACHE_TTL };
        await writeCache(cache);
        showDialog({
          title: stockName + ' · 股吧看点',
          subtitle: code.toUpperCase() + (forceRefresh ? ' · 已重新分析' : ' · 东方财富股吧 · ' + posts.length + '条帖子'),
          content,
          chatContext: { stockName, code, content, posts, updatedAt },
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