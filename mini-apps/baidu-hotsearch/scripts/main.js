(() => {
  const $ = id => document.getElementById(id);
  const state = { words: [], summarizing: false };

  function node(tag, cls, value) {
    const el = document.createElement(tag);
    if (cls) el.className = cls;
    if (value !== undefined) el.textContent = value;
    return el;
  }
  function decode(value) {
    try { return JSON.parse('"' + value + '"'); }
    catch { return value.replace(/\\u([0-9a-f]{4})/gi, (_, code) => String.fromCharCode(parseInt(code, 16))); }
  }
  function status(message, error = false) {
    $('status').textContent = message;
    $('status').classList.toggle('error', error);
  }
  function showSummary() { $('summary-modal').hidden = false; }
  function hideSummary() { $('summary-modal').hidden = true; }

  function render(words) {
    const root = $('items');
    root.replaceChildren();
    if (!words.length) {
      root.append(node('li', 'empty', '暂时没有提取到热搜词。'));
      $('summarize').disabled = true;
      return;
    }
    words.forEach((word, index) => {
      const item = node('li', 'item');
      const rank = node('span', 'rank', String(index + 1));
      const link = node('a', 'word', word);
      link.href = 'https://www.baidu.com/s?wd=' + encodeURIComponent(word);
      link.addEventListener('click', event => {
        event.preventDefault();
        window.miniapp.navigation.open({ path: link.href }).catch(error => {
          status(error instanceof Error ? error.message : String(error), true);
        });
      });
      item.append(rank, link, node('span', 'arrow', '›'));
      root.append(item);
    });
    $('summarize').disabled = state.summarizing;
  }

  function extractWords(html) {
    const matches = html.matchAll(/"word"\\s*:\\s*"((?:\\\\.|[^"\\\\])*)"/g);
    return [...new Set([...matches].map(match => decode(match[1])).filter(word => word && word.trim()))];
  }

  async function load() {
    $('refresh').disabled = true;
    $('summarize').disabled = true;
    status('正在获取实时榜单…');
    try {
      const response = await window.miniapp.network.fetch('https://top.baidu.com/board?tab=realtime');
      if (!response.ok) throw new Error('百度热搜请求失败：HTTP ' + response.status);
      const words = extractWords(response.text);
      if (!words.length) throw new Error('百度页面未返回可识别的热搜数据，请稍后重试。');
      state.words = words;
      render(words);
      $('updated').textContent = '更新于 ' + new Date().toLocaleTimeString();
      status('共 ' + words.length + ' 条热搜');
    } catch (error) {
      state.words = [];
      render([]);
      status(error instanceof Error ? error.message : String(error), true);
    } finally {
      $('refresh').disabled = false;
    }
  }

  async function summarize() {
    if (state.summarizing || !state.words.length) return;
    state.summarizing = true;
    $('summarize').disabled = true;
    $('summarize').textContent = '分析中…';
    $('summary-content').textContent = '正在分析当前热门关键词…';
    showSummary();
    try {
      const keywords = state.words.slice(0, 30).map((word, index) => (index + 1) + '. ' + word);
      const result = await window.miniapp.llm.execute({
        prompt: '你是一名客观的热点观察编辑。请根据输入的百度实时热搜关键词，分析当前公众关注的主要主题和话题聚类，指出值得关注的现象及可能的关联。请用中文输出：最多4个简短要点，总字数不超过220字。必须区分“榜单显示的热度”与“你对主题的归纳”，不能仅凭关键词推断事件细节、原因或真实性；不确定处明确说明。不要预测走势，不作投资建议，不逐条复述关键词。直接输出分析，不写开场白和结尾。',
        input: { trendingKeywords: keywords }
      });
      const output = result && (result.text || (result.data && JSON.stringify(result.data)));
      if (!output) throw new Error('LLM 没有返回分析内容。');
      const compact = output.trim();
      $('summary-content').textContent = compact.length > 260
        ? compact.slice(0, 260).trimEnd() + '…'
        : compact;
    } catch (error) {
      $('summary-content').textContent = error instanceof Error ? error.message : String(error);
      status('AI 分析失败，请稍后重试。', true);
    } finally {
      state.summarizing = false;
      $('summarize').disabled = !state.words.length;
      $('summarize').textContent = 'AI 分析';
    }
  }

  $('refresh').addEventListener('click', load);
  $('summarize').addEventListener('click', summarize);
  $('close-summary').addEventListener('click', hideSummary);
  $('summary-modal').addEventListener('click', event => {
    if (event.target && event.target.dataset.close === 'true') hideSummary();
  });
  document.addEventListener('keydown', event => {
    if (event.key === 'Escape' && !$('summary-modal').hidden) hideSummary();
  });
  load();
})();