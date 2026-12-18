(() => {
  const $ = id => document.getElementById(id);
  const date = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Shanghai', year: 'numeric', month: '2-digit', day: '2-digit'
  }).format(new Date());
  const CACHE_KEY = 'games-today-report-v1-' + date;
  const CACHE_TTL = 30 * 60 * 1000;
  const pages = [
    'https://foxwq.com/qipu.html',
    ...Array.from({ length: 4 }, (_, i) => 'https://foxwq.com/qipu/index/p/' + (i + 2) + '.html')
  ];

  async function fetchText(url, headers) {
    const response = await window.miniapp.network.fetch(url, headers);
    if (!response.ok) throw new Error('HTTP ' + response.status);
    return response.text;
  }

  function extractFox(html) {
    const doc = new DOMParser().parseFromString(html, 'text/html');
    const records = [];
    doc.querySelectorAll('a[href*="h5.foxwq.com"]').forEach(link => {
      let node = link;
      for (let i = 0; i < 4 && node.parentElement; i++) node = node.parentElement;
      const raw = (node.innerText || node.textContent || '').replace(/\s+/g, ' ').trim();
      if (!raw.includes(date)) return;
      const href = link.getAttribute('href') || '';
      records.push({
        source: '野狐',
        raw: raw.slice(0, 500),
        url: href.startsWith('http') ? href : 'https://foxwq.com' + href
      });
    });
    return records;
  }

  async function loadFox() {
    const records = [];
    const errors = [];
    for (const url of pages) {
      try {
        records.push(...extractFox(await fetchText(url)));
      } catch (error) {
        errors.push(error.message || String(error));
      }
    }
    const seen = new Set();
    return {
      records: records.filter(record => {
        const key = record.url + '|' + record.raw;
        if (seen.has(key)) return false;
        seen.add(key);
        return true;
      }),
      errors
    };
  }

  async function loadYike() {
    const headers = window.YikeCrypto.yikeHeaders({});
    const url = 'https://api.yikeweiqi.com/v2/golive/list?p=1&since=0&official=1&version=2&usertoken=-1';
    const data = JSON.parse(await fetchText(url, headers));
    const list = data?.Result?.list;
    if (!Array.isArray(list)) throw new Error('弈客接口数据结构异常');
    return list
      .filter(item => item && item.GameDate === date &&
        String(item.GameResult || '').trim() !== '' && Number(item.HandsCount) > 0)
      .map(item => ({
        source: '弈客',
        gameName: item.GameName || '',
        blackName: item.BlackName || '',
        whiteName: item.WhiteName || '',
        gameResult: item.GameResult,
        gameDate: item.GameDate,
        broadcastTime: item.BroadcastTime || '',
        handsCount: item.HandsCount,
        id: item.Id,
        url: 'https://home.yikeweiqi.com/mobile.html#/golive/room/' + encodeURIComponent(item.Id) + '/0/0'
      }));
  }

  function getAnswer(result) {
    if (typeof result === 'string') return result.trim();
    if (typeof result?.text === 'string' && result.text.trim()) return result.text.trim();
    if (typeof result?.data === 'string') return result.data.trim();
    if (result?.data && typeof result.data === 'object') return JSON.stringify(result.data, null, 2);
    return '';
  }

  function setStatus(message, state, coverage) {
    $('status').textContent = message;
    $('status-dot').className = 'status-dot' + (state ? ' ' + state : '');
    $('coverage').textContent = coverage || '';
  }

  async function readCache() {
    try {
      const cached = await window.miniapp.storage.get(CACHE_KEY);
      const age = cached ? Date.now() - Number(cached.generatedAt) : NaN;
      if (!cached || cached.date !== date || typeof cached.report !== 'string' ||
          !cached.report.trim() || !Number.isFinite(age) || age < 0 || age >= CACHE_TTL) {
        return null;
      }
      return cached;
    } catch {
      return null;
    }
  }

  async function writeCache(report, coverage) {
    try {
      const generatedAt = Date.now();
      await window.miniapp.storage.set(CACHE_KEY, {
        date, report, coverage, generatedAt
      });
      return generatedAt;
    } catch (error) {
      console.warn('今日弈赛缓存保存失败：', error);
      return null;
    }
  }

  function showReport(report, coverage, generatedAt, cached) {
    $('analysis').className = 'analysis';
    $('analysis').textContent = report;
    const time = generatedAt ? new Date(generatedAt).toLocaleTimeString() : '';
    setStatus(cached ? '已显示缓存战报' : generatedAt ? '今日战报已生成' : '今日战报已生成，但缓存保存失败', 'success',
      '查询日期（中国时间）：' + date + ' · ' + coverage +
      (time ? ' · ' + (cached ? '缓存于 ' : '更新于 ') + time : ''));
  }

  async function run(forceRefresh = false) {
    $('refresh').disabled = true;
    if (!forceRefresh) {
      setStatus('正在检查本地战报缓存…', 'loading', '查询日期（中国时间）：' + date);
      const cached = await readCache();
      if (cached) {
        showReport(cached.report, cached.coverage || '数据覆盖情况见战报', cached.generatedAt, true);
        $('refresh').disabled = false;
        return;
      }
    }
    setStatus('正在抓取野狐与弈客今日赛果…', 'loading', '查询日期（中国时间）：' + date);
    $('analysis').className = 'analysis muted';
    $('analysis').textContent = '正在整理赛果并生成 AI 战报…';

    try {
      const [foxResult, yikeResult] = await Promise.allSettled([loadFox(), loadYike()]);
      const fox = foxResult.status === 'fulfilled' ? foxResult.value : {
        records: [], errors: [foxResult.reason?.message || String(foxResult.reason)]
      };
      const yike = yikeResult.status === 'fulfilled' ? yikeResult.value : [];
      const yikeError = yikeResult.status === 'rejected'
        ? yikeResult.reason?.message || String(yikeResult.reason)
        : '';
      const foxOk = fox.errors.length < pages.length;
      if (!foxOk && yikeError) throw new Error('野狐与弈客数据源均获取失败：' + fox.errors.join('；') + '；' + yikeError);
      const coverage = '野狐 ' + fox.records.length + ' 条' +
        (fox.errors.length ? '（' + fox.errors.length + ' 页失败）' : '') +
        ' · 弈客 ' + yike.length + ' 条' + (yikeError ? '（数据源失败）' : '');
      setStatus('数据采集完成，正在生成今日战报…', 'loading', '查询日期（中国时间）：' + date + ' · ' + coverage);

      const input = {
        queryDate: date,
        foxwq: fox.records.slice(0, 20),
        yikeRecords: yike.slice(0, 30),
        sourceStatus: {
          foxwq: { ok: fox.errors.length < pages.length, records: fox.records.length, errors: fox.errors },
          yike: { ok: !yikeError, records: yike.length, error: yikeError }
        }
      };
      const result = await window.miniapp.llm.execute({
        prompt: [
          '你是一名围棋赛事编辑。根据输入的今日已结束对局，写一份短小、准确的赛况速览。',
          '抓重点即可：今天有哪些值得关注的赛事、关键对局结果、重要胜负或冷门。优先挑最有信息量的内容，不要逐条复述所有记录。',
          '篇幅控制在几段话内，通常 150—250 字左右；没有足够重点时可以更短。自然表达即可，不必套固定模板、章节或格式。',
          '只描述数据明确支持的赛果，不猜测棋手、赛事、轮次或胜负原因；重复记录适当合并。',
          '简要交代查询日期和数据来源覆盖情况；数据源失败或采集不完整时说明局限，不得声称覆盖全网。',
          '不要输出 JSON、冗长背景、泛泛评论或无依据的评价。'
        ].join('\n'),
        input
      });
      const answer = getAnswer(result);
      if (!answer) throw new Error('模型未返回可显示的战报内容');
      const generatedAt = await writeCache(answer, coverage);
      showReport(answer, coverage, generatedAt, false);
    } catch (error) {
      $('analysis').className = 'analysis';
      $('analysis').textContent = '今日战报生成失败：' + (error?.message || String(error));
      setStatus('处理未完成，请刷新重试', 'error', '查询日期（中国时间）：' + date);
    } finally {
      $('refresh').disabled = false;
    }
  }

  $('refresh').addEventListener('click', () => run(true));
  run(false);
})();