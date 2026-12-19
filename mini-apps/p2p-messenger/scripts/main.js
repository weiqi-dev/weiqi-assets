(() => {
  'use strict';

  const $ = id => document.getElementById(id);
  const STORAGE_KEY = 'p2p-messenger.last-room';
  const LAST_JOINED_ROOM_KEY = 'p2p-messenger.last-joined-room';
  const ROOM_HISTORY_KEY_PREFIX = 'p2p-messenger.history.';
  const MAX_CACHED_MESSAGES = 500;
  const ROOM_PATTERN = /^[a-z0-9]{4}$/;
  const state = {
    sessionId: '', roomId: '', connected: false, busy: false,
    selectedFile: null, unsubscribe: null, messages: new Map(), roomReady: false,
    historyRoom: '', historyRecords: [], historyWrite: Promise.resolve(),
    busyOperation: 0, transferHideTimer: null, activeTransfer: null, terminalTransferIds: new Set(), pendingFile: null, lastSystemNotice: '', lastSystemNoticeAt: 0
  };

  function setStatus(message, error = false) {
    $('status').textContent = message;
    $('status').classList.toggle('error', error);
  }

  function clearTransferProgress() {
    if (state.transferHideTimer) window.clearTimeout(state.transferHideTimer);
    state.transferHideTimer = null;
    state.activeTransfer = null;
    state.pendingFile = null;
    $('transfer').classList.add('hidden');
    $('transfer').replaceChildren();
  }

  function renderTransfer() {
    const transfer = state.activeTransfer;
    if (!transfer) { $('transfer').classList.add('hidden'); $('transfer').replaceChildren(); return; }
    $('transfer').classList.remove('hidden');
    $('transfer').replaceChildren();
    const label = document.createElement('span');
    const percent = transfer.total ? Math.floor(transfer.transferred / transfer.total * 100) : 0;
    const stateLabel = transfer.status === 'paused' ? '已暂停' : transfer.status === 'preparing' ? '准备中' : transfer.status === 'completed' ? '已完成' : transfer.status === 'failed' ? '失败' : transfer.status === 'cancelled' ? '已取消' : '传输中';
    label.className = 'transfer-label';
    label.textContent = (transfer.direction === 'send' ? '发送' : '接收') + '文件 ' + percent + '% · ' + stateLabel;
    const progress = document.createElement('progress');
    progress.max = transfer.total || 1;
    progress.value = transfer.transferred || 0;
    $('transfer').append(label, progress);
    if (transfer.direction === 'send' && !['completed', 'failed', 'cancelled'].includes(transfer.status)) {
      const actions = document.createElement('div');
      actions.className = 'transfer-actions';
      if (transfer.status !== 'preparing') {
        const pause = document.createElement('button');
        pause.type = 'button';
        pause.className = 'transfer-action';
        const paused = transfer.status === 'paused';
        pause.title = paused ? '继续发送' : '暂停发送';
        pause.setAttribute('aria-label', pause.title);
        pause.innerHTML = paused
          ? '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="m8 5 11 7-11 7z"/></svg>'
          : '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M8 5h3v14H8zM15 5h3v14h-3z"/></svg>';
        pause.addEventListener('click', async () => {
          try {
            if (paused) await window.miniapp.p2p.resumeFile(state.sessionId, transfer.id);
            else await window.miniapp.p2p.pauseFile(state.sessionId, transfer.id);
          } catch (error) { showToast(errorText(error), true); }
        });
        actions.append(pause);
      }
      const cancel = document.createElement('button');
      cancel.type = 'button';
      cancel.className = 'transfer-action cancel-transfer';
      cancel.title = '取消发送';
      cancel.setAttribute('aria-label', '取消发送');
      cancel.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6 6 18"/></svg>';
      cancel.addEventListener('click', async () => {
        cancel.disabled = true;
        try { await window.miniapp.p2p.cancelFile(state.sessionId, transfer.id); }
        catch (error) { cancel.disabled = false; showToast(errorText(error), true); }
      });
      actions.append(cancel);
      $('transfer').append(actions);
    }
  }

  let toastTimer = null;

  function showToast(message, error = false) {
    const toast = $('toast');
    toast.textContent = message;
    toast.classList.toggle('error', error);
    toast.classList.remove('hidden');
    if (toastTimer) window.clearTimeout(toastTimer);
    toastTimer = window.setTimeout(() => toast.classList.add('hidden'), 2600);
  }

  function normalizeRoom(value) {
    return String(value || '').toLowerCase().replace(/[^a-z0-9]/g, '').slice(0, 4);
  }

  function randomRoom() {
    const alphabet = 'abcdefghijklmnopqrstuvwxyz0123456789';
    const bytes = new Uint8Array(4);
    crypto.getRandomValues(bytes);
    return Array.from(bytes, value => alphabet[value % alphabet.length]).join('');
  }

  async function loadLastRoom() {
    // 先读取持久化值，再决定是否首次生成，避免每次启动先闪现新号码。
    try {
      const room = normalizeRoom(await window.miniapp.storage.get(STORAGE_KEY));
      if (ROOM_PATTERN.test(room)) {
        $('create-room').value = room;
      } else {
        const initialRoom = randomRoom();
        $('create-room').value = initialRoom;
        await saveLastRoom(initialRoom);
      }
    } catch (error) {
      // 存储读取失败时不把随机值伪装成已固定的号码。
      $('create-room').value = '';
      setStatus('读取固定房间号失败，请重新打开小程序后重试。', true);
      showToast('无法读取已保存的房间号。', true);
    } finally {
      state.roomReady = true;
      $('create-room').disabled = false;
      $('refresh-room').disabled = false;
      $('create').disabled = false;
    }
  }

  async function saveLastRoom(room) {
    try {
      await window.miniapp.storage.set(STORAGE_KEY, room);
      return true;
    } catch {
      return false;
    }
  }

  async function refreshRoom() {
    if (!state.roomReady || state.busy) return;
    const room = randomRoom();
    $('create-room').value = room;
    const saved = await saveLastRoom(room);
    if (saved) showToast('已更换房间号，并保存为默认号码。');
    else showToast('新房间号已生成，但保存失败；请稍后重试。', true);
  }

  function showEntry(section) {
    ['mode-picker', 'create-form', 'join-form', 'waiting'].forEach(id => $(id).classList.toggle('hidden', id !== section));
    $('entry-overlay').classList.remove('hidden');
    const titles = {
      'mode-picker': ['开始通信', '选择一种方式建立点对点连接。'],
      'create-form': ['创建房间', '设置一个 4 位房间号，对方使用相同号码加入。'],
      'join-form': ['加入房间', '输入创建者提供的 4 位房间号。'],
      waiting: ['正在连接', '连接成功后自动进入聊天。']
    };
    $('entry-title').textContent = titles[section][0];
    $('entry-description').textContent = titles[section][1];
  }

  function setBusy(value) {
    state.busy = value;
    $('create').disabled = value || !state.roomReady;
    $('refresh-room').disabled = value || !state.roomReady;
    $('join').disabled = value;
    $('cancel-connect').disabled = value && !state.sessionId;
  }

  function resizeMessageInput() {
    const input = $('message');
    input.style.height = '42px';
    input.style.height = Math.min(input.scrollHeight, 112) + 'px';
  }

  function updateAction() {
    const hasText = !!$('message').value.trim();
    $('plus-icon').classList.toggle('hidden', hasText);
    $('send-icon').classList.toggle('hidden', !hasText);
    $('action').setAttribute('aria-label', hasText ? '发送消息' : '添加附件');
    $('action').title = hasText ? '发送消息' : '添加附件';
    $('action').disabled = !state.connected || state.busy;
  }

  function setConnectionState(value, message) {
    const wasConnected = state.connected;
    const connected = value === 'connected';
    const recovering = value === 'reconnecting';
    // 信令恢复期间若 DataChannel 仍然可用，继续允许聊天；不可用时发送会由宿主明确拒绝。
    state.connected = connected || recovering;
    if (connected && state.roomId) void restoreRoomHistory(state.roomId);
    const labels = {
      connecting: '正在连接信令服务…', signaling: '等待对方加入…',
      'peer-connecting': '正在建立点对点连接…', authenticating: '正在验证连接…',
      reconnecting: '连接暂时中断，正在恢复…',
      connected: '已建立点对点连接', disconnected: '连接已断开', error: '连接失败'
    };
    $('connection-state').textContent = message || labels[value] || value;
    $('connection-state').classList.toggle('connected', connected);
    if (connected) {
      $('entry-overlay').classList.add('hidden');
      $('chat-panel').classList.remove('hidden');
      $('disconnect').classList.remove('hidden');
      $('active-room').textContent = state.roomId;
      setStatus('连接成功，可以开始聊天。');
    } else if (recovering) {
      // 已进入聊天后短暂断线，保留消息列表和房间操作，不退回入口页。
      if (wasConnected || !$('chat-panel').classList.contains('hidden')) {
        $('entry-overlay').classList.add('hidden');
        $('chat-panel').classList.remove('hidden');
        $('disconnect').classList.remove('hidden');
        $('active-room').textContent = state.roomId;
        setStatus(message || labels[value]);
      } else {
        // 首次建连期间断线，继续留在原来的等待界面。
        setStatus(message || labels[value]);
      }
    } else {
      $('chat-panel').classList.add('hidden');
      $('disconnect').classList.add('hidden');
      if (value === 'error' || value === 'disconnected') {
        showEntry('mode-picker');
        setStatus(message || labels[value], true);
      }
    }
    updateAction();
  }

  function addSystemNotice(message, error = false) {
    const dedupeKey = String(message).replace(/^(?:文件传输失败|文件发送失败|文件接收失败|文件传输异常)：/, '');
    if (dedupeKey === state.lastSystemNotice && Date.now() - state.lastSystemNoticeAt < 2000) return;
    state.lastSystemNotice = dedupeKey;
    state.lastSystemNoticeAt = Date.now();
    const empty = $('messages').querySelector('.empty');
    if (empty) empty.remove();
    const item = document.createElement('article');
    item.className = 'message system-notice' + (error ? ' error' : '');
    const bubble = document.createElement('div');
    bubble.className = 'bubble';
    const body = document.createElement('div');
    body.className = 'body';
    body.textContent = message;
    bubble.append(body);
    const meta = document.createElement('div');
    meta.className = 'meta';
    meta.textContent = new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
    item.append(bubble, meta);
    $('messages').append(item);
    $('messages').scrollTop = $('messages').scrollHeight;
  }

  function addMessage(text, mine, time, file, persist = true, recordId = '') {
    const empty = $('messages').querySelector('.empty');
    if (empty) empty.remove();
    const id = recordId || ('msg-' + crypto.randomUUID());
    const parsedTime = time ? new Date(time).getTime() : Date.now();
    const messageTime = Number.isFinite(parsedTime) ? parsedTime : Date.now();
    const item = document.createElement('article');
    item.className = 'message' + (mine ? ' mine' : ' theirs');
    item.dataset.messageId = id;
    const line = document.createElement('div');
    line.className = 'message-line';
    const bubble = document.createElement('div');
    bubble.className = 'bubble';
    const body = document.createElement('div');
    body.className = 'body';
    const copyValue = file
      ? (mine ? '文件 · ' : '收到文件 · ') + file.name + ' · ' + formatSize(file.size)
      : String(text || '');
    if (file) {
      body.textContent = copyValue;
      if (!mine && file.fileId) {
        const download = document.createElement('button');
        download.className = 'download-button';
        download.type = 'button';
        download.textContent = '下载文件';
        download.addEventListener('click', async () => {
          try { await window.miniapp.p2p.download(file.fileId); download.textContent = '已开始下载'; download.disabled = true; }
          catch (error) {
            const message = errorText(error);
            setStatus(message, true);
            showToast(message, true);
            addSystemNotice('文件下载失败：' + message, true);
          }
        });
        body.append(document.createElement('br'), download);
      }
    } else body.textContent = copyValue;
    bubble.append(body);

    const actions = document.createElement('div');
    actions.className = 'message-actions';
    const copy = document.createElement('button');
    copy.type = 'button';
    copy.className = 'message-action copy-message';
    copy.title = '复制消息内容';
    copy.setAttribute('aria-label', '复制消息内容');
    copy.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="8" y="8" width="12" height="12" rx="2"/><path d="M16 8V5a1 1 0 0 0-1-1H5a1 1 0 0 0-1 1v10a1 1 0 0 0 1 1h3"/></svg>';
    copy.addEventListener('click', async () => {
      try {
        await window.miniapp.clipboard.writeText(copyValue);
        showToast('消息内容已复制。');
      } catch (error) { showToast(errorText(error) || '复制失败。', true); }
    });

    const remove = document.createElement('button');
    remove.type = 'button';
    remove.className = 'message-action delete-message';
    remove.title = '删除这条消息';
    remove.setAttribute('aria-label', '删除这条消息');
    remove.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 7h16"/><path d="M10 11v6M14 11v6"/><path d="m6 7 1 13h10l1-13"/><path d="M9 7V4h6v3"/></svg>';
    remove.addEventListener('click', () => {
      item.remove();
      state.messages.delete(id);
      state.historyRecords = state.historyRecords.filter(record => record.id !== id);
      void saveRoomHistory();
      if (!$('messages').children.length) {
        const placeholder = document.createElement('p');
        placeholder.className = 'empty';
        placeholder.textContent = '连接成功，发送一条消息开始聊天吧。';
        $('messages').append(placeholder);
      }
    });
    actions.append(copy, remove);
    line.append(bubble);

    const meta = document.createElement('div');
    meta.className = 'meta';
    meta.textContent = new Date(messageTime).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
    const footer = document.createElement('div');
    footer.className = 'message-footer';
    footer.append(meta, actions);
    const content = document.createElement('div');
    content.className = 'message-content';
    content.append(line, footer);
    item.append(content);

    let longPressTimer = null;
    let longPressTriggered = false;
    let startX = 0;
    let startY = 0;
    const clearLongPress = () => {
      if (longPressTimer !== null) window.clearTimeout(longPressTimer);
      longPressTimer = null;
    };
    item.addEventListener('pointerdown', event => {
      if (event.pointerType === 'mouse') return;
      startX = event.clientX;
      startY = event.clientY;
      longPressTriggered = false;
      clearLongPress();
      longPressTimer = window.setTimeout(() => {
        longPressTriggered = true;
        item.classList.add('show-actions');
        longPressTimer = null;
      }, 500);
    }, { passive: true });
    item.addEventListener('pointermove', event => {
      if (Math.abs(event.clientX - startX) > 10 || Math.abs(event.clientY - startY) > 10) clearLongPress();
    }, { passive: true });
    ['pointerup', 'pointercancel', 'pointerleave'].forEach(type => {
      item.addEventListener(type, clearLongPress, { passive: true });
    });
    item.addEventListener('contextmenu', event => {
      if (typeof window.matchMedia === 'function'
        && window.matchMedia('(hover: none) and (pointer: coarse)').matches) {
        event.preventDefault();
        item.classList.add('show-actions');
        longPressTriggered = true;
      }
    });
    item.addEventListener('click', event => {
      if (event.target.closest('.message-actions')) {
        longPressTriggered = false;
        return;
      }
      if (longPressTriggered) {
        event.preventDefault();
        longPressTriggered = false;
        return;
      }
      item.classList.remove('show-actions');
    });
    $('messages').append(item);
    state.messages.set(id, item);
    if (persist && ROOM_PATTERN.test(state.roomId)) {
      state.historyRecords.push({
        id, text: file ? '' : String(text || ''), mine: !!mine, time: messageTime,
        file: file ? { name: String(file.name || '文件'), size: Math.max(0, Number(file.size) || 0) } : null
      });
      if (state.historyRecords.length > MAX_CACHED_MESSAGES) {
        state.historyRecords = state.historyRecords.slice(-MAX_CACHED_MESSAGES);
      }
      void saveRoomHistory();
    }
    $('messages').scrollTop = $('messages').scrollHeight;
  }

  function roomHistoryKey(roomId) { return ROOM_HISTORY_KEY_PREFIX + roomId; }

  async function saveRoomHistory() {
    const roomId = state.historyRoom || state.roomId;
    if (!ROOM_PATTERN.test(roomId)) return;
    const records = state.historyRecords.slice(-MAX_CACHED_MESSAGES);
    state.historyWrite = state.historyWrite.catch(() => {}).then(() =>
      window.miniapp.storage.set(roomHistoryKey(roomId), records)
    );
    try { await state.historyWrite; } catch { showToast('聊天记录缓存失败。', true); }
  }

  async function restoreRoomHistory(roomId) {
    if (!ROOM_PATTERN.test(roomId) || state.historyRoom === roomId) return;
    state.historyRoom = roomId;
    state.historyRecords = [];
    state.messages.clear();
    $('messages').replaceChildren();
    try {
      const stored = await window.miniapp.storage.get(roomHistoryKey(roomId));
      const records = Array.isArray(stored) ? stored.filter(record => record
        && typeof record === 'object'
        && typeof record.id === 'string'
        && Number.isFinite(Number(record.time))
        && (typeof record.text === 'string' || (record.file && typeof record.file.name === 'string'))
      ).slice(-MAX_CACHED_MESSAGES) : [];
      state.historyRecords = records;
      for (const record of records) {
        const file = record.file ? { name: record.file.name, size: Math.max(0, Number(record.file.size) || 0) } : null;
        addMessage(record.text || '', !!record.mine, Number(record.time), file, false, record.id);
      }
      if (!records.length) {
        const placeholder = document.createElement('p');
        placeholder.className = 'empty';
        placeholder.textContent = '连接成功，发送一条消息开始聊天吧。';
        $('messages').append(placeholder);
      }
    } catch {
      showToast('读取本房间聊天记录失败。', true);
    }
  }

  function formatSize(bytes) {
    return bytes < 1024 * 1024 ? Math.max(1, Math.round(bytes / 1024)) + ' KB' : (bytes / 1024 / 1024).toFixed(1) + ' MB';
  }

  function errorText(error) { return error && error.message ? error.message : String(error); }

  function handleEvent(event) {
    if (!event || event.sessionId !== state.sessionId) return;
    if (event.type === 'state') {
      if (event.state === 'disconnected' || event.state === 'error') {
        state.busyOperation++;
        state.busy = false;
        clearTransferProgress();
      }
      setConnectionState(event.state, event.message);
      if (event.state === 'disconnected' || event.state === 'error') {
        const failedSession = state.sessionId;
        state.sessionId = '';
        if (failedSession) void window.miniapp.p2p.disconnect(failedSession).catch(() => {});
      }
      return;
    }
    if (event.type === 'message') { addMessage(event.text, false, event.receivedAt); return; }
    if (event.type === 'file') {
      addMessage('', false, Date.now(), { fileId: event.fileId, name: event.name, size: event.size });
      setStatus('收到文件，请及时下载；页面关闭后未下载的文件会清除。');
      return;
    }
    if (event.type === 'file-transfer') {
      if (['completed', 'failed', 'cancelled'].includes(event.status)) {
        state.terminalTransferIds.add(event.id);
        // 只保留最近的少量终态 ID，防止长期会话无限增长。
        if (state.terminalTransferIds.size > 100) {
          state.terminalTransferIds.delete(state.terminalTransferIds.values().next().value);
        }
      }
      if (event.status === 'started') {
        state.activeTransfer = {
          id: event.id, direction: event.direction, transferred: 0,
          total: state.pendingFile?.size || 0, name: state.pendingFile?.name || '',
          status: 'preparing'
        };
        renderTransfer();
      } else if (state.activeTransfer?.id === event.id || (event.direction === 'receive' && event.status === 'cancelled')) {
        // 接收端的取消终态必须被消费，即使当前进度卡片因重连/重绘而丢失或 ID 不匹配。
        // 否则宿主已发出 cancelled 事件，但 UI 会静默丢弃，旧进度卡片可能一直挂着。
        if (!state.activeTransfer || state.activeTransfer.id !== event.id) {
          state.activeTransfer = {
            id: event.id, direction: event.direction, transferred: 0,
            total: 0, name: '', status: event.status
          };
        } else {
          state.activeTransfer.status = event.status;
        }
        renderTransfer();
        if (event.status === 'completed') {
          if (event.direction === 'send') {
            addMessage('', true, Date.now(), {
              name: state.activeTransfer.name || state.pendingFile?.name || '文件',
              size: state.activeTransfer.total || state.pendingFile?.size || 0
            });
            setStatus('文件发送完成。');
          } else setStatus('文件接收完成。');
          state.transferHideTimer = window.setTimeout(clearTransferProgress, 2500);
        } else if (event.status === 'failed' || event.status === 'cancelled') {
          const message = event.message || (event.status === 'cancelled' ? '文件传输已取消。' : '文件传输失败。');
          setStatus(message, event.status === 'failed');
          if (event.status === 'failed') {
            showToast(message, true);
            addSystemNotice('文件传输失败：' + message, true);
          } else {
            setStatus(message);
            if (event.direction === 'receive') {
              showToast(message);
              addSystemNotice(message);
            }
          }
          state.transferHideTimer = window.setTimeout(clearTransferProgress, 2500);
        }
      }
      return;
    }
    if (event.type === 'file-progress') {
      // 取消/完成/失败之后可能还有已排队的旧进度事件，不能让终态倒退。
      if (state.terminalTransferIds.has(event.id)) return;
      if (state.transferHideTimer) window.clearTimeout(state.transferHideTimer);
      state.transferHideTimer = null;
      if (!state.activeTransfer || state.activeTransfer.id !== event.id) {
        state.activeTransfer = { id: event.id, direction: event.direction, transferred: 0, total: event.total, status: 'sending' };
      }
      state.activeTransfer.transferred = event.transferred;
      state.activeTransfer.total = event.total;
      if (state.activeTransfer.status !== 'paused') state.activeTransfer.status = 'sending';
      renderTransfer();
      return;
    }
    if (event.type === 'error') {
      setStatus(event.message, true);
      showToast(event.message || '发生错误，请查看聊天记录。', true);
      addSystemNotice(event.message || '发生未知错误。', true);
    }
  }

  function subscribeEvents() {
    if (state.unsubscribe) state.unsubscribe();
    state.unsubscribe = window.miniapp.p2p.onEvent(handleEvent);
  }

  async function createRoom() {
    const roomId = normalizeRoom($('create-room').value);
    $('create-room').value = roomId;
    if (!ROOM_PATTERN.test(roomId)) { setStatus('房间号必须是 4 位数字或英文字母。', true); return; }
    setBusy(true);
    try {
      const result = await window.miniapp.p2p.create(roomId);
      state.sessionId = result.sessionId;
      state.roomId = result.roomId;
      const saved = await saveLastRoom(roomId);
      if (!saved) showToast('房间已创建，但固定房间号保存失败。', true);
      showEntry('waiting');
      $('waiting-title').textContent = '房间已创建，等待对方加入';
      $('waiting-detail').textContent = '把下面的房间号告诉对方。连接成功后自动进入聊天。';
      $('invite-code').classList.remove('hidden');
      $('invite-room').textContent = roomId;
      setStatus('正在等待对方加入…');
    } catch (error) {
      setStatus(errorText(error), true);
      showEntry('create-form');
    } finally { setBusy(false); }
  }

  async function joinRoom() {
    const roomId = normalizeRoom($('join-room').value);
    $('join-room').value = roomId;
    if (!ROOM_PATTERN.test(roomId)) { setStatus('请输入 4 位数字或英文字母组成的房间号。', true); return; }
    setBusy(true);
    try {
      const result = await window.miniapp.p2p.join(roomId, roomId);
      state.sessionId = result.sessionId;
      try { await window.miniapp.storage.set(LAST_JOINED_ROOM_KEY, roomId); } catch { showToast('已加入房间，但保存上次加入的房间号失败。', true); }
      state.roomId = roomId;
      // 加入别人的房间不应覆盖本机作为创建者长期使用的固定房间号。
      showEntry('waiting');
      $('waiting-title').textContent = '正在加入房间';
      $('waiting-detail').textContent = '正在与创建者建立点对点连接，请稍候。';
      $('invite-code').classList.add('hidden');
      setStatus('正在连接房间…');
    } catch (error) {
      setStatus(errorText(error), true);
      showEntry('join-form');
    } finally { setBusy(false); }
  }

  async function sendMessage() {
    const text = $('message').value.trim();
    if (!text || !state.connected || state.busy) return;
    const operation = ++state.busyOperation;
    state.busy = true;
    updateAction();
    try {
      await window.miniapp.p2p.sendMessage(state.sessionId, text);
      addMessage(text, true);
      $('message').value = '';
      setStatus('消息已发送。');
    } catch (error) {
      const message = errorText(error);
      setStatus(message, true);
      showToast(message, true);
      addSystemNotice('消息发送失败：' + message, true);
    }
    finally {
      if (state.busyOperation === operation) { state.busy = false; updateAction(); }
    }
  }

  async function sendSelectedFile() {
    const file = $('file').files && $('file').files[0];
    if (!file || !state.connected || state.busy) return;
    if (state.activeTransfer?.direction === 'send' && !['completed', 'failed', 'cancelled'].includes(state.activeTransfer.status)) {
      showToast('当前已有文件正在发送，请完成或取消后再发送。', true);
      $('file').value = '';
      return;
    }
    if (file.size > 50 * 1024 * 1024) {
      const message = '文件不能超过 50 MB。';
      setStatus(message, true);
      showToast(message, true);
      addSystemNotice('文件发送失败：' + message, true);
      $('file').value = '';
      return;
    }
    state.pendingFile = { name: file.name, size: file.size };
    setStatus('正在准备文件：' + file.name);
    try {
      const transferId = await window.miniapp.p2p.sendFile(state.sessionId, file, file.name);
      if (state.activeTransfer && state.activeTransfer.direction === 'send') {
        state.activeTransfer.id = transferId;
        state.activeTransfer.name = file.name;
        state.activeTransfer.total = file.size;
        renderTransfer();
      }
      setStatus('文件已加入发送任务，可以继续聊天。');
    } catch (error) {
      const message = errorText(error);
      state.pendingFile = null;
      setStatus(message, true);
      showToast(message, true);
      addSystemNotice('文件发送失败：' + message, true);
    } finally {
      $('file').value = '';
    }
  }

  async function disconnect() {
    const sessionId = state.sessionId;
    state.sessionId = '';
    state.connected = false;
    state.busyOperation++;
    state.busy = false;
    if (sessionId) { try { await window.miniapp.p2p.disconnect(sessionId); } catch (error) { setStatus(errorText(error), true); } }
    $('messages').replaceChildren();
    state.historyRoom = '';
    state.historyRecords = [];
    state.messages.clear();
    clearTransferProgress();
    $('message').value = '';
    $('invite-code').classList.add('hidden');
    showEntry('mode-picker');
    $('chat-panel').classList.add('hidden');
    $('disconnect').classList.add('hidden');
    updateAction();
    setStatus('已断开连接。');
  }

  function installVisualViewportHandling() {
    const viewport = window.visualViewport;
    const updateViewport = () => {
      const visibleHeight = viewport ? viewport.height : window.innerHeight;
      const keyboardOpen = !!viewport && window.innerHeight - visibleHeight > 100;
      // Android WebView may report a visual viewport that still leaves a narrow strip
      // behind the IME. Lift the composer by an additional 24px to keep it fully visible.
      const keyboardLift = keyboardOpen ? 24 : 0;
      const height = Math.max(0, visibleHeight - keyboardLift);
      document.documentElement.style.setProperty('--app-height', Math.round(height) + 'px');
      document.documentElement.style.setProperty('--keyboard-open', keyboardOpen ? '1' : '0');
      document.documentElement.classList.toggle('keyboard-open', keyboardOpen);
    };
    if (viewport) {
      viewport.addEventListener('resize', updateViewport);
      viewport.addEventListener('scroll', updateViewport);
    }
    window.addEventListener('resize', updateViewport);
    updateViewport();
  }

  function bindEvents() {
    $('choose-create').addEventListener('click', () => showEntry('create-form'));
    $('choose-join').addEventListener('click', async () => {
      // 加入房间单独记住上次成功加入的号码，不复用自己的创建房间号。
      try {
        const lastJoinedRoom = normalizeRoom(await window.miniapp.storage.get(LAST_JOINED_ROOM_KEY));
        $('join-room').value = ROOM_PATTERN.test(lastJoinedRoom) ? lastJoinedRoom : '';
      } catch {
        $('join-room').value = '';
        showToast('读取上次加入的房间号失败。', true);
      }
      showEntry('join-form');
    });
    document.querySelectorAll('[data-back]').forEach(button => button.addEventListener('click', () => showEntry('mode-picker')));
    $('create-room').addEventListener('input', () => {
      const room = normalizeRoom($('create-room').value);
      $('create-room').value = room;
      if (ROOM_PATTERN.test(room)) void saveLastRoom(room);
    });
    $('refresh-room').addEventListener('click', () => { void refreshRoom(); });
    $('join-room').addEventListener('input', () => { $('join-room').value = normalizeRoom($('join-room').value); });
    $('create').addEventListener('click', createRoom);
    $('join').addEventListener('click', joinRoom);
    $('cancel-connect').addEventListener('click', disconnect);
    $('disconnect').addEventListener('click', disconnect);
    $('copy-room').addEventListener('click', () => copyRoom(state.roomId));
    $('copy-invite').addEventListener('click', () => copyRoom($('invite-room').textContent));
    $('message').addEventListener('input', () => { resizeMessageInput(); updateAction(); });
    resizeMessageInput();
    installVisualViewportHandling();
    $('message').addEventListener('keydown', event => {
      if (event.key !== 'Enter' || event.isComposing || event.keyCode === 229) return;
      if (event.shiftKey) return;
      event.preventDefault();
      void sendMessage();
    });
    $('action').addEventListener('click', () => {
      if ($('message').value.trim()) void sendMessage();
      else if (state.connected && !state.busy) $('file').click();
    });
    $('file').addEventListener('change', () => { void sendSelectedFile(); });
    // 与 ChatPage 一样：点到当前消息之外时，收起已显示的消息操作图标。
    document.addEventListener('pointerdown', event => {
      const target = event.target;
      document.querySelectorAll('.message.show-actions').forEach(message => {
        if (!message.contains(target)) message.classList.remove('show-actions');
      });
    });
    subscribeEvents();
  }

  async function copyRoom(room) {
    const value = String(room || '').trim();
    if (!value) { setStatus('没有可复制的房间号。', true); return; }
    try {
      await window.miniapp.clipboard.writeText(value);
      showToast('房间号已复制到剪贴板。');
    } catch (error) {
      showToast(errorText(error) || '复制失败，请手动复制房间号。', true);
    }
  }

  bindEvents();
  void loadLastRoom();
})();
