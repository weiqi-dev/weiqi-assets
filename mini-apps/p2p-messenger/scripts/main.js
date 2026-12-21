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
    busyOperation: 0, transferHideTimer: null, activeTransfer: null, terminalTransferIds: new Set(), pendingFile: null,
    recordingStartedAt: 0, recordingStarting: false, recordingTimer: null,
    lastSystemNotice: '', lastSystemNoticeAt: 0
  };

  function setStatus(message, error = false) {
    $('status').textContent = message;
    $('status').classList.toggle('error', error);
  }

  function setConnectionLabel(message, error = false) {
    const title = $('connection-state');
    if (!title) return;
    title.textContent = message;
    title.classList.toggle('error', error);
    title.classList.toggle('connected', !error && message === '已建立点对点连接');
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
    label.textContent = (transfer.direction === 'send' ? '发送' : '接收') + (transfer.direction === 'send' && transfer.audio ? '语音' : '文件') + ' ' + percent + '% · ' + stateLabel;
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
      $('enter-session').disabled = false;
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

  function showEntry() {
    $('entry-overlay').classList.remove('hidden');
  }

  function showChat() {
    $('entry-overlay').classList.add('hidden');
    $('chat-panel').classList.remove('hidden');
    $('disconnect').classList.remove('hidden');
    $('active-room').textContent = state.roomId;
  }

  function setBusy(value) {
    state.busy = value;
    $('create-room').disabled = value || !state.roomReady;
    $('refresh-room').disabled = value || !state.roomReady;
    $('enter-session').disabled = value || !state.roomReady;
  }

  function resizeMessageInput() {
    const input = $('message');
    input.style.height = '42px';
    input.style.height = Math.min(input.scrollHeight, 112) + 'px';
  }

  function updateAction() {
    const hasText = !!$('message').value.trim();
    const recording = state.recordingStartedAt > 0;
    const sending = state.activeTransfer?.direction === 'send'
      && !['completed', 'failed', 'cancelled'].includes(state.activeTransfer.status);
    $('plus-icon').classList.toggle('hidden', hasText);
    $('send-icon').classList.toggle('hidden', !hasText);
    $('action').setAttribute('aria-label', hasText ? '发送消息' : '添加附件');
    $('action').title = hasText ? '发送消息' : '添加附件';
    $('action').disabled = !state.connected || state.busy || recording || state.recordingStarting;
    $('record').disabled = !state.connected || state.busy || state.recordingStarting || (!recording && sending);
  }

  function formatDuration(milliseconds) {
    const seconds = Math.max(0, Math.floor(milliseconds / 1000));
    return Math.floor(seconds / 60) + ':' + String(seconds % 60).padStart(2, '0');
  }

  function renderRecordingState() {
    const recording = state.recordingStartedAt > 0;
    $('record').classList.toggle('is-recording', recording);
    $('record-icon').classList.toggle('hidden', recording);
    $('record-stop-icon').classList.toggle('hidden', !recording);
    $('record').title = recording ? '结束录音并发送' : '开始录音';
    $('record').setAttribute('aria-label', $('record').title);
    $('recording-status').classList.toggle('hidden', !recording);
    $('recording-status').textContent = recording
      ? '录音中 ' + formatDuration(Date.now() - state.recordingStartedAt)
      : '';
  }

  async function cancelVoiceRecording() {
    const active = state.recordingStartedAt > 0 || state.recordingStarting;
    if (state.recordingTimer !== null) window.clearInterval(state.recordingTimer);
    state.recordingTimer = null;
    state.recordingStartedAt = 0;
    state.recordingStarting = false;
    renderRecordingState();
    updateAction();
    if (active) {
      try { await window.miniapp.audio.record.cancel(); } catch {}
    }
  }

  async function toggleVoiceRecording() {
    if (state.recordingStarting || !state.sessionId || !state.connected || state.busy) return;
    if (!state.recordingStartedAt) {
      const sending = state.activeTransfer?.direction === 'send'
        && !['completed', 'failed', 'cancelled'].includes(state.activeTransfer.status);
      if (sending) { showToast('请先完成或取消当前发送任务。', true); return; }
      state.recordingStarting = true;
      updateAction();
      try {
        const result = await window.miniapp.audio.record.start();
        if (!state.sessionId || !state.connected) {
          await window.miniapp.audio.record.cancel();
          throw new Error('连接已断开，已取消录音。');
        }
        state.recordingStartedAt = result.startedAt;
        state.recordingTimer = window.setInterval(renderRecordingState, 250);
        renderRecordingState();
        showToast('开始录音，再次点击麦克风结束并发送。');
      } catch (error) {
        showToast('无法开始录音：' + errorText(error), true);
      } finally {
        state.recordingStarting = false;
        updateAction();
      }
      return;
    }

    if (state.recordingTimer !== null) window.clearInterval(state.recordingTimer);
    state.recordingTimer = null;
    state.recordingStartedAt = 0;
    state.recordingStarting = true;
    renderRecordingState();
    updateAction();
    try {
      const record = await window.miniapp.audio.record.stop();
      const sessionId = state.sessionId;
      if (!sessionId || !state.connected) throw new Error('连接已断开，语音已保存在本机但未发送。');
      state.pendingFile = {
        name: '语音消息', size: record.size, audio: true,
        audioRecordId: record.id, durationMs: record.durationMs,
      };
      setConnectionLabel('正在准备发送语音消息…');
      const transferId = await window.miniapp.p2p.sendAudio(sessionId, record.id);
      if (state.activeTransfer?.direction === 'send') {
        state.activeTransfer.id = transferId;
        state.activeTransfer.name = '语音消息';
        state.activeTransfer.total = record.size;
        renderTransfer();
      }
      setConnectionLabel(state.connected ? '正在发送语音消息…' : '连接恢复后自动发送语音消息…');
      showToast('语音已开始发送，可在传输进度处取消。');
    } catch (error) {
      state.pendingFile = null;
      showToast('语音发送失败：' + errorText(error), true);
    } finally {
      state.recordingStarting = false;
      updateAction();
    }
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
    setConnectionLabel(message || labels[value] || value, value === 'error' || value === 'disconnected');
    if (state.sessionId && value !== 'error' && value !== 'disconnected') showChat();
    if (connected) {
      showChat();
      setStatus('已连接');
    } else if (recovering) {
      // 已进入聊天后短暂断线，保留消息列表和房间操作，不退回入口页。
      if (wasConnected || !$('chat-panel').classList.contains('hidden')) {
        showChat();
        setStatus(message || labels[value]);
      } else {
        // 首次建连期间断线，继续留在原来的等待界面。
        setStatus(message || labels[value]);
      }
    } else {
      if (value === 'error' || value === 'disconnected') {
        $('chat-panel').classList.add('hidden');
        $('disconnect').classList.add('hidden');
        showEntry();
        setStatus(message || labels[value], true);
      }
    }
    updateAction();
  }

  // 系统状态统一显示在标题栏，消息列表只保存真实聊天与文件消息。
  function addSystemNotice() {}

  function addMessage(text, mine, time, file, persist = true, recordId = '') {
    const empty = $('messages').querySelector('.empty');
    if (empty) empty.remove();
    const id = recordId || ('msg-' + crypto.randomUUID());
    const parsedTime = time ? new Date(time).getTime() : Date.now();
    const messageTime = Number.isFinite(parsedTime) ? parsedTime : Date.now();
    const item = document.createElement('article');
    item.className = 'message' + (mine ? ' mine' : ' theirs') + (file ? ' file-message' : ' text-message');
    item.dataset.messageId = id;
    const line = document.createElement('div');
    line.className = 'message-line';
    const bubble = document.createElement('div');
    bubble.className = 'message-card';
    const body = document.createElement('div');
    body.className = 'body';
    const isVoice = !!(file && (file.audio === true || file.audioRecordId));
    const copyValue = file
      ? (isVoice ? '语音消息' : (mine ? '文件 · ' : '收到文件 · ') + file.name) + ' · ' + formatSize(file.size)
      : String(text || '');
    if (file) {
      body.textContent = copyValue;
      if (isVoice && file.audioRecordId) body.textContent += '\n已保存在本机';
      else if (!mine && file.saved === true) {
        body.textContent += file.fileId ? '\n已保存在此浏览器中' : '\n已自动保存到本地';
      } else if (!mine && file.saveError) {
        body.textContent += '\n自动保存失败：' + file.saveError;
      }
    } else body.textContent = copyValue;
    bubble.append(body);
    if (isVoice && file.audioRecordId) {
      const voicePlay = document.createElement('button');
      voicePlay.type = 'button';
      voicePlay.className = 'voice-play-button';
      voicePlay.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M8 5.8c0-.8.9-1.3 1.6-.9l9.1 5.4a1 1 0 0 1 0 1.7l-9.1 5.4c-.7.4-1.6-.1-1.6-.9z"/></svg><span>播放语音</span>';
      voicePlay.addEventListener('click', async () => {
        voicePlay.disabled = true;
        try { await window.miniapp.audio.play(file.audioRecordId); }
        catch (error) { showToast('语音播放失败：' + errorText(error), true); }
        finally { voicePlay.disabled = false; }
      });
      bubble.append(voicePlay);
    }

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
    actions.append(copy);
    if (file && !file.audioRecordId && !mine && (file.saved === true || file.fileId)) {
      const fileAction = document.createElement('button');
      fileAction.type = 'button';
      fileAction.className = 'message-action ' + (file.fileId ? 'save-as-file' : 'open-received-file');
      fileAction.title = file.fileId ? (file.saved ? '另存为' : '下载文件') : '打开文件';
      fileAction.setAttribute('aria-label', fileAction.title);
      fileAction.innerHTML = file.fileId
        ? '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3v12m-5-5 5 5 5-5"/><path d="M5 17v3h14v-3"/></svg>'
        : '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M14 3h7v7"/><path d="m21 3-10 10"/><path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6"/></svg>';
      fileAction.addEventListener('click', async () => {
        fileAction.disabled = true;
        try {
          if (file.fileId) {
            await window.miniapp.p2p.download(file.fileId);
            showToast('文件已另存为。');
          } else {
            await window.miniapp.p2p.openFile(file.name, file.mimeType || 'application/octet-stream');
            showToast('正在打开文件。');
          }
        } catch (error) { showToast(errorText(error), true); }
        finally { fileAction.disabled = false; }
      });
      actions.append(fileAction);
    }
    actions.append(remove);
    line.append(bubble);

    const meta = document.createElement('div');
    meta.className = 'meta';
    const timeLabel = new Date(messageTime).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
    const sizeLabel = file ? formatSize(file.size) : Array.from(copyValue).length + ' 字';
    meta.textContent = timeLabel + ' · ' + sizeLabel;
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
        file: file ? { name: String(file.name || '文件'), size: Math.max(0, Number(file.size) || 0), saved: file.saved === true, mimeType: String(file.mimeType || 'application/octet-stream'), ...(file.audio === true ? { audio: true } : {}), ...(typeof file.audioRecordId === 'string' ? { audioRecordId: file.audioRecordId, audio: true } : {}), ...(Number.isFinite(Number(file.durationMs)) ? { durationMs: Math.max(0, Number(file.durationMs)) } : {}), ...(typeof file.fileId === 'string' ? { fileId: file.fileId } : {}) } : null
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
        const file = record.file ? { name: record.file.name, size: Math.max(0, Number(record.file.size) || 0), saved: record.file.saved === true, mimeType: record.file.mimeType || 'application/octet-stream', ...(record.file.audio === true ? { audio: true } : {}), ...(typeof record.file.audioRecordId === 'string' ? { audioRecordId: record.file.audioRecordId, audio: true } : {}), ...(Number.isFinite(Number(record.file.durationMs)) ? { durationMs: Math.max(0, Number(record.file.durationMs)) } : {}), ...(typeof record.file.fileId === 'string' ? { fileId: record.file.fileId } : {}) } : null;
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
        void cancelVoiceRecording();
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
      const isVoice = typeof event.audioRecordId === 'string';
      addMessage('', false, Date.now(), {
        fileId: event.fileId, audioRecordId: event.audioRecordId, audio: isVoice || String(event.mimeType || '').startsWith('audio/'),
        name: event.name, mimeType: event.mimeType, size: event.size,
        saved: event.saved, saveError: event.saveError
      });
      if (event.saved) showToast(isVoice ? '收到语音消息，可以直接播放。' : event.fileId ? '收到文件，已保存在此浏览器中：' + event.name : '收到文件，已自动保存到本地：' + event.name);
      else showToast('收到文件，但自动保存失败：' + (event.saveError || '未知错误'), true);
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
          audio: state.pendingFile?.audio === true, audioRecordId: state.pendingFile?.audioRecordId,
          durationMs: state.pendingFile?.durationMs || 0, status: 'preparing'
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
              size: state.activeTransfer.total || state.pendingFile?.size || 0,
              ...(state.pendingFile?.audio ? { audio: true, audioRecordId: state.pendingFile.audioRecordId, durationMs: state.pendingFile.durationMs } : {})
            });
            showToast(state.pendingFile?.audio ? '语音发送完成。' : '文件发送完成。');
          } else showToast('文件接收完成。');
          state.transferHideTimer = window.setTimeout(clearTransferProgress, 2500);
        } else if (event.status === 'failed' || event.status === 'cancelled') {
          const message = event.message || (event.status === 'cancelled' ? '文件传输已取消。' : '文件传输失败。');
          showToast(message, event.status === 'failed');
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
      showToast(event.message || '发生未知错误。', true);
    }
  }

  function subscribeEvents() {
    if (state.unsubscribe) state.unsubscribe();
    state.unsubscribe = window.miniapp.p2p.onEvent(handleEvent);
  }

  async function startRoom() {
    const roomId = normalizeRoom($('create-room').value);
    $('create-room').value = roomId;
    if (!ROOM_PATTERN.test(roomId)) {
      showToast('请输入 4 位数字或英文字母组成的房间号。', true);
      return;
    }
    setBusy(true);
    state.roomId = roomId;
    state.historyRoom = '';
    setConnectionLabel('正在创建房间…');
    try {
      let result;
      let joinedExistingRoom = false;
      try {
        result = await window.miniapp.p2p.create(roomId);
      } catch (createError) {
        joinedExistingRoom = true;
        setConnectionLabel('创建未成功，正在尝试加入房间…');
        try {
          result = await window.miniapp.p2p.join(roomId, roomId);
        } catch (joinError) {
          throw new Error('创建失败：' + errorText(createError) + '；加入失败：' + errorText(joinError));
        }
      }
      state.sessionId = result.sessionId;
      state.roomId = roomId;
      await saveLastRoom(roomId);
      try { await window.miniapp.storage.set(LAST_JOINED_ROOM_KEY, roomId); } catch {}
      showChat();
      setConnectionLabel(joinedExistingRoom ? '已加入房间，等待创建方连接…' : '房间已创建，等待对方加入…');
    } catch (error) {
      state.sessionId = '';
      const message = errorText(error);
      setConnectionLabel(message, true);
      showEntry();
      showToast(message, true);
    } finally {
      setBusy(false);
      updateAction();
    }
  }

  async function sendMessage() {
    const text = $('message').value.trim();
    if (!text || !state.connected || state.busy || state.recordingStartedAt || state.recordingStarting) return;
    const operation = ++state.busyOperation;
    state.busy = true;
    updateAction();
    try {
      await window.miniapp.p2p.sendMessage(state.sessionId, text);
      addMessage(text, true);
      $('message').value = '';
      resizeMessageInput();
      setStatus('已发送消息');
    } catch (error) {
      const message = errorText(error);
      showToast('消息发送失败：' + message, true);
    }
    finally {
      if (state.busyOperation === operation) { state.busy = false; updateAction(); }
    }
  }

  async function sendSelectedFile() {
    const file = $('file').files && $('file').files[0];
    if (!file || !state.sessionId || state.busy || state.recordingStartedAt || state.recordingStarting) return;
    if (state.activeTransfer?.direction === 'send' && !['completed', 'failed', 'cancelled'].includes(state.activeTransfer.status)) {
      showToast('当前已有文件正在发送，请完成或取消后再发送。', true);
      $('file').value = '';
      return;
    }
    if (file.size > 100 * 1024 * 1024) {
      const message = '文件不能超过 100 MB。';
      showToast(message, true);
      $('file').value = '';
      return;
    }
    state.pendingFile = { name: file.name, size: file.size };
    setConnectionLabel('正在准备发送：' + file.name);
    try {
      const transferId = await window.miniapp.p2p.sendFile(state.sessionId, file, file.name);
      if (state.activeTransfer && state.activeTransfer.direction === 'send') {
        state.activeTransfer.id = transferId;
        state.activeTransfer.name = file.name;
        state.activeTransfer.total = file.size;
        renderTransfer();
      }
      setConnectionLabel(state.connected ? '正在发送文件：' + file.name : '连接恢复后自动发送：' + file.name);
    } catch (error) {
      const message = errorText(error);
      state.pendingFile = null;
      showToast(message, true);
      addSystemNotice('文件发送失败：' + message, true);
    } finally {
      $('file').value = '';
    }
  }

  async function disconnect() {
    await cancelVoiceRecording();
    const sessionId = state.sessionId;
    state.sessionId = '';
    state.connected = false;
    state.busyOperation++;
    state.busy = false;
    if (sessionId) { try { await window.miniapp.p2p.disconnect(sessionId); } catch (error) { showToast(errorText(error), true); } }
    $('messages').replaceChildren();
    state.historyRoom = '';
    state.historyRecords = [];
    state.messages.clear();
    clearTransferProgress();
    $('message').value = '';
    showEntry();
    $('chat-panel').classList.add('hidden');
    $('disconnect').classList.add('hidden');
    updateAction();
    setConnectionLabel('已断开连接。');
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
    $('create-room').addEventListener('input', () => {
      const room = normalizeRoom($('create-room').value);
      $('create-room').value = room;
      if (ROOM_PATTERN.test(room)) void saveLastRoom(room);
    });
    $('refresh-room').addEventListener('click', () => { void refreshRoom(); });
    $('enter-session').addEventListener('click', () => { void startRoom(); });
    $('disconnect').addEventListener('click', disconnect);
    $('copy-room').addEventListener('click', () => copyRoom(state.roomId));
    $('message').addEventListener('input', () => { resizeMessageInput(); updateAction(); });
    $('record').addEventListener('click', () => { void toggleVoiceRecording(); });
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
    if (!value) { showToast('没有可复制的房间号。', true); return; }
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
