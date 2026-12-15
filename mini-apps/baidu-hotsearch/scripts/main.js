(() => {
  const $ = id => document.getElementById(id);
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
  function render(words) {
    const root = $('items');
    root.replaceChildren();
    if (!words.length) {
      root.append(node('li', 'empty', '暂时没有提取到热搜词。'));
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
  }
  async function load() {
    $('refresh').disabled = true;
    status('正在获取实时榜单…');
    try {
      const response = await window.miniapp.network.fetch('https://top.baidu.com/board?tab=realtime');
      if (!response.ok) throw new Error('百度热搜请求失败：HTTP ' + response.status);
      const matches = [...response.text.matchAll(/"word"\\s*:\\s*"((?:\\\\.|[^"\\\\])*)"/g)];
      const words = [...new Set(matches.map(match => decode(match[1])).filter(word => word && word.trim()))];
      if (!words.length) throw new Error('页面结构可能已变化，未能提取热搜词。');
      render(words);
      $('updated').textContent = '更新于 ' + new Date().toLocaleTimeString();
      status('共 ' + words.length + ' 条热搜');
    } catch (error) {
      render([]);
      status(error instanceof Error ? error.message : String(error), true);
    } finally {
      $('refresh').disabled = false;
    }
  }
  $('refresh').addEventListener('click', load);
  load();
})();