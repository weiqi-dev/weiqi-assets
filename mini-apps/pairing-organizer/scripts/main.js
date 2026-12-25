(() => {
  'use strict';
  const $ = id => document.getElementById(id);
  const LEGACY_KEY = 'pairing-organizer.tournament.v1';
  const LIST_KEY = 'pairing-organizer.tournaments.v1';
  const IMPORT_PROMPT = [
    '你是围棋比赛参赛名单提取器。请从用户提供的图片、PDF 或文档中提取全部参赛选手姓名。',
    '只返回 JSON：{"players":["姓名1","姓名2"]}。',
    '只提取真实参赛选手，不要把赛事名称、组别、表头、裁判、领队、页码、备注当作选手。',
    '保持原始姓名，不要擅自改名、合并相似姓名或补造缺失姓名。按材料出现顺序输出，去除重复项。',
    '如果材料无法可靠识别，返回 {"error":"无法可靠识别参赛名单","questions":["请提供更清晰的名单"]}。'
  ].join('\n');
  let tournament = null;
  let tournaments = [];
  let homeTab = 'create';
  let activeTab = 'matches';
  let modalAction = null;
  let modalCancelAction = null;

  const esc = value => String(value ?? '').replace(/[&<>"']/g, char =>
    ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[char]));
  const uid = () => crypto.randomUUID();
  const currentRound = () => tournament?.rounds?.[tournament.rounds.length - 1] || null;
  const player = id => tournament.players.find(item => item.id === id);
  const showToast = message => {
    $('toast').textContent = message;
    $('toast').classList.remove('hidden');
    clearTimeout(showToast.timer);
    showToast.timer = setTimeout(() => $('toast').classList.add('hidden'), 2400);
  };
  async function save() {
    if (!tournament) return;
    const index = tournaments.findIndex(item => item.id === tournament.id);
    if (index >= 0) tournaments[index] = tournament;
    else tournaments.push(tournament);
    await window.miniapp.storage.set(LIST_KEY, tournaments);
  }
  async function load() {
    const stored = await window.miniapp.storage.get(LIST_KEY);
    if (Array.isArray(stored)) {
      tournaments = stored.filter(item => item && item.id && Array.isArray(item.players) && Array.isArray(item.rounds));
    } else {
      const legacy = await window.miniapp.storage.get(LEGACY_KEY);
      tournaments = legacy && Array.isArray(legacy.players) && Array.isArray(legacy.rounds) ? [legacy] : [];
      if (tournaments.length) await window.miniapp.storage.set(LIST_KEY, tournaments);
    }
    tournament = null;
  }
  function parseNames(text) {
    const lines = String(text || '').replace(/^\uFEFF/, '').split(/\r?\n/);
    const names = [];
    for (const line of lines) {
      const value = line.trim();
      if (!value) continue;
      const cells = value.includes('\t') ? value.split('\t') : value.split(/,(?=(?:[^"]*"[^"]*")*[^"]*$)|[，;；]/);
      const clean = cells.map(cell => cell.trim().replace(/^"(.*)"$/, '$1')).filter(Boolean);
      if (!clean.length || clean.some(cell => /^(姓名|选手|棋手|序号|编号|参赛名单|name|player)$/i.test(cell))) continue;
      const candidate = /^\d+$/.test(clean[0]) && clean.length > 1 ? clean[1] : clean[0];
      const name = candidate.replace(/^\d+[.、)）]\s*/, '').trim();
      if (name && !/^(姓名|选手|棋手|序号|编号|参赛名单|name|player)$/i.test(name)) names.push(name);
    }
    return [...new Set(names)];
  }
  function parseJson(raw) {
    if (raw && typeof raw === 'object' && !Array.isArray(raw)) return raw;
    const value = String(raw || '').trim().replace(/^\x60{3}(?:json)?\s*/i, '').replace(/\x60{3}\s*$/, '');
    const start = value.indexOf('{'), end = value.lastIndexOf('}');
    if (start < 0 || end < start) throw new Error('名单识别结果不是有效 JSON');
    return JSON.parse(value.slice(start, end + 1));
  }
  async function extractNames(selected) {
    const text = String(selected?.text || '').trim();
    const files = Array.isArray(selected?.files) ? selected.files : [];
    if (!text && !files.length) throw new Error('没有收到名单内容或文件');
    if (!files.length) return parseNames(text);
    const result = await window.miniapp.llm.execute({
      prompt: IMPORT_PROMPT,
      input: text ? { text } : undefined,
      files,
      pdfMode: 'text',
      output: { format: 'json' }
    });
    const parsed = parseJson(result.data !== undefined ? result.data : result.text);
    if (parsed.error) throw new Error(parsed.error + (parsed.questions?.length ? '：' + parsed.questions.join('；') : ''));
    if (!Array.isArray(parsed.players)) throw new Error('识别结果缺少 players 名单');
    return [...new Set(parsed.players.map(name => String(name || '').trim()).filter(Boolean))];
  }
  function openModal(title, body, action, confirmText = '确认', cancelAction = null) {
    $('modal-title').textContent = title;
    $('modal-body').innerHTML = body;
    $('modal-error').classList.add('hidden');
    $('modal-confirm').textContent = confirmText;
    $('modal').classList.remove('hidden');
    modalAction = action;
    modalCancelAction = cancelAction;
  }
  function closeModal() {
    $('modal').classList.add('hidden');
    modalAction = null;
    modalCancelAction = null;
  }
  function newTournament(names, title) {
    if (names.length < 2) throw new Error('至少需要 2 名有效选手');
    const unique = [...new Set(names.map(name => String(name).trim()).filter(Boolean))];
    if (unique.length < 2) throw new Error('去重后不足 2 名选手');
    tournament = {
      id: uid(), title: title || '围棋比赛', createdAt: new Date().toISOString(), status: 'playing',
      players: unique.map((name, index) => ({
        id: uid(), name, seed: index + 1, status: 'active', absentRounds: [],
        points: 0, wins: 0, losses: 0, byes: 0, black: 0, white: 0, lastColor: null
      })),
      rounds: []
    };
    tournament.rounds.push(Pairing.generate(tournament.players, [], 1));
    activeTab = 'matches';
    save().then(render);
  }
  function openTournamentEditor(initialNames = [], recognized = false, initialTitle = '围棋比赛', returnIndex = -1, returnScrollTop = 0) {
    const names = [...initialNames];
    const renderEditor = () => {
      $('modal-body').innerHTML = `
        <label class="field">比赛名称<input id="event-name" value="${esc(initialTitle)}" maxlength="60"></label>
        <div class="section-head" style="margin:14px 0 8px">
          <strong style="font-size:12px">参赛选手（${names.length} 人）</strong>
          <span class="muted">${recognized ? 'AI 识别结果，请逐项核对' : '点击选手卡片可修改姓名'}</span>
        </div>
        <div class="editor-player-list">
          ${names.map((name, index) => `
            <button type="button" class="editor-player-card" data-edit-player="${index}">
              <span class="editor-player-number">${index + 1}</span>
              <strong>${esc(name)}</strong>
              <span class="editor-player-edit">编辑 ›</span>
            </button>
          `).join('')}
        </div>
        <button type="button" class="editor-add-player" data-add-player>＋ 添加选手</button>
      `;
    };
    openModal('创建比赛', '', () => {
      try {
        const finalNames = names.map(name => String(name || '').trim()).filter(Boolean);
        newTournament(finalNames, $('event-name').value.trim() || '围棋比赛');
        closeModal();
        showToast('名单已确认，第一轮已随机编排');
      } catch (error) {
        $('modal-error').textContent = error.message;
        $('modal-error').classList.remove('hidden');
      }
    }, '创建并编排');
    renderEditor();
    if (returnIndex >= 0) requestAnimationFrame(() => {
      const list = $('modal-body').querySelector('.editor-player-list');
      const card = list?.querySelector(`[data-edit-player="${returnIndex}"]`);
      if (list) list.scrollTop = returnScrollTop;
      if (list && card) {
        const listRect = list.getBoundingClientRect();
        const cardRect = card.getBoundingClientRect();
        list.scrollTop += cardRect.top - listRect.top - (list.clientHeight - card.clientHeight) / 2;
        card.classList.add('is-return-target');
      }
    });
    $('modal-body').onclick = event => {
      const card = event.target.closest('[data-edit-player]');
      if (card) {
        const index = Number(card.dataset.editPlayer);
        const title = $('event-name').value || initialTitle;
        const listScrollTop = $('modal-body').querySelector('.editor-player-list')?.scrollTop || 0;
        openModal('修改选手姓名', `
          <label class="field">选手姓名<input id="edit-player-name" maxlength="40" value="${esc(names[index])}"></label>
          <button type="button" class="text-button" data-remove-player="${index}" style="color:var(--red)">删除这名选手</button>
        `, () => {
          const value = $('edit-player-name').value.trim();
          if (!value) { $('modal-error').textContent = '选手姓名不能为空'; $('modal-error').classList.remove('hidden'); return; }
          names[index] = value;
          openTournamentEditor(names, recognized, title, index, listScrollTop);
        }, '保存修改', () => openTournamentEditor(names, recognized, title, index, listScrollTop));
        $('modal-body').querySelector('[data-remove-player]')?.addEventListener('click', () => {
          names.splice(index, 1);
          openTournamentEditor(names, recognized, title, Math.min(index, names.length - 1), listScrollTop);
        });
        return;
      }
      if (event.target.closest('[data-add-player]')) {
        const title = $('event-name').value || initialTitle;
        const listScrollTop = $('modal-body').querySelector('.editor-player-list')?.scrollTop || 0;
        openModal('添加选手', '<label class="field">选手姓名<input id="new-player-name" maxlength="40" placeholder="请输入姓名"></label>', () => {
          const value = $('new-player-name').value.trim();
          if (!value) { $('modal-error').textContent = '请输入选手姓名'; $('modal-error').classList.remove('hidden'); return; }
          names.push(value);
          openTournamentEditor(names, recognized, title, names.length - 1, listScrollTop);
        }, '添加', () => openTournamentEditor(names, recognized, title, names.length - 1, listScrollTop));
      }
    };
  }
  async function importList() {
    try {
      const selected = await window.miniapp.input.request();
      if (!selected) return;
      showToast('正在识别参赛名单…');
      const names = await extractNames(selected);
      if (names.length < 2) throw new Error('没有识别到至少 2 名选手');
      openTournamentEditor(names, true);
    } catch (error) {
      showToast(error.message || String(error));
    }
  }
  function manualCreate() {
    openTournamentEditor();
  }
  function roundComplete(round) {
    return !!round && (round.matches || []).every(match => match.result === 'B' || match.result === 'W');
  }
  async function generateNextRound() {
    const round = currentRound();
    if (tournament.status === 'finished' || !roundComplete(round)) return;
    const number = round.number + 1;
    const calculated = Pairing.recalculate(tournament.players, tournament.rounds)
      .map(item => ({ ...item, byeCount: item.byes }));
    const next = Pairing.generate(calculated, tournament.rounds, number);
    tournament.players = calculated;
    tournament.rounds.push(next);
    await save();
    render();
    showToast('第 ' + number + ' 轮编排完成');
  }
  function focusMatch(matchId, scrollTop) {
    requestAnimationFrame(() => {
      window.scrollTo({ top: scrollTop, behavior: 'instant' });
      const card = [...document.querySelectorAll('[data-match-id]')]
        .find(item => item.dataset.matchId === matchId);
      if (!card) return;
      card.scrollIntoView({ block: 'center', behavior: 'instant' });
      card.classList.add('is-return-target');
    });
  }
  function dismissModal() {
    const cancel = modalCancelAction;
    closeModal();
    if (cancel) cancel();
  }
  function recordResult(matchId) {
    if (tournament.status === 'finished') return;
    const match = currentRound().matches.find(item => item.id === matchId);
    if (!match) return;
    const black = player(match.blackId), white = player(match.whiteId);
    const scrollTop = window.scrollY;
    const returnToMatch = () => focusMatch(matchId, scrollTop);
    openModal('登记比赛结果', `
      <p class="hint">第 ${match.table} 台</p>
      <div class="result-options">
        <button class="result-choice" data-result="B">黑胜 · ${esc(black.name)}</button>
        <button class="result-choice" data-result="W">白胜 · ${esc(white.name)}</button>
      </div>
    `, async () => {
      const result = $('modal-body').querySelector('[data-selected="true"]')?.dataset.result;
      if (!result) { $('modal-error').textContent = '请选择胜负结果'; $('modal-error').classList.remove('hidden'); return; }
      match.result = result;
      await save();
      closeModal();
      render();
      focusMatch(matchId, scrollTop);
    }, '保存结果', returnToMatch);
    $('modal-body').querySelectorAll('[data-result]').forEach(button => button.addEventListener('click', () => {
      $('modal-body').querySelectorAll('[data-result]').forEach(item => item.removeAttribute('data-selected'));
      button.dataset.selected = 'true';
    }));
  }
  function managePlayer(id) {
    const item = player(id);
    const nextRound = (currentRound()?.number || 0) + 1;
    openModal('选手管理 · ' + item.name, `
      <p class="hint">设置从第几轮开始生效。缺席只影响指定轮次；退赛会从指定轮次起持续排除。</p>
      <label class="field">生效轮次<input id="effective-round" type="number" min="1" value="${nextRound}"></label>
      <div class="result-options">
        <button class="result-choice" data-status="absent">设置该轮缺席</button>
        <button class="result-choice" data-status="withdrawn">从该轮起退赛</button>
        <button class="result-choice" data-status="active">恢复正常参赛</button>
      </div>
    `, async () => {
      const action = $('modal-body').querySelector('[data-selected="true"]')?.dataset.status;
      const round = Math.max(1, Number($('effective-round').value) || nextRound);
      if (round <= (currentRound()?.number || 0)) { $('modal-error').textContent = '本轮对阵已经生成，请设置从下一轮开始生效。'; $('modal-error').classList.remove('hidden'); return; }
      if (!action) { $('modal-error').textContent = '请选择一项操作'; $('modal-error').classList.remove('hidden'); return; }
      if (action === 'absent') {
        item.absentRounds = [...new Set([...(item.absentRounds || []), round])].sort((a,b)=>a-b);
      } else if (action === 'withdrawn') {
        item.withdrawFromRound = round;
      } else {
        item.status = 'active';
        item.withdrawFromRound = null;
        item.absentRounds = (item.absentRounds || []).filter(value => value < round);
      }
      await save(); closeModal(); render();
    });
    $('modal-body').querySelectorAll('[data-status]').forEach(button => button.addEventListener('click', () => {
      $('modal-body').querySelectorAll('[data-status]').forEach(item => item.removeAttribute('data-selected'));
      button.dataset.selected = 'true';
    }));
  }
  function playerEligibleFrom(item, round) {
    return item.status !== 'withdrawn' && !(item.withdrawFromRound && item.withdrawFromRound <= round) &&
      !(item.absentRounds || []).includes(round);
  }
  function deleteTournament(id) {
    const target = tournaments.find(item => item.id === id);
    if (!target) return;
    openModal('删除比赛', '<p class="hint">确定删除「' + esc(target.title) + '」吗？该比赛的对阵、成绩和选手资料都会一并删除，且无法恢复。</p>', async () => {
      tournaments = tournaments.filter(item => item.id !== id);
      await window.miniapp.storage.set(LIST_KEY, tournaments);
      if (tournament?.id === id) tournament = null;
      closeModal();
      homeTab = 'mine';
      renderHome();
      showToast('比赛已删除');
    }, '确认删除');
  }
  function renderHome() {
    const list = [...tournaments].sort((a,b) => String(b.createdAt || '').localeCompare(String(a.createdAt || '')));
    const cards = list.map(item => {
      const round = item.rounds[item.rounds.length - 1];
      const finished = item.status === 'finished';
      const progress = round ? '第 ' + round.number + ' 轮 · ' + (round.matches || []).filter(match => match.result === 'B' || match.result === 'W').length + '/' + (round.matches || []).length + ' 台已完成' : '尚未生成对阵';
      const date = item.createdAt ? new Date(item.createdAt).toLocaleDateString() : '';
      return '<div class="tournament-card-wrap"><button class="tournament-card" data-action="open-tournament" data-id="' + esc(item.id) + '"><span class="tournament-card-main"><strong>' + esc(item.title) + '</strong><span class="badge ' + (finished ? 'done' : '') + '">' + (finished ? '已结束' : '进行中') + '</span></span><span class="tournament-card-meta">' + item.players.length + ' 名选手 · ' + esc(progress) + '</span><span class="tournament-card-date">' + esc(date) + '</span></button><div class="tournament-card-actions"><button class="tournament-icon-action export" data-action="export-tournament" data-id="' + esc(item.id) + '" aria-label="导入宿主云比赛" title="导入宿主云比赛"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 16V4m0 0L7 9m5-5 5 5M5 15v4h14v-4"/></svg></button><button class="tournament-icon-action delete" data-action="delete-tournament" data-id="' + esc(item.id) + '" aria-label="删除比赛" title="删除比赛"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 7h16M9 7V4h6v3m3 0-1 13H7L6 7m3 4v5m6-5v5"/></svg></button></div></div>';
    }).join('');
    $('content').innerHTML = `
      <nav class="home-tabs"><button data-home-tab="create" class="${homeTab === 'create' ? 'active' : ''}">创建比赛</button><button data-home-tab="mine" class="${homeTab === 'mine' ? 'active' : ''}">我的比赛 <span>${tournaments.length}</span></button></nav>
      ${homeTab === 'create' ? `
        <section class="panel"><h2>创建新比赛</h2><p class="hint">支持图片、PDF、CSV、TSV、TXT 名单，也可以直接粘贴或手动录入。</p><div class="actions" style="margin-top:14px"><button class="primary" data-action="import">导入名单</button><button class="secondary" data-action="manual">手动录入</button></div></section>
        <section class="panel"><h3>编排规则</h3><div class="rule-list"><p>首轮随机配对 · 后续瑞士积分编排</p><p>胜 2 分 · 负 0 分 · 轮空 2 分</p><p>尽量避免重复对阵 · 平衡黑白棋</p><p>本轮全部对局登记后才能生成下一轮</p></div></section>
      ` : `
        <section class="panel"><div class="section-head"><h2>我的比赛</h2><span class="muted">共 ${tournaments.length} 场</span></div>
          ${cards || '<div class="empty">还没有比赛记录。<br>点击「创建比赛」开始编排。</div>'}
        </section>
      `}
    `;
  }
  async function exportToHost(target = tournament) {
    if (!target || !Array.isArray(target.rounds) || !target.rounds.length) return;
    try {
      const playerById = new Map(target.players.map(item => [item.id, item]));
      const rounds = target.rounds.map(round => {
        const matches = (round.matches || []).map((match, index) => ({
          table: match.table || index + 1,
          p1Name: playerById.get(match.blackId)?.name || '',
          p2Name: playerById.get(match.whiteId)?.name || '',
          result: match.result === 'B' ? 'B' : match.result === 'W' ? 'W' : 'PENDING'
        }));
        if (round.byePlayerId) {
          matches.push({
            table: matches.length + 1,
            p1Name: playerById.get(round.byePlayerId)?.name || '',
            p2Name: '',
            result: 'BYE'
          });
        }
        return { round: round.number, matches };
      });
      if (rounds.some(round => round.matches.some(match => !match.p1Name ||
        (match.result !== 'BYE' && !match.p2Name)))) {
        throw new Error('比赛数据不完整，无法导入宿主');
      }
      await window.miniapp.navigation.open({
        path: '/event/index.html',
        label: '预览并导入整场比赛',
        handoff: { title: target.title, groupName: '默认组', rounds }
      });
    } catch (error) {
      showToast(error.message || String(error));
    }
  }
  function renderMatches() {
    const round = currentRound();
    const done = roundComplete(round);
    const finished = tournament.status === 'finished';
    const played = round.matches.filter(match => match.result).length;
    const bye = round.byePlayerId ? player(round.byePlayerId) : null;
    return `
      <section class="panel">
        <div class="round-head"><h2>第 ${round.number} 轮对阵表</h2><span class="badge ${finished?'done':done?'done':''}">${finished?'比赛已结束':done?'本轮已完成':'进行中'}</span></div>
        <p class="hint" style="margin:7px 0 12px">已完成 ${played}/${round.matches.length} 台 · 胜 2 分 / 负 0 分 / 轮空 2 分</p>
        <div class="match-list">${round.matches.map(match => {
          const black=player(match.blackId), white=player(match.whiteId);
          const result=match.result==='B'?'黑胜':match.result==='W'?'白胜':'待登记';
          return `<article class="match" data-match-id="${match.id}"><div class="match-top"><span>第 ${match.table} 台</span><span class="badge ${match.result?'done':''}">${result}</span></div><div class="match-players"><div class="side"><small>● 黑方</small><b>${esc(black?.name||'')}</b></div><span class="vs">VS</span><div class="side"><small>○ 白方</small><b>${esc(white?.name||'')}</b></div></div>${finished?'<div class="muted" style="margin-top:10px;text-align:center">比赛已结束</div>':'<button class="result" data-action="result" data-id="'+match.id+'">'+(match.result?'修改比赛结果':'登记胜负')+'</button>'}</article>`;
        }).join('')}</div>
        ${bye?'<div class="bye">轮空：'+esc(bye.name)+'　· 自动获得 2 分</div>':''}
        ${finished?'<p class="hint" style="margin-top:13px;text-align:center">比赛已结束，不再生成后续轮次。</p>':done?'<div class="actions" style="margin-top:13px"><button class="primary" data-action="next">生成第 '+(round.number+1)+' 轮</button><button class="danger-button" data-action="finish">结束比赛</button></div>':'<button class="primary full" disabled style="margin-top:13px">完成全部台次后可生成下一轮或结束比赛</button>'}
      </section>`;
  }
  function renderRanking() {
    const ranked = Pairing.recalculate(tournament.players, tournament.rounds)
      .sort((a,b)=>b.points-a.points || b.wins-a.wins || a.seed-b.seed);
    return `<section class="panel"><div class="section-head"><div><h2>积分排名</h2><p class="hint">按累计积分从高到低排序</p></div><span class="muted">${ranked.length} 名选手</span></div><div class="ranking-list">${ranked.map((item,index)=>`<div class="ranking-row"><strong><span class="rank-number">${index+1}</span>${esc(item.name)}</strong><b class="ranking-score">${item.points} 分</b><small>胜 ${item.wins} · 负 ${item.losses} · 轮空 ${item.byes}</small></div>`).join('')}</div></section>`;
  }
  function renderPlayers() {
    const roundNumber=(currentRound()?.number||0)+1;
    return `<section class="panel"><div class="section-head"><h2>参赛选手</h2><span>共 ${tournament.players.length} 人</span></div><p class="hint">可设置某位选手从指定轮次开始缺席或退赛；不会改动已经完成的历史成绩。</p><div class="player-list">${tournament.players.map(item=>{
      const withdrawn=item.status==='withdrawn'||(item.withdrawFromRound&&item.withdrawFromRound<=roundNumber);
      const absent=(item.absentRounds||[]).includes(roundNumber);
      const state=withdrawn?'已退赛':absent?'下一轮缺席':'正常';
      return `<div class="player-row"><strong>${esc(item.name)}</strong><small>${state}</small><button class="text-button" data-action="manage-player" data-id="${item.id}">管理</button></div>`;
    }).join('')}</div></section>`;
  }
  function finishTournament() {
    if (tournament.status === 'finished') return;
    if (!roundComplete(currentRound())) { showToast('请先完成本轮所有比赛'); return; }
    openModal('结束比赛', '<p class="hint">确定结束本场比赛吗？结束后将停止生成下一轮，并锁定比赛结果。</p>', async () => {
      tournament.status = 'finished';
      tournament.finishedAt = new Date().toISOString();
      await save(); closeModal(); render(); showToast('比赛已结束');
    }, '确认结束');
  }
  function render() {
    if (!tournament) return renderHome();
    const round=currentRound();
    const done=roundComplete(round);
    const finished=tournament.status === 'finished';
    $('content').innerHTML = `
      <section class="panel"><div class="section-head"><div><h2>${esc(tournament.title)}</h2><span class="muted">第 ${round.number} 轮 · ${tournament.players.length} 名选手 · ${finished?'比赛已结束':'比赛进行中'}</span></div><button class="text-button" data-action="home">返回</button></div>
        <div class="stats"><div class="stat"><b>${tournament.players.length}</b><span>参赛人数</span></div><div class="stat"><b>${round.number}</b><span>当前轮次</span></div><div class="stat"><b>${round.matches.length}</b><span>本轮台数</span></div></div>
      </section>
      <nav class="tabs"><button data-tab="matches" class="${activeTab==='matches'?'active':''}">对阵表</button><button data-tab="ranking" class="${activeTab==='ranking'?'active':''}">积分排名</button><button data-tab="players" class="${activeTab==='players'?'active':''}">选手管理</button></nav>
      ${activeTab==='matches'?renderMatches():activeTab==='ranking'?renderRanking():renderPlayers()}`;
  }
  $('content').addEventListener('click', async event => {
    const homeTabButton=event.target.closest('[data-home-tab]');
    if(homeTabButton){homeTab=homeTabButton.dataset.homeTab;renderHome();return;}
    const tab=event.target.closest('[data-tab]');
    if(tab){activeTab=tab.dataset.tab;render();return;}
    const button=event.target.closest('[data-action]');
    if(!button)return;
    const {action,id}=button.dataset;
    if(action==='import') await importList();
    else if(action==='manual') manualCreate();
    else if(action==='home'){tournament=null;homeTab='mine';renderHome();}
    else if(action==='open-tournament'){tournament=tournaments.find(item=>item.id===id)||null;activeTab='matches';render();}
    else if(action==='delete-tournament') deleteTournament(id);
    else if(action==='export-tournament') await exportToHost(tournaments.find(item => item.id === id));
    else if(action==='next') await generateNextRound();
    else if(action==='finish') finishTournament();
    else if(action==='export-host') await exportToHost();
    else if(action==='result') recordResult(id);
    else if(action==='manage-player') managePlayer(id);
  });
  $('modal-close').addEventListener('click',dismissModal);
  $('modal-cancel').addEventListener('click',dismissModal);
  $('modal-confirm').addEventListener('click',async()=>{if(!modalAction)return;try{await modalAction();}catch(error){$('modal-error').textContent=error.message||String(error);$('modal-error').classList.remove('hidden');}});
  window.addEventListener('weiqi-miniapp-external-file',importList);
  (async()=>{try{await load();render();}catch(error){$('content').innerHTML='<div class="empty">加载比赛失败：'+esc(error.message||error)+'</div>';}})();
})();