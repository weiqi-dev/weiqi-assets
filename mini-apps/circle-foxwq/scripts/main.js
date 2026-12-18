(() => {
  const $ = id => document.getElementById(id);
  const endpoint = 'https://h5.foxwq.com/yehuDiamond/chessbook_local/YHWQFetchChessList?srcuid=0&dstuid=';
  const PAGE_COUNT = 3;
  const OPPONENT_COUNT = 8;

  async function fetchJson(url) {
    const response = await window.miniapp.network.fetch(url);
    if (!response.ok) throw new Error('接口请求失败 HTTP ' + response.status);
    try {
      return JSON.parse(response.text);
    } catch {
      throw new Error('野狐接口返回内容无法解析');
    }
  }

  async function fetchPages(uid, count, onProgress = () => {}) {
    let cursor = '0';
    const games = [];
    for (let page = 0; page < count; page++) {
      onProgress({ page: page + 1, totalPages: count, gameCount: games.length, loading: true });
      const url = endpoint + encodeURIComponent(uid)
        + '&type=1&lastcode=' + encodeURIComponent(cursor)
        + '&searchkey=&uin=' + encodeURIComponent(uid);
      const data = await fetchJson(url);
      if (Number(data.result) !== 0) throw new Error(data.msg || '棋谱列表接口返回失败');
      if (Array.isArray(data.chesslist)) games.push(...data.chesslist);
      onProgress({ page: page + 1, totalPages: count, gameCount: games.length, loading: false });
      cursor = String(data.lastcode || '');
      if (!cursor) break;
    }
    return games;
  }

  function collectFrequentOpponents(games, uid) {
    const counts = new Map();
    games.forEach(game => {
      const black = String(game.blackuid ?? '');
      const white = String(game.whiteuid ?? '');
      const opponent = black === uid ? white : white === uid ? black : '';
      if (opponent && opponent !== uid) counts.set(opponent, (counts.get(opponent) || 0) + 1);
    });
    return [...counts].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
      .slice(0, OPPONENT_COUNT);
  }

  function compactAnalysisData(result) {
    return {
      stats: result.stats,
      frequentOpponents: result.commonOpponents.slice(0, 12),
      networkNodes: result.nodes.slice(0, 16),
      relationships: result.edges.slice(0, 20),
      connectedGroups: result.components.slice(0, 8)
    };
  }

  function getAnswer(result) {
    if (typeof result?.text === 'string' && result.text.trim()) return result.text.trim();
    if (typeof result?.data === 'string' && result.data.trim()) return result.data.trim();
    if (result?.data && typeof result.data === 'object') return JSON.stringify(result.data, null, 2);
    throw new Error('模型没有返回分析内容。');
  }

  async function generateAnalysis(nickname, data, selectedOpponentCount) {
    const result = await window.miniapp.llm.execute({
      prompt: [
        '你是一名严谨的围棋棋友关系分析员。请根据输入的野狐公开棋谱统计，为用户写一份简洁、易读的中文弈友圈分析。',
        '请重点说明：',
        '1. 用户近期最常交手的棋友，以及交手频率和胜负情况（仅在数据支持时描述）。',
        '2. 不同棋友之间的共同对手，哪些账号通过对局形成了联系。',
        '3. 当前采集数据呈现出的关系网络结构，例如主要连接点、相对独立的小群体。',
        '4. 有哪些值得注意的现象，以及数据本身有哪些局限。',
        '分析规则：只能依据提供的计数和字段，不得编造棋友关系或对局；共同对手和对局联系不等于现实熟人关系；不能自行设定熟人、社群或强关系阈值；不要把样本中的胜负直接解释为棋力高低；明确说明这是近期公开棋谱的有限采样，不是完整历史。',
        '请先用一两句话概括整体情况，再分成最多4个短段落；优先讲结论，避免罗列原始字段。不要输出 JSON、开场白或泛泛建议。'
      ].join('\n'),
      input: {
        account: nickname,
        collectionScope: {
          ownGamePages: PAGE_COUNT,
          frequentOpponentsSelected: selectedOpponentCount,
          pagesPerOpponent: PAGE_COUNT,
          opponentFetchFailures: data.stats.fetchFailures
        },
        relationshipStatistics: compactAnalysisData(data)
      }
    });
    return getAnswer(result);
  }

  async function run() {
    const nickname = $('nickname').value.trim();
    if (!nickname) {
      $('status').textContent = '请先输入野狐昵称。';
      $('status').classList.add('error');
      $('nickname').focus();
      return;
    }

    $('run').disabled = true;
    $('run').textContent = '分析中…';
    $('status').classList.remove('error');

    try {
      $('status').textContent = '正在查询野狐账号…';
      const user = await fetchJson(
        'https://newframe.foxwq.com/cgi/QueryUserInfoPanel?srcuid=0&username=' + encodeURIComponent(nickname)
      );
      if (Number(user.result) !== 0 || !user.uid) {
        throw new Error('没有查到这个野狐昵称，请检查拼写。');
      }

      const uid = String(user.uid);
      const ownGames = await fetchPages(uid, PAGE_COUNT, progress => {
        const action = progress.loading ? '正在下载' : '已获取';
        $('status').textContent = '正在采集本人棋谱：' + action + '第 '
          + progress.page + '/' + progress.totalPages + ' 页，累计 ' + progress.gameCount + ' 局。';
      });
      const opponents = collectFrequentOpponents(ownGames, uid);
      const allGames = [...ownGames];
      let failures = 0;

      for (let index = 0; index < opponents.length; index++) {
        try {
          allGames.push(...await fetchPages(opponents[index][0], PAGE_COUNT, progress => {
            const action = progress.loading ? '正在下载' : '已获取';
            $('status').textContent = '正在采集对手棋谱：第 ' + (index + 1) + '/' + opponents.length
              + ' 位，第 ' + progress.page + '/' + progress.totalPages + ' 页，'
              + action + '，本位累计 ' + progress.gameCount + ' 局；总计 ' + allGames.length + ' 局。';
          }));
        } catch {
          failures++;
        }
      }

      $('status').textContent = '对局关系整理完成，正在请求 AI 分析…';
      const statistics = window.CircleGraph.normalize(allGames, uid, failures);
      const analysis = await generateAnalysis(nickname, statistics, opponents.length);
      $('status').textContent = '分析完成';
      await window.miniapp.output.show({
        title: '弈友圈关系分析',
        subtitle: '野狐账号：' + nickname + ' · 基于近期公开棋谱采样',
        markdown: analysis
      });
    } catch (error) {
      $('status').textContent = '分析未完成：' + (error instanceof Error ? error.message : String(error));
      $('status').classList.add('error');
    } finally {
      $('run').disabled = false;
      $('run').textContent = '开始分析';
    }
  }

  $('run').addEventListener('click', run);
  $('nickname').addEventListener('keydown', event => {
    if (event.key === 'Enter' && !$('run').disabled) run();
  });
})();
