(() => {
  'use strict';
  const $ = id => document.getElementById(id);
  const state = { profile: null, roomId: '', room: null, tab: 'mine', busy: false, submit: null, entryTab: 'created', boardView: 'open' };
  let toastTimer;
  let refreshTimer;
  const esc = value => String(value ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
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
      const required = field.required ? ' required' : '';
      const control = field.type === 'select'
        ? '<div class="custom-select" data-custom-select><input type="hidden" name="' + field.name + '" value="' + esc(field.value || '') + '" data-required="' + Boolean(field.required) + '">'
          + '<button class="custom-select-trigger" type="button" data-select-trigger aria-haspopup="listbox" aria-expanded="false">'
          + '<span data-select-value>' + esc((field.options.find(option => option.value === field.value) || {}).label || '请选择') + '</span><span class="custom-select-arrow" aria-hidden="true">⌄</span></button>'
          + '<div class="custom-select-menu hidden" role="listbox">' + field.options.map(option => '<button class="custom-select-option' + (option.value === field.value ? ' selected' : '')
            + '" type="button" role="option" aria-selected="' + (option.value === field.value) + '" data-select-option="' + esc(option.value) + '">' + esc(option.label) + '</button>').join('') + '</div></div>'
        : '<input name="' + field.name + '" type="' + (field.type || 'text') + '" value="' + esc(field.value || '') + '" maxlength="'
          + (field.maxlength || 100) + '"' + required + ' placeholder="' + esc(field.placeholder || '') + '">';
      return '<label class="field"><span>' + esc(field.label) + '</span>' + control + '</label>';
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
    const missingCustom = [...$('modal-fields').querySelectorAll('[data-required="true"]')].find(field => !field.value);
    if (invalid || missingCustom) { (invalid || missingCustom.closest('[data-custom-select]')?.querySelector('[data-select-trigger]'))?.focus(); modalError('请填写必填信息'); return; }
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
  function groupLists() {
    const groups = state.profile.groups || [];
    const created = groups.filter(item => item.ownerId === me());
    const joined = groups.filter(item => item.ownerId !== me());
    const list = state.entryTab === 'created' ? created : joined;
    return '<nav class="entry-tabs"><button data-entry-tab="created" class="' + (state.entryTab === 'created' ? 'active' : '') + '">创建的群</button>'
      + '<button data-entry-tab="joined" class="' + (state.entryTab === 'joined' ? 'active' : '') + '">加入的群</button>'
      + '<button data-entry-tab="nickname" class="' + (state.entryTab === 'nickname' ? 'active' : '') + '">设置昵称</button></nav>'
      + (state.entryTab === 'nickname' ? nicknamePanel() : '<section class="entry-list">'
      + (list.length ? list.map(item => '<button class="personal-item" data-open-room="' + esc(item.roomId) + '"><span><strong>'
        + esc(item.name || '约棋群') + '</strong><small>群号 ' + esc(item.roomId) + '</small></span><span class="arrow">›</span></button>').join('')
        : '<p class="empty">这里还没有群。填写群号即可' + (state.entryTab === 'created' ? '创建' : '加入') + '。</p>')
      + '<button class="primary full" data-entry-action="' + state.entryTab + '">' + (state.entryTab === 'created' ? '＋ 创建群' : '＋ 加入群') + '</button></section>');
  }
  function nicknamePanel() {
    return state.profile.name
      ? '<section class="entry-list"><p class="entry-hint">当前昵称</p><div class="nickname-value">' + esc(state.profile.name)
        + '</div><p class="entry-hint">昵称保存在本地客户端，设置后通常不可修改。</p></section>'
      : '<section class="entry-list"><p class="entry-hint">先设置一个昵称，之后将保存在本地客户端。</p>'
        + '<button class="primary full" data-entry-action="nickname">设置昵称</button></section>';
  }
  function showEntry() {
    $('page-title').textContent = '约棋';
    $('page-subtitle').textContent = '选择约棋群';
    $('refresh').classList.add('hidden');
    $('back').classList.add('hidden');
    $('modal-title').textContent = '进入约棋';
    $('modal-fields').innerHTML = groupLists();
    $('modal-error').classList.add('hidden');
    $('modal-cancel').classList.add('hidden');
    $('modal-submit').classList.add('hidden');
    $('modal-close').classList.add('hidden');
    state.submit = null;
    $('modal').classList.remove('hidden');
  }
  function ensureNickname() {
    if (!state.profile.name) {
      state.entryTab = 'nickname';
      showEntry();
      throw new Error('请先设置昵称');
    }
  }
  function tabs() {
    return '<nav class="tabs" aria-label="约棋页面"><button class="' + (state.tab === 'mine' ? 'active' : '') + '" data-action="tab-mine">我的</button>'
      + '<button class="' + (state.tab === 'board' ? 'active' : '') + '" data-action="tab-board">约棋</button></nav>';
  }
  function header() {
    $('page-title').textContent = '约棋';
    $('page-subtitle').innerHTML = '群号 ' + esc(state.roomId) + ' · ' + esc(state.profile.name)
      + ' <button class="copy-room" type="button" data-action="copy-room">复制群号</button>'
      + (state.room.ownerId === me() ? ' <button class="copy-room" type="button" data-action="copy-owner-id">复制群主 ID</button>' : '');
    $('refresh').classList.remove('hidden');
    $('back').classList.add('hidden');
  }
  function matchInfo(match) {
    const date = match.date || '';
    const time = match.time || '';
    return '<strong class="match-time">' + esc(date + (time ? ' ' + time : '')) + '</strong>'
      + (match.note ? '<p class="match-note">' + esc(match.note) + '</p>' : '');
  }
  function matchCard(match, mode) {
    const mine = match.creatorId === me();
    const applicants = Array.isArray(match.applicants) ? match.applicants : [];
    const myApplication = applicants.find(item => item.memberId === me() && item.status === 'pending');
    let actions = '';
    let status = '等待棋友申请';
    if (mode === 'confirmed') {
      status = '已约对局';
      actions = '<button class="small danger" data-action="cancel-match" data-id="' + esc(match.id) + '">取消对局</button>';
    } else if (mode === 'created') {
      status = applicants.some(item => item.status === 'pending') ? '有棋手申请，等待确认' : '等待棋友申请';
      actions = applicants.filter(item => item.status === 'pending').map(item => '<div class="applicant"><span>' + esc(item.name)
        + '</span><button class="small primary" data-action="accept" data-id="' + esc(match.id) + '" data-member="' + esc(item.memberId)
        + '">确认</button><button class="small secondary" data-action="reject" data-id="' + esc(match.id) + '" data-member="' + esc(item.memberId)
        + '">拒绝</button></div>').join('');
      actions += '<button class="small danger" data-action="cancel-match" data-id="' + esc(match.id) + '">删除邀约</button>';
    } else if (mode === 'applied') {
      status = '已申请，等待对方确认';
      actions = '<button class="small secondary" data-action="withdraw" data-id="' + esc(match.id) + '">取消申请</button>';
    } else if (mode === 'board') {
      status = mine ? '我发布的邀约' : myApplication ? '已申请' : '可预约';
      if (!mine && !myApplication) actions = '<button class="small primary" data-action="apply" data-id="' + esc(match.id) + '">预约对局</button>';
    }
    return '<article class="match-card"><div class="match-top"><span class="tag">' + status + '</span><span class="match-owner">'
      + esc(match.creatorName || '棋友') + '</span></div>' + matchInfo(match) + '<div class="match-bottom">'
      + (mode === 'created' ? '<span>' + applicants.filter(item => item.status === 'pending').length + ' 人申请</span>' : '<span></span>')
      + '<div class="match-actions">' + actions + '</div></div></article>';
  }
  function renderMine() {
    const matches = state.room.matches || [];
    const confirmed = matches.filter(match => match.status === 'matched' && (match.creatorId === me() || match.acceptedMemberId === me()));
    const created = matches.filter(match => match.creatorId === me() && match.status !== 'matched');
    const applied = matches.filter(match => match.status !== 'matched' && match.creatorId !== me()
      && (match.applicants || []).some(item => item.memberId === me() && item.status === 'pending'));
    $('content').innerHTML = tabs() + '<div class="content-panel">'
      + '<div class="section"><div class="section-head"><h2>已约对局</h2><span>' + confirmed.length + ' 条</span></div>'
      + (confirmed.length ? confirmed.map(match => matchCard(match, 'confirmed')).join('') : '<p class="empty">双方确认的对局会显示在这里。</p>') + '</div>'
      + '<div class="section"><div class="section-head"><h2>预约对局</h2><span>' + (created.length + applied.length) + ' 条</span></div>'
      + '<button class="primary full" data-action="new-match">＋ 发布对局</button>'
      + created.map(match => matchCard(match, 'created')).join('') + applied.map(match => matchCard(match, 'applied')).join('')
      + (created.length + applied.length ? '' : '<p class="empty">你发布的邀约和提交的申请会显示在这里。</p>') + '</div>'
      + (state.room.ownerId === me() ? '<div class="group-footer"><button class="text-button danger-text" data-action="disband">解散约棋群</button></div>' : '') + '</div>';
  }
  function renderBoard() {
    const allMatches = state.room.matches || [];
    const matches = allMatches.filter(match => match.status === (state.boardView === 'confirmed' ? 'matched' : 'open'))
      .sort((a, b) => (String(a.date) + String(a.time)).localeCompare(String(b.date) + String(b.time)));
    const link = '<div class="board-links"><button class="text-button" data-action="view-' + (state.boardView === 'confirmed' ? 'open' : 'confirmed') + '">'
      + (state.boardView === 'confirmed' ? '返回约棋列表' : '查看已约对局') + '</button></div>';
    let list;
    if (state.boardView === 'confirmed') {
      const groups = [];
      matches.forEach(match => {
        const date = match.date || '日期未设置';
        let group = groups.find(item => item.date === date);
        if (!group) { group = { date, matches: [] }; groups.push(group); }
        group.matches.push(match);
      });
      list = groups.length ? groups.map(group => '<section class="confirmed-day"><h3>' + esc(group.date) + '</h3>'
        + group.matches.map(match => '<article class="confirmed-card"><strong class="confirmed-players">'
        + esc(match.creatorName || '棋友') + '<span>对</span>' + esc(match.acceptedName || '棋友')
        + '</strong><div class="confirmed-time">' + esc(match.time || '') + '</div>'
        + (match.note ? '<p class="confirmed-note">' + esc(match.note) + '</p>' : '') + '</article>').join('')
        + '</section>').join('') : '<p class="empty">暂时没有已约对局。</p>';
    } else {
      list = matches.length ? matches.map(match => matchCard(match, 'board')).join('')
        : '<p class="empty">暂时没有可预约的对局。</p>';
    }
    $('content').innerHTML = tabs() + '<div class="content-panel">' + link + list + '</div>';
  }
  function render() {
    if (!state.room) return showEntry();
    header();
    if (state.tab === 'board') renderBoard(); else renderMine();
  }
  async function openGroup(roomId) {
    const result = await AppStore.readRoom(roomId);
    state.roomId = roomId;
    state.room = result.group;
    state.profile.currentRoomId = roomId;
    await AppStore.rememberGroup(state.profile, { ...result.group, roomId });
    await AppStore.saveProfile(state.profile);
    state.tab = 'mine';
    closeModal();
    render();
    startAutoRefresh();
  }
  function startAutoRefresh() {
    clearInterval(refreshTimer);
    refreshTimer = setInterval(() => { if (state.roomId && !state.busy) void refresh(true).catch(() => {}); }, 30000);
  }
  async function createGroup() {
    ensureNickname();
    modal('创建群', [{ name: 'roomId', label: '群号（4 位数字或小写字母）', maxlength: 4, required: true, placeholder: '输入自定义群号' }], async values => {
      const roomId = values.roomId.trim().toLowerCase();
      if (!AppStore.validRoom(roomId)) throw new Error('群号必须是 4 位数字或小写英文字母');
      const group = { name: '约棋群', ownerId: me(), ownerName: state.profile.name, createdAt: new Date().toISOString(),
        members: [{ id: me(), name: state.profile.name, joinedAt: new Date().toISOString() }], matches: [] };
      try {
        await window.miniapp.p2p.putRoomState(roomId, 0, { schemaVersion: 1, group });
      } catch (createError) {
        // 已解散的房间会保留删除标记和版本号，必须基于墓碑版本重新创建。
        let current;
        let recreated = false;
        let retryError = createError;
        for (let attempt = 0; attempt < 4; attempt += 1) {
          try { current = await window.miniapp.p2p.getRoomState(roomId); }
          catch (_) { throw createError; }
          if (!current.deleted && current.data) break;
          try {
            await window.miniapp.p2p.putRoomState(roomId, current.version, { schemaVersion: 1, group });
            recreated = true;
            break;
          } catch (error) {
            retryError = error;
          }
        }
        if (recreated) {
          closeModal();
          await openGroup(roomId);
          toast('约棋群已重新创建，请复制并保存群主 ID');
          return;
        }
        if (!current || current.deleted || !current.data) throw retryError;

        // 群号仍被有效群占用时，允许原群主通过旧 ID 恢复本机身份。
        const existing = current.data.group;
        if (!existing || typeof existing.ownerId !== 'string') {
          throw new Error('该群号已被占用，但群数据无法识别');
        }
        if (existing.ownerId === me()) {
          closeModal();
          await openGroup(roomId);
          toast('检测到你创建的群，已重新进入');
          return;
        }
        modal('恢复群主身份', [{
          name: 'ownerId',
          label: '原群主 ID',
          maxlength: 100,
          required: true,
          placeholder: '输入创建群时保存的群主 ID'
        }], async recoveryValues => {
          const ownerId = recoveryValues.ownerId.trim();
          if (!ownerId) throw new Error('请输入原群主 ID');
          // 再次读取最新状态，避免验证期间群数据已发生变化。
          const latest = await window.miniapp.p2p.getRoomState(roomId);
          if (latest.deleted || !latest.data || latest.data.group?.ownerId !== ownerId) {
            throw new Error('群主 ID 不正确，无法恢复');
          }
          state.profile.id = ownerId;
          await AppStore.saveProfile(state.profile);
          closeModal();
          await openGroup(roomId);
          toast('群主身份已恢复');
        }, '验证并恢复');
        return;
      }
      closeModal();
      await openGroup(roomId);
      toast('约棋群已创建，请复制并保存群主 ID');
    }, '创建并进入');
    const random = document.createElement('button');
    random.type = 'button'; random.className = 'text-button random-room'; random.textContent = '随机生成群号';
    random.addEventListener('click', () => {
      const input = $('modal-fields').querySelector('[name="roomId"]');
      input.value = AppStore.randomRoom();
      input.focus();
    });
    $('modal-fields').append(random);
  }
  async function joinGroup() {
    ensureNickname();
    modal('加入群', [{ name: 'roomId', label: '群号', maxlength: 4, required: true, placeholder: '输入 4 位群号' }], async values => {
      const roomId = values.roomId.trim().toLowerCase();
      if (!AppStore.validRoom(roomId)) throw new Error('群号必须是 4 位数字或小写英文字母');
      await AppStore.updateRoom(roomId, group => {
        if (!group.members.some(member => member.id === me())) group.members.push({ id: me(), name: state.profile.name, joinedAt: new Date().toISOString() });
      });
      closeModal();
      await openGroup(roomId);
      toast('已加入约棋群');
    }, '加入并进入');
  }
  function setNickname() {
    if (state.profile.name) { toast('昵称已设置，不能修改'); return; }
    modal('设置昵称', [{ name: 'nickname', label: '昵称', maxlength: 20, required: true, placeholder: '填写昵称或使用随机昵称' }], async values => {
      const name = values.nickname.trim();
      if (!name) throw new Error('请输入昵称');
      state.profile.name = name;
      await AppStore.saveProfile(state.profile);
      closeModal();
      showEntry();
      toast('昵称已保存在本地客户端');
    }, '保存');
    const random = document.createElement('button');
    random.type = 'button'; random.className = 'text-button random-name'; random.textContent = '随机生成昵称';
    random.addEventListener('click', () => { const input = $('modal-fields').querySelector('[name="nickname"]'); input.value = AppStore.randomNickname(); });
    $('modal-fields').append(random);
  }
  function newMatch() {
    const now = new Date();
    const rounded = new Date(Math.ceil(now.getTime() / 1800000) * 1800000);
    const localDate = new Date(rounded.getTime() - rounded.getTimezoneOffset() * 60000).toISOString().slice(0, 10);
    const defaultTime = String(rounded.getHours()).padStart(2, '0') + ':' + String(rounded.getMinutes()).padStart(2, '0');
    const timeOptions = Array.from({ length: 48 }, (_, index) => {
      const hour = String(Math.floor(index / 2)).padStart(2, '0');
      return { value: hour + (index % 2 ? ':30' : ':00'), label: hour + (index % 2 ? ':30' : ':00') };
    });
    modal('发布对局', [
      { name: 'date', label: '选择日期', type: 'date', value: localDate, required: true },
      { name: 'time', label: '选择时间', type: 'select', value: defaultTime, options: timeOptions, required: true },
      { name: 'note', label: '备注（选填）', maxlength: 300, placeholder: '例如：线上/线下地点、棋力、用时、规则等' }
    ], async values => {
      const when = new Date(values.date + 'T' + values.time);
      if (!Number.isFinite(when.getTime()) || when.getTime() <= Date.now()) throw new Error('请选择未来的对局时间');
      const match = { id: AppStore.makeId(), creatorId: me(), creatorName: state.profile.name,
        date: values.date, time: values.time, note: values.note.trim(),
        status: 'open', applicants: [], createdAt: new Date().toISOString() };
      await updateRoom(group => { group.matches.unshift(match); });
      closeModal(); await refresh(); toast('对局邀约已发布');
    }, '发布');
  }
  async function updateRoom(mutate) { return AppStore.updateRoom(state.roomId, mutate); }
  async function apply(matchId) {
    await updateRoom(group => {
      const match = group.matches.find(item => item.id === matchId);
      if (!match || match.status !== 'open' || match.creatorId === me()) return false;
      match.applicants = match.applicants || [];
      if (!match.applicants.some(item => item.memberId === me() && item.status === 'pending'))
        match.applicants.push({ memberId: me(), name: state.profile.name, status: 'pending', createdAt: new Date().toISOString() });
    });
    await refresh(); toast('申请已提交，等待对方确认');
  }
  async function decide(matchId, memberId, accepted) {
    await updateRoom(group => {
      const match = group.matches.find(item => item.id === matchId);
      if (!match || match.creatorId !== me() || match.status !== 'open') throw new Error('邀约状态已变化，请刷新');
      const applicant = (match.applicants || []).find(item => item.memberId === memberId && item.status === 'pending');
      if (!applicant) throw new Error('该申请已失效');
      if (accepted) {
        match.status = 'matched'; match.acceptedMemberId = applicant.memberId; match.acceptedName = applicant.name;
        match.applicants = match.applicants.map(item => ({ ...item, status: item.memberId === memberId ? 'accepted' : 'rejected' }));
      } else applicant.status = 'rejected';
    });
    await refresh(); toast(accepted ? '已确认对局，其他申请自动失效' : '已拒绝该申请');
  }
  async function withdraw(matchId) {
    await updateRoom(group => {
      const match = group.matches.find(item => item.id === matchId);
      if (!match || match.status !== 'open') return false;
      match.applicants = (match.applicants || []).filter(item => item.memberId !== me());
    });
    await refresh(); toast('已取消申请');
  }
  async function cancelMatch(matchId) {
    await updateRoom(group => {
      const match = group.matches.find(item => item.id === matchId);
      if (!match || (match.creatorId !== me() && match.acceptedMemberId !== me())) throw new Error('只有对局双方可以取消');
      group.matches = group.matches.filter(item => item.id !== matchId);
    });
    await refresh(); toast('对局已取消并删除');
  }
  async function disband() {
    if (state.room.ownerId !== me()) throw new Error('只有群主可以解散约棋群');
    const current = await window.miniapp.p2p.getRoomState(state.roomId);
    if (current.deleted || !current.data) throw new Error('约棋群已经不存在');
    await window.miniapp.p2p.deleteRoomState(state.roomId, current.version);
    await AppStore.forgetGroup(state.profile, state.roomId);
    state.room = null;
    state.roomId = '';
    clearInterval(refreshTimer);
    state.entryTab = 'created';
    showEntry();
    toast('约棋群已解散');
  }
  async function refresh(silent = false) {
    const result = await AppStore.readRoom(state.roomId);
    state.room = result.group;
    render();
    if (!silent) toast('已刷新');
  }
  async function copyOwnerId() {
    const ownerId = state.profile.id;
    try {
      if (navigator.clipboard?.writeText) {
        try { await navigator.clipboard.writeText(ownerId); }
        catch (_) {
          const input = document.createElement('textarea');
          input.value = ownerId;
          input.setAttribute('readonly', '');
          input.style.position = 'fixed';
          input.style.opacity = '0';
          document.body.append(input);
          input.select();
          const copied = document.execCommand('copy');
          input.remove();
          if (!copied) throw new Error('当前环境不支持复制');
        }
      } else {
        const input = document.createElement('textarea');
        input.value = ownerId;
        input.setAttribute('readonly', '');
        input.style.position = 'fixed';
        input.style.opacity = '0';
        document.body.append(input);
        input.select();
        const copied = document.execCommand('copy');
        input.remove();
        if (!copied) throw new Error('当前环境不支持复制');
      }
      toast('群主 ID 已复制，请妥善保存');
    } catch (_) {
      toast('复制失败，请手动保存群主 ID：' + ownerId, true);
    }
  }
  async function copyRoomId() {
    try {
      if (navigator.clipboard?.writeText) {
        try { await navigator.clipboard.writeText(state.roomId); }
        catch (_) {
          const input = document.createElement('textarea');
          input.value = state.roomId;
          input.setAttribute('readonly', '');
          input.style.position = 'fixed';
          input.style.opacity = '0';
          document.body.append(input);
          input.select();
          const copied = document.execCommand('copy');
          input.remove();
          if (!copied) throw new Error('当前环境不支持复制');
        }
      } else {
        const input = document.createElement('textarea');
        input.value = state.roomId;
        input.setAttribute('readonly', '');
        input.style.position = 'fixed';
        input.style.opacity = '0';
        document.body.append(input);
        input.select();
        const copied = document.execCommand('copy');
        input.remove();
        if (!copied) throw new Error('当前环境不支持复制');
      }
      toast('群号已复制：' + state.roomId);
    } catch (error) { toast('复制失败，请手动复制群号：' + state.roomId, true); }
  }
  async function handle(action, button) {
    switch (action) {
      case 'tab-mine': state.tab = 'mine'; return render();
      case 'tab-board': state.tab = 'board'; state.boardView = 'open'; return render();
      case 'view-confirmed': state.boardView = 'confirmed'; return render();
      case 'view-open': state.boardView = 'open'; return render();
      case 'copy-room': return copyRoomId();
      case 'copy-owner-id': return copyOwnerId();
      case 'new-match': return newMatch();
      case 'apply': return apply(button.dataset.id);
      case 'accept': return decide(button.dataset.id, button.dataset.member, true);
      case 'reject': return decide(button.dataset.id, button.dataset.member, false);
      case 'withdraw': return withdraw(button.dataset.id);
      case 'cancel-match': return cancelMatch(button.dataset.id);
      case 'disband': return disband();
    }
  }
  function bindEvents() {
    $('content').addEventListener('click', async event => {
      const button = event.target.closest('[data-action]');
      if (!button || state.busy) return;
      try { await handle(button.dataset.action, button); } catch (error) { toast(errorText(error), true); }
    });
    // 群号复制按钮位于 header 的 page-subtitle，不属于 content 的事件委托范围。
    $('page-subtitle').addEventListener('click', async event => {
      const button = event.target.closest('[data-action="copy-room"], [data-action="copy-owner-id"]');
      if (!button || state.busy) return;
      try { await handle(button.dataset.action, button); } catch (error) { toast(errorText(error), true); }
    });
    $('refresh').addEventListener('click', () => { void refresh().catch(error => toast(errorText(error), true)); });
    $('modal-fields').addEventListener('click', event => {
      const trigger = event.target.closest('[data-select-trigger]');
      if (trigger) {
        const wrapper = trigger.closest('[data-custom-select]');
        const menu = wrapper.querySelector('.custom-select-menu');
        const opening = menu.classList.contains('hidden');
        $('modal-fields').querySelectorAll('.custom-select-menu').forEach(item => item.classList.add('hidden'));
        $('modal-fields').querySelectorAll('[data-select-trigger]').forEach(item => item.setAttribute('aria-expanded', 'false'));
        menu.classList.toggle('hidden', !opening);
        trigger.setAttribute('aria-expanded', String(opening));
        return;
      }
      const option = event.target.closest('[data-select-option]');
      if (option) {
        const wrapper = option.closest('[data-custom-select]');
        wrapper.querySelector('input[name]').value = option.dataset.selectOption;
        wrapper.querySelector('[data-select-value]').textContent = option.textContent;
        wrapper.querySelectorAll('[data-select-option]').forEach(item => {
          const selected = item === option;
          item.classList.toggle('selected', selected);
          item.setAttribute('aria-selected', String(selected));
        });
        wrapper.querySelector('.custom-select-menu').classList.add('hidden');
        wrapper.querySelector('[data-select-trigger]').setAttribute('aria-expanded', 'false');
        return;
      }
      $('modal-fields').querySelectorAll('.custom-select-menu').forEach(item => item.classList.add('hidden'));
      $('modal-fields').querySelectorAll('[data-select-trigger]').forEach(item => item.setAttribute('aria-expanded', 'false'));
      const tab = event.target.closest('[data-entry-tab]');
      if (tab) { state.entryTab = tab.dataset.entryTab; showEntry(); return; }
      const action = event.target.closest('[data-entry-action]');
      if (action) {
        if (action.dataset.entryAction === 'created') void createGroup().catch(error => toast(errorText(error), true));
        if (action.dataset.entryAction === 'joined') void joinGroup().catch(error => toast(errorText(error), true));
        if (action.dataset.entryAction === 'nickname') setNickname();
        return;
      }
      const room = event.target.closest('[data-open-room]');
      if (room) void openGroup(room.dataset.openRoom).catch(error => toast(errorText(error), true));
    });
    const cancelDialog = () => {
      if (!state.room) { state.entryTab = 'created'; showEntry(); }
      else closeModal();
    };
    $('modal-cancel').addEventListener('click', cancelDialog);
    $('modal-close').addEventListener('click', cancelDialog);
    $('modal-submit').addEventListener('click', () => { void submitModal(); });
    $('modal-fields').addEventListener('keydown', event => {
      if (event.key === 'Escape') {
        $('modal-fields').querySelectorAll('.custom-select-menu').forEach(item => item.classList.add('hidden'));
        $('modal-fields').querySelectorAll('[data-select-trigger]').forEach(item => item.setAttribute('aria-expanded', 'false'));
        return;
      }
      if (event.key === 'Enter' && !event.target.closest('[data-select-trigger], [data-select-option]')) {
        event.preventDefault();
        void submitModal();
      }
    });
    $('modal').addEventListener('click', event => { if (event.target === $('modal') && state.room) closeModal(); });
  }
  async function init() {
    bindEvents();
    try {
      state.profile = await AppStore.loadProfile();
      state.entryTab = state.profile.name ? 'created' : 'nickname';
      showEntry();
      // 启动时清理本机记住的所有群中的过期预约，避免只清理当前进入的群。
      void (async () => {
        for (const group of state.profile.groups) {
          try { await AppStore.readRoom(group.roomId); } catch (_) { /* 群已解散或暂时离线，不影响入口 */ }
        }
      })();
    } catch (error) {
      $('content').innerHTML = '<p class="empty error-text">' + esc(errorText(error)) + '</p>';
    }
  }
  void init();
})();