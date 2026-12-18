(() => {
  'use strict';

  const $ = id => document.getElementById(id);
  const state = { profile: null, roomId: '', room: null, tab: 'mine', busy: false, submit: null };
  let toastTimer;

  const esc = value => String(value ?? '').replace(/[&<>"']/g, c => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
  })[c]);
  const errorText = error => error?.message || String(error);
  const me = () => state.profile.id;

  function toast(message, error = false) {
    const node = $('toast');
    node.textContent = message;
    node.classList.toggle('error', error);
    node.classList.remove('hidden');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => node.classList.add('hidden'), 2400);
  }

  function modal(title, fields, submit, submitText = '确定') {
    $('modal-title').textContent = title;
    $('modal-cancel').classList.remove('hidden');
    $('modal-submit').classList.remove('hidden');
    $('modal-close').classList.remove('hidden');
    $('modal-fields').innerHTML = fields.map(field => {
      const value = esc(field.value || '');
      return '<label class="field"><span>' + esc(field.label) + '</span><input name="' + field.name
        + '" type="' + (field.type || 'text') + '" value="' + value + '" maxlength="' + (field.maxlength || 100)
        + '" ' + (field.required ? 'required' : '') + ' placeholder="' + esc(field.placeholder || '') + '"></label>';
    }).join('');
    $('modal-error').classList.add('hidden');
    $('modal-submit').textContent = submitText;
    state.submit = submit;
    $('modal').classList.remove('hidden');
    $('modal-fields').querySelector('input')?.focus();
  }

  function closeModal() {
    $('modal').classList.add('hidden');
    state.submit = null;
    state.busy = false;
    $('modal-submit').disabled = false;
  }

  function modalError(message) {
    $('modal-error').textContent = message;
    $('modal-error').classList.remove('hidden');
  }

  async function submitModal() {
    if (!state.submit || state.busy) return;
    const values = {};
    $('modal-fields').querySelectorAll('[name]').forEach(field => { values[field.name] = field.value; });
    const invalid = $('modal-fields').querySelector(':invalid');
    if (invalid) { invalid.focus(); modalError('请填写必填信息'); return; }
    state.busy = true;
    $('modal-submit').disabled = true;
    try { await state.submit(values); }
    catch (error) { modalError(errorText(error)); }
    finally {
      if (!$('modal').classList.contains('hidden')) {
        state.busy = false;
        $('modal-submit').disabled = false;
      }
    }
  }

  function tabs() {
    return '<nav class="tabs" aria-label="约棋页面">'
      + '<button class="' + (state.tab === 'mine' ? 'active' : '') + '" data-action="tab-mine">我的</button>'
      + '<button class="' + (state.tab === 'board' ? 'active' : '') + '" data-action="tab-board">约棋</button>'
      + '</nav>';
  }

  function header() {
    $('page-title').textContent = '约棋';
    $('page-subtitle').textContent = state.room
      ? '房间号 ' + state.roomId + ' · ' + state.profile.name
      : '创建或加入约棋群';
    $('back').classList.add('hidden');
    $('refresh').classList.toggle('hidden', !state.room);
    $('switch-group').classList.toggle('hidden', !state.room);
    $('copy-room').classList.toggle('hidden', !state.room);
  }

  function matchInfo(match) {
    return '<strong class="match-time">' + esc(match.date || '时间待定') + ' ' + esc(match.time || '') + '</strong>'
      + '<p class="match-place">' + esc(match.venue || '地点待定')
      + (match.level ? ' · ' + esc(match.level) : '') + '</p>'
      + (match.note ? '<p class="match-note">' + esc(match.note) + '</p>' : '');
  }

  function matchCard(match, mode) {
    const mine = match.creatorId === me();
    const applicants = Array.isArray(match.applicants) ? match.applicants : [];
    const myApplication = applicants.find(item => item.memberId === me() && item.status !== 'rejected');
    let actions = '';
    let status = '等待棋友申请';
    if (mode === 'confirmed') {
      status = '已约到棋友';
      actions = '<button class="small danger" data-action="cancel-match" data-id="' + esc(match.id) + '">取消对局</button>';
    } else if (mode === 'created') {
      status = applicants.some(item => item.status === 'pending') ? '有棋手申请，等待确认' : '等待棋友申请';
      actions = applicants.filter(item => item.status === 'pending').map(item =>
        '<div class="applicant"><span>' + esc(item.name) + '</span><button class="small primary" data-action="accept" data-id="' + esc(match.id)
        + '" data-member="' + esc(item.memberId) + '">确认</button><button class="small secondary" data-action="reject" data-id="'
        + esc(match.id) + '" data-member="' + esc(item.memberId) + '">拒绝</button></div>').join('');
      actions += '<button class="small danger" data-action="cancel-match" data-id="' + esc(match.id) + '">删除邀约</button>';
    } else if (mode === 'applied') {
      status = '已申请，等待对方确认';
      actions = '<button class="small secondary" data-action="withdraw" data-id="' + esc(match.id) + '">取消申请</button>';
    } else if (mode === 'board') {
      status = mine ? '我发起的邀约' : myApplication ? '已申请' : '可预约';
      if (!mine && !myApplication) actions = '<button class="small primary" data-action="apply" data-id="' + esc(match.id) + '">预约对局</button>';
    }
    return '<article class="match-card"><div class="match-top"><span class="tag">' + status + '</span><span class="match-owner">'
      + esc(match.creatorName || '棋友') + '</span></div>' + matchInfo(match)
      + '<div class="match-bottom">' + (mode === 'created' ? '<span>' + applicants.filter(item => item.status === 'pending').length + ' 人申请</span>' : '<span></span>')
      + '<div class="match-actions">' + actions + '</div></div></article>';
  }

  function renderMine() {
    const matches = state.room.matches || [];
    const confirmed = matches.filter(match => match.status === 'matched'
      && (match.creatorId === me() || match.acceptedMemberId === me()));
    const created = matches.filter(match => match.creatorId === me() && match.status !== 'matched');
    const applied = matches.filter(match => match.status !== 'matched'
      && match.creatorId !== me()
      && (match.applicants || []).some(item => item.memberId === me() && item.status === 'pending'));
    $('content').innerHTML = tabs()
      + '<div class="section"><div class="section-head"><h2>已约对局</h2><span>' + confirmed.length + ' 条</span></div>'
      + (confirmed.length ? confirmed.map(match => matchCard(match, 'confirmed')).join('') : '<p class="empty">双方确认的对局会显示在这里。</p>') + '</div>'
      + '<div class="section"><div class="section-head"><h2>预约对局</h2><span>' + (created.length + applied.length) + ' 条</span></div>'
      + '<button class="primary full" data-action="new-match">＋ 发布约棋邀约</button>'
      + (created.map(match => matchCard(match, 'created')).join('') || '')
      + (applied.map(match => matchCard(match, 'applied')).join('') || '')
      + (created.length + applied.length ? '' : '<p class="empty">你发布的邀约和提交的申请会显示在这里。</p>') + '</div>'
      + (state.room.ownerId === me() ? '<div class="group-footer"><button class="text-button danger-text" data-action="disband">解散约棋群</button></div>' : '');
  }

  function renderBoard() {
    const matches = (state.room.matches || []).filter(match => match.status !== 'matched')
      .sort((a, b) => (String(a.date) + String(a.time)).localeCompare(String(b.date) + String(b.time)));
    $('content').innerHTML = tabs()
      + '<div class="board-intro"><p>群内开放邀约。每条邀约可多人申请，由发布者确认其中一人。</p>'
      + '<button class="secondary" data-action="new-match">发布邀约</button></div>'
      + (matches.length ? matches.map(match => matchCard(match, 'board')).join('')
        : '<p class="empty">暂时没有可预约的对局。</p>');
  }

  function render() {
    if (!state.room) return chooseGroup();
    header();
    if (state.tab === 'board') renderBoard();
    else renderMine();
  }

  async function openGroup(roomId) {
    const result = await AppStore.readRoom(roomId);
    state.roomId = roomId;
    state.room = result.group;
    state.profile.currentRoomId = roomId;
    await AppStore.rememberGroup(state.profile, { ...result.group, roomId });
    await AppStore.saveProfile(state.profile);
    state.tab = 'mine';
    render();
  }

  function chooseGroup() {
    header();
    const known = state.profile.groups || [];
    $('content').innerHTML = '<section class="welcome"><div><span class="eyebrow">GO MEETUP</span><h2>把下一盘棋约起来</h2>'
      + '<p>创建约棋群，或输入群号加入已有群组。</p></div><span class="welcome-icon">棋</span></section>'
      + '<div class="actions"><button class="primary" data-action="create-group">创建约棋群</button>'
      + '<button class="secondary" data-action="join-group">加入约棋群</button></div>'
      + (known.length ? '<section class="section"><h2>最近使用</h2>' + known.map(item =>
        '<button class="personal-item" data-action="open-group" data-room="' + esc(item.roomId) + '"><span><strong>'
        + esc(item.name || '约棋群') + '</strong><small>房间号 ' + esc(item.roomId) + '</small></span><span class="arrow">›</span></button>').join('') + '</section>' : '');
    if (!known.length) showEntryModal();
  }

  function showEntryModal() {
    $('modal-title').textContent = '欢迎使用约棋';
    $('modal-fields').innerHTML = '<p class="entry-hint">先创建一个约棋群，或输入群号加入已有群组。</p>'
      + '<div class="entry-actions"><button class="primary" data-entry="create">创建约棋群</button>'
      + '<button class="secondary" data-entry="join">加入约棋群</button></div>';
    $('modal-error').classList.add('hidden');
    $('modal-cancel').classList.add('hidden');
    $('modal-submit').classList.add('hidden');
    $('modal-close').classList.add('hidden');
    state.submit = null;
    $('modal').classList.remove('hidden');
  }

  async function updateRoom(mutate) {
    return AppStore.updateRoom(state.roomId, mutate);
  }

  function createGroup() {
    modal('创建约棋群', [
      { name: 'nickname', label: '你的昵称', value: state.profile.name, maxlength: 20, required: true, placeholder: '棋友昵称' }
    ], async values => {
      const name = values.nickname.trim();
      if (!name) throw new Error('请输入昵称');
      state.profile.name = name;
      await AppStore.saveProfile(state.profile);
      let created = false;
      for (let attempt = 0; attempt < 8; attempt++) {
        const roomId = AppStore.randomRoom();
        const group = {
          name: '约棋群', ownerId: me(), ownerName: name, createdAt: new Date().toISOString(),
          members: [{ id: me(), name, joinedAt: new Date().toISOString() }], matches: []
        };
        try {
          await window.miniapp.p2p.putRoomState(roomId, 0, { schemaVersion: 1, group });
          await AppStore.rememberGroup(state.profile, { ...group, roomId });
          closeModal();
          await openGroup(roomId);
          toast('约棋群已创建，房间号：' + roomId);
          created = true;
          break;
        } catch (error) {
          if (!/版本|更新/.test(errorText(error))) throw error;
        }
      }
      if (!created) throw new Error('暂时无法分配房间号，请重试');
    }, '创建');
  }

  function joinGroup() {
    modal('加入约棋群', [
      { name: 'roomId', label: '群号', maxlength: 4, required: true, placeholder: '4 位数字或小写字母' },
      { name: 'nickname', label: '你的昵称', value: state.profile.name, maxlength: 20, required: true, placeholder: '棋友昵称' }
    ], async values => {
      const roomId = values.roomId.trim().toLowerCase();
      const nickname = values.nickname.trim();
      if (!AppStore.validRoom(roomId)) throw new Error('群号必须是 4 位数字或小写英文字母');
      if (!nickname) throw new Error('请输入昵称');
      state.profile.name = nickname;
      await AppStore.saveProfile(state.profile);
      await AppStore.updateRoom(roomId, group => {
        if (!group.members.some(member => member.id === me())) {
          group.members.push({ id: me(), name: nickname, joinedAt: new Date().toISOString() });
        }
      });
      closeModal();
      await openGroup(roomId);
      toast('已加入约棋群');
    }, '加入');
  }

  function newMatch() {
    const today = new Date();
    const date = today.getFullYear() + '-' + String(today.getMonth() + 1).padStart(2, '0') + '-' + String(today.getDate()).padStart(2, '0');
    modal('发布约棋邀约', [
      { name: 'date', label: '日期', type: 'date', value: date, required: true },
      { name: 'time', label: '时间', type: 'time', value: '19:00', required: true },
      { name: 'venue', label: '地点 / 平台', maxlength: 80, required: true, placeholder: '线上平台或线下地点' },
      { name: 'level', label: '棋力（选填）', maxlength: 40, placeholder: '例如：业余 3 段' },
      { name: 'note', label: '备注（选填）', maxlength: 200, placeholder: '用时、规则等' }
    ], async values => {
      const match = {
        id: AppStore.makeId(), creatorId: me(), creatorName: state.profile.name,
        date: values.date, time: values.time, venue: values.venue.trim(),
        level: values.level.trim(), note: values.note.trim(),
        status: 'open', applicants: [], createdAt: new Date().toISOString()
      };
      await updateRoom(group => { group.matches.unshift(match); });
      closeModal();
      await refresh();
      toast('邀约已发布');
    }, '发布');
  }

  async function apply(matchId) {
    await updateRoom(group => {
      const match = group.matches.find(item => item.id === matchId);
      if (!match || match.status !== 'open' || match.creatorId === me()) return false;
      match.applicants = match.applicants || [];
      if (!match.applicants.some(item => item.memberId === me() && item.status === 'pending')) {
        match.applicants.push({ memberId: me(), name: state.profile.name, status: 'pending', createdAt: new Date().toISOString() });
      }
    });
    await refresh();
    toast('申请已提交，等待对方确认');
  }

  async function decide(matchId, memberId, accepted) {
    await updateRoom(group => {
      const match = group.matches.find(item => item.id === matchId);
      if (!match || match.creatorId !== me() || match.status !== 'open') throw new Error('邀约状态已变化，请刷新');
      const applicant = (match.applicants || []).find(item => item.memberId === memberId && item.status === 'pending');
      if (!applicant) throw new Error('该申请已失效');
      if (accepted) {
        match.status = 'matched';
        match.acceptedMemberId = applicant.memberId;
        match.acceptedName = applicant.name;
        match.applicants = match.applicants.map(item => ({ ...item, status: item.memberId === memberId ? 'accepted' : 'rejected' }));
      } else {
        applicant.status = 'rejected';
      }
    });
    await refresh();
    toast(accepted ? '已确认对局，其他申请自动失效' : '已拒绝该申请');
  }

  async function withdraw(matchId) {
    await updateRoom(group => {
      const match = group.matches.find(item => item.id === matchId);
      if (!match || match.status !== 'open') return false;
      match.applicants = (match.applicants || []).filter(item => item.memberId !== me());
    });
    await refresh();
    toast('已取消申请');
  }

  async function cancelMatch(matchId) {
    await updateRoom(group => {
      const match = group.matches.find(item => item.id === matchId);
      if (!match || (match.creatorId !== me() && match.acceptedMemberId !== me())) {
        throw new Error('只有对局双方可以取消');
      }
      group.matches = group.matches.filter(item => item.id !== matchId);
    });
    await refresh();
    toast('对局已取消并删除');
  }

  async function refresh() {
    const result = await AppStore.readRoom(state.roomId);
    state.room = result.group;
    render();
  }

  async function disband() {
    if (state.room.ownerId !== me()) throw new Error('只有群主可以解散约棋群');
    const result = await window.miniapp.p2p.getRoomState(state.roomId);
    if (result.deleted || !result.data) throw new Error('约棋群已经不存在');
    await window.miniapp.p2p.deleteRoomState(state.roomId, result.version);
    await AppStore.forgetGroup(state.profile, state.roomId);
    state.profile.currentRoomId = '';
    await AppStore.saveProfile(state.profile);
    state.roomId = '';
    state.room = null;
    chooseGroup();
    toast('约棋群已解散');
  }

  async function handle(action, button) {
    switch (action) {
      case 'create-group': return createGroup();
      case 'join-group': return joinGroup();
      case 'open-group': return openGroup(button.dataset.room);
      case 'tab-mine': state.tab = 'mine'; return render();
      case 'tab-board': state.tab = 'board'; return render();
      case 'new-match': return newMatch();
      case 'apply': return apply(button.dataset.id);
      case 'accept': return decide(button.dataset.id, button.dataset.member, true);
      case 'reject': return decide(button.dataset.id, button.dataset.member, false);
      case 'withdraw': return withdraw(button.dataset.id);
      case 'cancel-match': return cancelMatch(button.dataset.id);
      case 'switch-group': state.room = null; return chooseGroup();
      case 'disband': return disband();
    }
  }

  function bindEvents() {
    $('content').addEventListener('click', async event => {
      const button = event.target.closest('[data-action]');
      if (!button || state.busy) return;
      try { await handle(button.dataset.action, button); }
      catch (error) { toast(errorText(error), true); }
    });
    $('refresh').addEventListener('click', () => { void refresh().catch(error => toast(errorText(error), true)); });
    $('switch-group').addEventListener('click', () => { state.room = null; chooseGroup(); });
    $('back').addEventListener('click', () => { state.room = null; chooseGroup(); });
    $('modal-close').addEventListener('click', closeModal);
    $('copy-room').addEventListener('click', async () => {
      try { await window.miniapp.clipboard.writeText(state.roomId); toast('群号已复制'); }
      catch (error) { toast(errorText(error), true); }
    });
    $('modal-fields').addEventListener('click', event => {
      const button = event.target.closest('[data-entry]');
      if (!button) return;
      closeModal();
      if (button.dataset.entry === 'create') createGroup();
      if (button.dataset.entry === 'join') joinGroup();
    });
    $('modal-cancel').addEventListener('click', closeModal);
    $('modal').addEventListener('click', event => { if (event.target === $('modal')) closeModal(); });
    $('modal-submit').addEventListener('click', () => { void submitModal(); });
    $('modal-fields').addEventListener('keydown', event => {
      if (event.key === 'Enter') { event.preventDefault(); void submitModal(); }
    });
  }

  async function init() {
    bindEvents();
    try {
      state.profile = await AppStore.loadProfile();
      if (state.profile.currentRoomId) {
        try { await openGroup(state.profile.currentRoomId); return; }
        catch { state.profile.currentRoomId = ''; await AppStore.saveProfile(state.profile); }
      }
      chooseGroup();
    } catch (error) {
      $('content').innerHTML = '<p class="empty error-text">' + esc(errorText(error)) + '</p>';
    }
  }

  void init();
})();