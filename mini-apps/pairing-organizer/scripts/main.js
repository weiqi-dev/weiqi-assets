(() => {
  'use strict';
  const $ = id => document.getElementById(id);
  const KEY = 'pairing-organizer.tournament.v1';
  const IMPORT_PROMPT = [
    '你是围棋比赛参赛名单提取器。请从用户提供的图片、PDF 或文档中提取全部参赛选手姓名。',
    '只返回 JSON：{"players":["姓名1","姓名2"]}。',
    '只提取真实参赛选手，不要把赛事名称、组别、表头、裁判、领队、页码、备注当作选手。',
    '保持原始姓名，不要擅自改名、合并相似姓名或补造缺失姓名。按材料出现顺序输出，去除重复项。',
    '如果材料无法可靠识别，返回 {"error":"无法可靠识别参赛名单","questions":["请提供更清晰的名单"]}。'
  ].join('\n');
  let tournament = null;
  let suspendedTournament = null;
  let activeTab = 'matches';
  let modalAction = null;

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
    await window.miniapp.storage.set(KEY, tournament);
  }
  async function load() {
    tournament = await window.miniapp.storage.get(KEY);
    if (tournament && (!Array.isArray(tournament.players) || !Array.isArray(tournament.rounds))) tournament = null;
  }
  function parseNames(text) {
    const lines = String(text || '').replace(/^\\uFEFF/, '').split(/\\r?\\n/);
    const names = [];
    for (const line of lines) {
      const value = line.trim();
      if (!value) continue;
      const cells = value.includes('\\t') ? value.split('\\t') : value.split(/,(?=(?:[^"]*"[^"]*")*[^"]*$)|[，;；]/);
      const clean = cells.map(cell => cell.trim().replace(/^"(.*)"$/, '$1')).filter(Boolean);
      if (!clean.length || clean.some(cell => /^(姓名|选手|棋手|序号|编号|参赛名单|name|player)$/i.test(cell))) continue;
      const candidate = /^\\d+$/.test(clean[0]) && clean.length > 1 ? clean[1] : clean[0];
      const name = candidate.replace(/^\\d+[.、)）]\\s*/, '').trim();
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
  function openModal(title, body, action, confirmText = '确认') {
    $('modal-title').textContent = title;
    $('modal-body').innerHTML = body;
    $('modal-error').classList.add('hidden');
    $('modal-confirm').textContent = confirmText;
    $('modal').classList.remove('hidden');
    modalAction = action;
  }
  function closeModal() {
    $('modal').classList.add('hidden');
    modalAction = null;
  }
  function newTournament(names, title) {
    suspendedTournament = null;
    if (names.length < 2) throw new Error('至少需要 2 名有效选手');
    const unique = [...new Set(names.map(name => String(name).trim()).filter(Boolean))];
    if (unique.length < 2) throw new Error('去重后不足 2 名选手');
    tournament = {
      id: uid(), title: title || '围棋比赛', createdAt: new Date().toISOString(),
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
  async function importList() {
    try {
      const selected = await window.miniapp.input.request();
      if (!selected) return;
      showToast('正在识别参赛名单…');
      const names = await extractNames(selected);
      if (names.length < 2) throw new Error('没有识别到至少 2 名选手');
      openModal('确认参赛名单', `
        <label class="field">比赛名称<input id="event-name" value="围棋比赛" maxlength="60"></label>
        <p class="hint">识别到 ${names.length} 名选手，请核对名单。可在比赛创建后继续编辑。</p>
        <textarea id="names-preview" class="field" rows="10">${esc(names.join('\n'))}</textarea>
      `, async () => {
        const finalNames = parseNames($('names-preview').value);
        newTournament(finalNames, $('event-name').value.trim() || '围棋比赛');
        closeModal();
        showToast('名单已确认，第一轮已随机编排');
      }, '创建比赛');
    } catch (error) {
      showToast(error.message || String(error));
    }
  }
  function manualCreate() {
    openModal('新建比赛', `
      <label class="field">比赛名称<input id="event-name" value="围棋比赛" maxlength="60"></label>
      <label class="field">参赛名单（每行一名选手）<textarea id="names-preview" rows="9" placeholder="张三\n李四\n王五"></textarea></label>
    `, () => {
      try {
        newTournament(parseNames($('names-preview').value), $('event-name').value.trim() || '围棋比赛');
        closeModal();
      } catch (error) { $('modal-error').textContent = error.message; $('modal-error').classList.remove('hidden'); }
    }, '创建并编排');
  }
  function roundComplete(round) {
    return !!round && (round.matches || []).every(match => match.result === 'B' || match.result === 'W');
  }
  async function generateNextRound() {
    const round = currentRound();
    if (!roundComplete(round)) return;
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
  function recordResult(matchId) {
    const match = currentRound().matches.find(item => item.id === matchId);
    if (!match) return;
    const black = player(match.blackId), white = player(match.whiteId);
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
      await save(); closeModal(); render();
    }, '保存结果');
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
  function renderHome() {
    $('content').innerHTML = `
      <section class="hero"><span class="eyebrow">GO TOURNAMENT · PAIRING</span><h2>让每一轮对阵清晰有序</h2><p>导入参赛名单，自动积分编排，逐台登记胜负并平衡黑白棋。</p></section>
      ${suspendedTournament?'<section class="panel"><h2>继续上次比赛</h2><p class="hint">'+esc(suspendedTournament.title)+' · 第 '+suspendedTournament.rounds[suspendedTournament.rounds.length-1].number+' 轮</p><button class="primary full" data-action="resume" style="margin-top:12px">继续比赛</button></section>':''}
      <section class="panel"><h2>创建比赛</h2><p class="hint">支持图片、PDF、CSV、TSV、TXT 名单，也可以直接粘贴或手动录入。</p><div class="actions" style="margin-top:14px"><button class="primary" data-action="import">导入名单</button><button class="secondary" data-action="manual">手动录入</button></div></section>
      <section class="panel"><h3>编排规则</h3><div class="rule-list"><p>首轮随机配对 · 后续瑞士积分编排</p><p>胜 2 分 · 负 0 分 · 轮空 2 分</p><p>尽量避免重复对阵 · 平衡黑白棋</p><p>本轮全部对局登记后才能生成下一轮</p></div></section>
      <p class="muted">比赛数据保存在本设备，可随时导出备份。</p>`;
  }
  function renderMatches() {
    const round = currentRound();
    const done = roundComplete(round);
    const played = round.matches.filter(match => match.result).length;
    const bye = round.byePlayerId ? player(round.byePlayerId) : null;
    return `
      <section class="panel">
        <div class="round-head"><h2>第 ${round.number} 轮对阵表</h2><span class="badge ${done?'done':''}">${done?'本轮已完成':'进行中'}</span></div>
        <p class="hint" style="margin:7px 0 12px">已完成 ${played}/${round.matches.length} 台 · 胜 2 分 / 负 0 分 / 轮空 2 分</p>
        <div class="match-list">${round.matches.map(match => {
          const black=player(match.blackId), white=player(match.whiteId);
          const result=match.result==='B'?'黑胜':match.result==='W'?'白胜':'待登记';
          return `<article class="match"><div class="match-top"><span>第 ${match.table} 台</span><span class="badge ${match.result?'done':''}">${result}</span></div><div class="match-players"><div class="side"><small>● 黑方</small><b>${esc(black?.name||'')}</b></div><span class="vs">VS</span><div class="side"><small>○ 白方</small><b>${esc(white?.name||'')}</b></div></div><button class="result" data-action="result" data-id="${match.id}">${match.result?'修改比赛结果':'登记胜负'}</button></article>`;
        }).join('')}</div>
        ${bye?'<div class="bye">轮空：'+esc(bye.name)+'　· 自动获得 2 分</div>':''}
        <button class="primary full" data-action="next" ${done?'':'disabled'} style="margin-top:13px">${done?'生成第 '+(round.number+1)+' 轮':'完成全部台次后生成下一轮'}</button>
      </section>`;
  }
  function renderRanking() {
    const ranked = Pairing.recalculate(tournament.players, tournament.rounds)
      .sort((a,b)=>b.points-a.points || b.wins-a.wins || a.seed-b.seed);
    return `<section class="panel"><div class="section-head"><h2>积分排名</h2><span>${ranked.length} 名选手</span></div><div class="ranking-list">${ranked.map((item,index)=>`<div class="ranking-row"><strong>${index+1}. ${esc(item.name)}</strong><small>${item.points} 分</small><small>胜 ${item.wins} · 负 ${item.losses} · 轮空 ${item.byes}</small></div>`).join('')}</div></section>`;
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
  function render() {
    if (!tournament) return renderHome();
    const round=currentRound();
    const done=roundComplete(round);
    $('content').innerHTML = `
      <section class="panel"><div class="section-head"><div><h2>${esc(tournament.title)}</h2><span class="muted">第 ${round.number} 轮 · ${tournament.players.length} 名选手</span></div><button class="text-button" data-action="home">返回</button></div>
        <div class="stats"><div class="stat"><b>${tournament.players.length}</b><span>参赛人数</span></div><div class="stat"><b>${round.number}</b><span>当前轮次</span></div><div class="stat"><b>${round.matches.length}</b><span>本轮台数</span></div></div>
      </section>
      <nav class="tabs"><button data-tab="matches" class="${activeTab==='matches'?'active':''}">对阵表</button><button data-tab="ranking" class="${activeTab==='ranking'?'active':''}">积分排名</button><button data-tab="players" class="${activeTab==='players'?'active':''}">选手管理</button></nav>
      ${activeTab==='matches'?renderMatches():activeTab==='ranking'?renderRanking():renderPlayers()}`;
  }
  async function backup() {
    if (!tournament) { showToast('请先创建比赛'); return; }
    const blob=new Blob([JSON.stringify(tournament,null,2)],{type:'application/json'});
    const url=URL.createObjectURL(blob), anchor=document.createElement('a');
    anchor.href=url; anchor.download='对阵编排-'+tournament.title+'.json'; anchor.click();
    URL.revokeObjectURL(url);
    showToast('比赛备份已导出');
  }
  $('content').addEventListener('click', async event => {
    const tab=event.target.closest('[data-tab]');
    if(tab){activeTab=tab.dataset.tab;render();return;}
    const button=event.target.closest('[data-action]');
    if(!button)return;
    const {action,id}=button.dataset;
    if(action==='import') await importList();
    else if(action==='manual') manualCreate();
    else if(action==='home'){suspendedTournament=tournament;tournament=null;render();}
    else if(action==='resume'){tournament=suspendedTournament;suspendedTournament=null;activeTab='matches';render();}
    else if(action==='next') await generateNextRound();
    else if(action==='result') recordResult(id);
    else if(action==='manage-player') managePlayer(id);
  });
  $('modal-close').addEventListener('click',closeModal);
  $('modal-cancel').addEventListener('click',closeModal);
  $('modal-confirm').addEventListener('click',async()=>{if(!modalAction)return;try{await modalAction();}catch(error){$('modal-error').textContent=error.message||String(error);$('modal-error').classList.remove('hidden');}});
  $('backup').addEventListener('click',backup);
  $('restore').addEventListener('click',()=>{
    const input=document.createElement('input');
    input.type='file'; input.accept='.json,application/json';
    input.addEventListener('change',async()=>{
      const file=input.files?.[0]; if(!file)return;
      try{
        const data=JSON.parse(await file.text());
        if(!data||!Array.isArray(data.players)||data.players.length<2||!Array.isArray(data.rounds)||!data.rounds.length) throw new Error('备份文件格式不正确');
        if(!data.players.every(item=>item.id&&item.name)||!data.rounds.every(round=>Array.isArray(round.matches))) throw new Error('备份内容不完整');
        tournament=data; await save(); activeTab='matches'; render(); showToast('比赛备份已恢复');
      }catch(error){showToast(error.message||String(error));}
    });
    input.click();
  });
  window.addEventListener('weiqi-miniapp-external-file',importList);
  (async()=>{try{await load();render();}catch(error){$('content').innerHTML='<div class="empty">加载比赛失败：'+esc(error.message||error)+'</div>';}})();
})();