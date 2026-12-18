(() => {
  'use strict';

  const $ = id => document.getElementById(id);
  const state = { profile: null, view: 'home', roomId: '', room: null, board: false, busy: false, modalSubmit: null };
  let toastTimer;

  function escapeHtml(value) {
    return String(value ?? '').replace(/[&<>"']/g, char => ({
      '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
    })[char]);
  }

  function toast(message, error = false) {
    const node = $('toast');
    node.textContent = message;
    node.classList.toggle('error', error);
    node.classList.remove('hidden');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => node.classList.add('hidden'), 2400);
  }

  function setBusy(value) {
    state.busy = value;
    $('modal-submit').disabled = value;
  }

  function showModal(title, fields, submit, submitText = '确定') {
    $('modal-title').textContent = title;
    $('modal-fields').innerHTML = fields.map(field => {
      const value = escapeHtml(field.value || '');
      if (field.type === 'textarea') {
        return '<label class="field"><span>' + escapeHtml(field.label) + '</span><textarea name="' + field.name + '" rows="3" maxlength="' + (field.maxlength || 300) + '" ' + (field.required ? 'required' : '') + ' placeholder="' + escapeHtml(field.placeholder || '') + '">' + value + '</textarea></label>';
      }
      return '<label class="field"><span>' + escapeHtml(field.label) + '</span><input name="' + field.name + '" type="' + escapeHtml(field.type || 'text') + '" value="' + value + '" maxlength="' + (field.maxlength || 100) + '" ' + (field.required ? 'required' : '') + ' placeholder="' + escapeHtml(field.placeholder || '') + '"></label>';
    }).join('');
    $('modal-error').classList.add('hidden');
    $('modal-submit').textContent = submitText;
    state.modalSubmit = submit;
    $('modal').classList.remove('hidden');
    const first = $('modal-fields').querySelector('input,textarea');
    if (first) first.focus();
  }

  function closeModal() {
    $('modal').classList.add('hidden');
    state.modalSubmit = null;
    setBusy(false);
  }

  function modalError(message) {
    $('modal-error').textContent = message;
    $('modal-error').classList.remove('hidden');
  }

  async function ensureName() {
    if (state.profile.name) return true;
    showModal('先设置你的棋友昵称', [
      { name: 'name', label: '昵称', maxlength: 20, required: true, placeholder: '例如：小明' }
    ], async values => {
      const name = values.name.trim();
      if (!name) throw new Error('请输入昵称');
      state.profile.name = name;
      await AppStore.saveProfile(state.profile);
      closeModal();
      await renderHome();
    }, '保存昵称');
    return false;
  }

  function setPage(title, subtitle, back, refresh) {
    $('page-title').textContent = title;
    $('page-subtitle').textContent = subtitle;
    $('back').classList.toggle('hidden', !back);
    $('refresh').classList.toggle('hidden', !refresh);
  }

  function groupCard(item) {
    return '<button class="group-card" data-action="open-group" data-room="' + escapeHtml(item.roomId) + '"><span class="group-symbol">棋</span><span class="group-copy"><strong>' + escapeHtml(item.name) + '</strong><small>房间号 ' + escapeHtml(item.roomId) + '</small></span><span class="arrow">›</span></button>';
  }

  function matchCard(match, roomId, mode) {
    const mine = match.creatorId === state.profile.id;
    const applied = (match.applicants || []).some(item => item.memberId === state.profile.id);
    const dateText = [match.date, match.time].filter(Boolean).join(' ');
    const status = match.status === 'matched' ? '已约到棋友' : '等待棋友';
    let action = '';
    if (mode === 'board') {
      if (mine) action = '<button class="small danger" data-action="cancel-match" data-room="' + roomId + '" data-id="' + match.id + '">撤回邀约</button>';
      else if (applied) action = '<button class="small secondary" data-action="withdraw" data-room="' + roomId + '" data-id="' + match.id + '">取消申请</button>';
      else if (match.status !== 'matched') action = '<button class="small primary" data-action="apply" data-room="' + roomId + '" data-id="' + match.id + '">我想参加</button>';
      else action = '<span class="tag">已约满</span>';
    }
    return '<article class="match-card"><div class="match-top"><span class="tag ' + (match.status === 'matched' ? 'done' : '') + '">' + status + '</span><span class="match-owner">' + (mine ? '我发起' : escapeHtml(match.creatorName)) + '</span></div><strong class="match-time">' + escapeHtml(dateText || '时间待定') + '</strong><p class="match-place">' + escapeHtml(match.venue || '地点待定') + (match.level ? ' · ' + escapeHtml(match.level) : '') + '</p>' + (match.note ? '<p class="match-note">' + escapeHtml(match.note) + '</p>' : '') + '<div class="match-bottom"><span>' + (match.applicants || []).length + ' 人申请</span>' + action + '</div></article>';
  }

  async function renderHome() {
    state.view = 'home';
    state.room = null;
    setPage('我的约棋', state.profile.name ? '你好，' + state.profile.name : '管理自己的约棋与群组', false, false);
    const groups = [];
    const personal = [];
    for (const item of state.profile.groups) {
      try {
        const room = await AppStore.readRoom(item.roomId);
        const group = room.group;
        groups.push({ roomId: item.roomId, name: group.name, ownerId: group.ownerId });
        for (const match of group.matches) {
          const applied = (match.applicants || []).some(applicant => applicant.memberId === state.profile.id);
          if (match.creatorId === state.profile.id || applied) personal.push({ match, roomId: item.roomId, groupName: group.name });
        }
      } catch (error) {
        // 已解散的群组从本机列表清理；临时网络错误则保留入口。
        if (!/约棋群不存在或已解散/.test(errorText(error))) groups.push(item);
      }
    }
    state.profile.groups = groups;
    await AppStore.saveProfile(state.profile);
    personal.sort((a, b) => String(a.match.date || '').localeCompare(String(b.match.date || '')));
    $('content').innerHTML =
      '<section class="welcome"><div><span class="eyebrow">MY GO MEETUPS</span><h2>把下一盘棋约起来</h2><p>先看自己的约棋，群内共享列表需要时再打开。</p></div><span class="welcome-icon">棋</span></section>' +
      '<div class="actions"><button class="primary" data-action="create-group">＋ 创建约棋群</button><button class="secondary" data-action="join-group">加入约棋群</button></div>' +
      '<section class="section"><div class="section-head"><h2>我的约棋群</h2><span>' + groups.length + ' 个</span></div>' +
      (groups.length ? '<div class="group-list">' + groups.map(groupCard).join('') + '</div>' : '<p class="empty">还没有约棋群，创建一个或输入房间号加入。</p>') + '</section>' +
      '<section class="section"><div class="section-head"><h2>我的约棋</h2><span>' + personal.length + ' 条</span></div>' +
      (personal.length ? personal.map(item => '<button class="personal-item" data-action="open-group" data-room="' + item.roomId + '"><span><strong>' + escapeHtml(item.match.date || '时间待定') + ' · ' + escapeHtml(item.groupName) + '</strong><small>' + (item.match.creatorId === state.profile.id ? '我发起' : '我已申请') + ' · ' + escapeHtml(item.match.venue || '地点待定') + '</small></span><span class="arrow">›</span></button>').join('') : '<p class="empty">你发起的邀约和已申请的约棋会显示在这里。</p>') + '</section>';
  }

  async function openGroup(roomId) {
    const result = await AppStore.readRoom(roomId);
    state.roomId = roomId;
    state.room = result.group;
    state.view = 'group';
    state.board = false;
    await AppStore.rememberGroup(state.profile, { ...state.room, roomId });
    renderGroup();
  }

  function personalMatches() {
    return state.room.matches.filter(match => match.creatorId === state.profile.id
      || (match.applicants || []).some(item => item.memberId === state.profile.id));
  }

  function renderGroup() {
    const group = state.room;
    const owner = group.ownerId === state.profile.id;
    setPage(group.name, '房间号 ' + state.roomId + ' · ' + group.members.length + ' 位棋友', true, true);
    const mine = personalMatches();
    $('content').innerHTML =
      '<section class="group-hero"><div><span class="eyebrow">GO MEETUP GROUP</span><h2>' + escapeHtml(group.name) + '</h2><p>群主：' + escapeHtml(group.ownerName) + ' · ' + group.members.length + ' 位成员</p></div><button class="copy-code" data-action="copy-room">复制房间号</button></section>' +
      '<div class="actions"><button class="primary" data-action="new-match">＋ 发起约棋</button><button class="secondary" data-action="open-board">查看共享约棋表</button></div>' +
      '<section class="section"><div class="section-head"><h2>我的约棋</h2><span>' + mine.length + ' 条</span></div>' +
      (mine.length ? mine.map(match => matchCard(match, state.roomId, 'personal')).join('') : '<p class="empty">你在这个群里的邀约和申请会显示在这里。</p>') +
      '</section><div class="group-footer">' +
      (owner ? '<span></span><button class="text-button danger-text" data-action="disband">解散约棋群</button>' : '<button class="text-button" data-action="leave-group">退出本群</button>') + '</div>';
  }

  function renderBoard() {
    const group = state.room;
    setPage('共享约棋表', group.name + ' · ' + group.matches.length + ' 条邀约', true, true);
    const matches = [...group.matches].sort((a, b) => (a.date + a.time).localeCompare(b.date + b.time));
    $('content').innerHTML =
      '<div class="board-intro"><p>群内所有成员都可以发起邀约或申请参加。</p><button class="primary" data-action="new-match">＋ 发起约棋</button></div>' +
      (matches.length ? matches.map(match => matchCard(match, state.roomId, 'board')).join('') : '<p class="empty">暂时没有约棋邀约，发起第一条吧。</p>');
  }

  async function refreshGroup() {
    if (!state.roomId) return;
    try {
      const result = await AppStore.readRoom(state.roomId);
      state.room = result.group;
      if (state.view === 'board') renderBoard();
      else renderGroup();
      toast('已刷新');
    } catch (error) {
      toast(errorText(error), true);
      if (/已解散|不存在/.test(errorText(error))) {
        await AppStore.forgetGroup(state.profile, state.roomId);
        await renderHome();
      }
    }
  }

  async function createGroup() {
    if (!await ensureName()) return;
    showModal('创建约棋群', [
      { name: 'name', label: '群名称', maxlength: 30, required: true, placeholder: '例如：周末棋友局' }
    ], async values => {
      const name = values.name.trim();
      if (!name) throw new Error('请输入群名称');
      setBusy(true);
      try {
        let created = false;
        for (let attempt = 0; attempt < 5; attempt += 1) {
          const roomId = AppStore.randomRoom();
          const group = {
            name, ownerId: state.profile.id, ownerName: state.profile.name,
            createdAt: new Date().toISOString(),
            members: [{ id: state.profile.id, name: state.profile.name, joinedAt: new Date().toISOString() }],
            matches: []
          };
          try {
            await window.miniapp.p2p.putRoomState(roomId, 0, { schemaVersion: 1, group });
            await AppStore.rememberGroup(state.profile, { ...group, roomId });
            closeModal();
            await openGroup(roomId);
            toast('约棋群已创建');
            created = true;
            break;
          } catch (error) {
            if (!/版本|更新/.test(errorText(error))) throw error;
          }
        }
        if (!created) throw new Error('暂时无法分配房间号，请重试');
      } finally { setBusy(false); }
    }, '创建');
  }

  async function joinGroup() {
    if (!await ensureName()) return;
    showModal('加入约棋群', [
      { name: 'roomId', label: '房间号', maxlength: 4, required: true, placeholder: '输入 4 位数字或小写字母' }
    ], async values => {
      const roomId = values.roomId.trim().toLowerCase();
      if (!AppStore.validRoom(roomId)) throw new Error('房间号必须是 4 位数字或小写英文字母');
      setBusy(true);
      try {
        const room = await AppStore.updateRoom(roomId, group => {
          if (!group.members.some(member => member.id === state.profile.id)) {
            group.members.push({ id: state.profile.id, name: state.profile.name, joinedAt: new Date().toISOString() });
          }
        });
        await AppStore.rememberGroup(state.profile, { ...room, roomId });
        closeModal();
        await openGroup(roomId);
        toast('已加入约棋群');
      } finally { setBusy(false); }
    }, '加入');
  }

  function newMatch() {
    const today = new Date();
    const date = today.getFullYear() + '-' + String(today.getMonth() + 1).padStart(2, '0') + '-' + String(today.getDate()).padStart(2, '0');
    showModal('发起约棋', [
      { name: 'date', label: '日期', type: 'date', value: date, required: true },
      { name: 'time', label: '时间', type: 'time', value: '19:00', required: true },
      { name: 'venue', label: '地点 / 平台', maxlength: 80, required: true, placeholder: '例如：线上弈城 / 市棋院' },
      { name: 'level', label: '棋力（选填）', maxlength: 40, placeholder: '例如：业余 3 段左右' },
      { name: 'note', label: '备注（选填）', type: 'textarea', maxlength: 200, placeholder: '对局规则、用时等' }
    ], async values => {
      const match = {
        id: AppStore.makeId(), creatorId: state.profile.id, creatorName: state.profile.name,
        date: values.date, time: values.time, venue: values.venue.trim(),
        level: values.level.trim(), note: values.note.trim(),
        status: 'open', applicants: [], createdAt: new Date().toISOString()
      };
      await AppStore.updateRoom(state.roomId, group => { group.matches.unshift(match); });
      closeModal();
      await refreshGroup();
      toast('约棋邀约已发布');
    }, '发布邀约');
  }

  async function applyToMatch(matchId) {
    await AppStore.updateRoom(state.roomId, group => {
      const match = group.matches.find(item => item.id === matchId);
      if (!match || match.creatorId === state.profile.id || match.status === 'matched') return false;
      if (!match.applicants.some(item => item.memberId === state.profile.id)) {
        match.applicants.push({ memberId: state.profile.id, name: state.profile.name, createdAt: new Date().toISOString() });
      }
      match.status = match.applicants.length ? 'matched' : 'open';
    });
    await refreshGroup();
    toast('已提交参加申请');
  }

  async function withdraw(matchId) {
    await AppStore.updateRoom(state.roomId, group => {
      const match = group.matches.find(item => item.id === matchId);
      if (!match) return false;
      match.applicants = match.applicants.filter(item => item.memberId !== state.profile.id);
      match.status = match.applicants.length ? 'matched' : 'open';
    });
    await refreshGroup();
    toast('已取消申请');
  }

  async function cancelMatch(matchId) {
    await AppStore.updateRoom(state.roomId, group => {
      group.matches = group.matches.filter(item => !(item.id === matchId && item.creatorId === state.profile.id));
    });
    await refreshGroup();
    toast('邀约已撤回');
  }

  async function leaveGroup() {
    await AppStore.updateRoom(state.roomId, group => {
      if (group.ownerId === state.profile.id) throw new Error('群主请先解散约棋群');
      group.members = group.members.filter(member => member.id !== state.profile.id);
      for (const match of group.matches) {
        match.applicants = match.applicants.filter(item => item.memberId !== state.profile.id);
        match.status = match.applicants.length ? 'matched' : 'open';
      }
    });
    await AppStore.forgetGroup(state.profile, state.roomId);
    state.roomId = '';
    await renderHome();
    toast('已退出约棋群');
  }

  async function disbandGroup() {
    showModal('解散约棋群', [
      { name: 'confirm', label: '确认解散？输入“解散”继续', maxlength: 4, required: true, placeholder: '解散' }
    ], async values => {
      if (values.confirm.trim() !== '解散') throw new Error('请输入“解散”确认操作');
      await performDisband();
    }, '解散群');
  }

  async function performDisband() {
    const result = await window.miniapp.p2p.getRoomState(state.roomId);
    if (result.deleted || !result.data) throw new Error('约棋群已经不存在');
    if (state.room.ownerId !== state.profile.id) throw new Error('只有群主可以解散约棋群');
    await window.miniapp.p2p.deleteRoomState(state.roomId, result.version);
    await AppStore.forgetGroup(state.profile, state.roomId);
    closeModal();
    state.roomId = '';
    await renderHome();
    toast('约棋群已解散');
  }

  async function copyRoom() {
    await window.miniapp.clipboard.writeText(state.roomId);
    toast('房间号已复制');
  }

  async function handleAction(action, button) {
    const roomId = button.dataset.room || state.roomId;
    const id = button.dataset.id;
    switch (action) {
      case 'create-group': return createGroup();
      case 'join-group': return joinGroup();
      case 'open-group':
        try { await openGroup(roomId); } catch (error) { toast(errorText(error), true); }
        return;
      case 'open-board': state.view = 'board'; return renderBoard();
      case 'new-match': return newMatch();
      case 'apply': return applyToMatch(id);
      case 'withdraw': return withdraw(id);
      case 'cancel-match': return cancelMatch(id);
      case 'leave-group': return leaveGroup();
      case 'disband': return disbandGroup();
      case 'copy-room': return copyRoom();
    }
  }

  async function submitModal() {
    if (!state.modalSubmit || state.busy) return;
    const values = {};
    $('modal-fields').querySelectorAll('[name]').forEach(field => { values[field.name] = field.value; });
    const invalid = $('modal-fields').querySelector(':invalid');
    if (invalid) {
      invalid.focus();
      modalError('请填写完整的必填信息');
      return;
    }
    setBusy(true);
    try { await state.modalSubmit(values); }
    catch (error) { modalError(errorText(error)); }
    finally { if (!$('modal').classList.contains('hidden')) setBusy(false); }
  }

  function errorText(error) { return error && error.message ? error.message : String(error); }

  function bindEvents() {
    $('content').addEventListener('click', async event => {
      const button = event.target.closest('[data-action]');
      if (!button || state.busy) return;
      try { await handleAction(button.dataset.action, button); }
      catch (error) { toast(errorText(error), true); }
    });
    $('back').addEventListener('click', async () => {
      if (state.view === 'board') { state.view = 'group'; renderGroup(); }
      else { state.roomId = ''; await renderHome(); }
    });
    $('refresh').addEventListener('click', () => { void refreshGroup(); });
    $('modal-close').addEventListener('click', closeModal);
    $('modal-cancel').addEventListener('click', closeModal);
    $('modal').addEventListener('click', event => { if (event.target === $('modal')) closeModal(); });
    $('modal-submit').addEventListener('click', () => { void submitModal(); });
    $('modal-fields').addEventListener('keydown', event => {
      if (event.key === 'Enter' && event.target.tagName !== 'TEXTAREA') {
        event.preventDefault();
        void submitModal();
      }
    });
  }

  async function init() {
    bindEvents();
    try {
      state.profile = await AppStore.loadProfile();
      await renderHome();
      if (!state.profile.name) await ensureName();
    } catch (error) {
      $('content').innerHTML = '<p class="empty error-text">' + escapeHtml(errorText(error)) + '</p>';
    }
  }

  void init();
})();
