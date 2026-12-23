(() => {
  'use strict';

  const { $, state, STORAGE_KEY, LAST_JOINED_ROOM_KEY, ROOM_PATTERN, formatDuration, setStatus, setConnectionLabel, showToast, normalizeRoom, randomRoom, formatSize, errorText } = window.P2PMessengerShared;
  const { createTransferUi } = window.P2PMessengerTransfers;
  const { createVoiceController } = window.P2PMessengerVoice;
  const { createMessageController } = window.P2PMessengerMessages;
  const { createHistoryController } = window.P2PMessengerHistory;

  const { clearTransferProgress, renderTransfer } = createTransferUi({ state, $, showToast, errorText });
  let historyController;
  const messageController = createMessageController({
    state, $, showToast, errorText, formatSize, formatDuration,
    saveRoomHistory: () => historyController.saveRoomHistory(),
  });
  const { addMessage } = messageController;
  historyController = createHistoryController({ state, $, addMessage, showToast, roomPattern: ROOM_PATTERN });
  const { restoreRoomHistory } = historyController;
  const voiceController = createVoiceController({
    state, $, updateAction: () => updateAction(), renderTransfer, setConnectionLabel, showToast, errorText, formatDuration,
  });
  const { cancelVoiceRecording, toggleVoiceRecording } = voiceController;

  let lastErrorToastMessage = '';
  let lastErrorToastAt = 0;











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
    // Keep the microphone control clickable on mobile WebViews; explain unavailable states on tap.
    $('record').disabled = false;
    renderExternalFile();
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
      connected: '已建立点对点连接',
      disconnected: '连接暂时中断，仍在后台等待恢复…',
      error: '连接暂时异常，仍在后台等待恢复…'
    };
    setConnectionLabel(message || labels[value] || value, value === 'error' || value === 'disconnected');
    // 网络错误不是用户退出：只要会话仍存在，就始终保留聊天主页面和房间入口信息。
    if (state.sessionId) showChat();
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
    } else if (value === 'error' || value === 'disconnected') {
      // 断线/恢复失败仅更新副标题，不隐藏聊天区、不清空会话、不要求用户重进。
      setStatus(message || labels[value], true);
    }
    updateAction();
  }

  // 系统状态统一显示在标题栏，消息列表只保存真实聊天与文件消息。







  function handleEvent(event) {
    if (!event || event.sessionId !== state.sessionId) return;
    if (event.type === 'state') {
      setConnectionState(event.state, event.message);
      return;
    }
    if (event.type === 'message') { addMessage(event.text, false, event.receivedAt); return; }
    if (event.type === 'file') {
      const isVoice = typeof event.audioRecordId === 'string';
      addMessage('', false, Date.now(), {
        fileId: event.fileId, audioRecordId: event.audioRecordId, audio: isVoice || String(event.mimeType || '').startsWith('audio/'),
        name: event.name, mimeType: event.mimeType, size: event.size, durationMs: event.durationMs,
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
      const message = event.message || '发生未知错误。';
      const now = Date.now();
      if (message !== lastErrorToastMessage || now - lastErrorToastAt >= 60000) {
        lastErrorToastMessage = message;
        lastErrorToastAt = now;
        showToast(message, true);
      }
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
      // 房间历史属于本地房间状态，不依赖对端或 DataChannel；进入成功后立即恢复。
      await restoreRoomHistory(roomId);
      showChat();
      renderExternalFile();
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

  async function sendFile(file) {
    if (!file || !state.sessionId || !state.connected || state.busy || state.recordingStartedAt || state.recordingStarting) return;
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
      if (state.pendingExternalFile === file) {
        state.pendingExternalFile = null;
        renderExternalFile();
      }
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
      showToast('文件发送失败：' + message, true);
    } finally {
      $('file').value = '';
    }
  }

  async function sendSelectedFile() {
    const file = $('file').files && $('file').files[0];
    await sendFile(file);
  }

  function renderExternalFile() {
    const file = state.pendingExternalFile;
    const panel = $('external-file');
    panel.classList.toggle('hidden', !file);
    $('external-file-name').textContent = file ? `${file.name} · ${formatSize(file.size)}` : '';
    $('send-external-file').disabled = !state.connected || state.busy || !!state.activeTransfer && !['completed', 'failed', 'cancelled'].includes(state.activeTransfer.status);
  }

  async function receiveExternalFile() {
    if (state.externalFileRequesting) return;
    state.externalFileRequesting = true;
    try {
      const result = await window.miniapp.input.request();
      const file = result?.files?.[0];
      if (!file) return;
      if (file.size > 100 * 1024 * 1024) {
        showToast('文件不能超过 100 MB。', true);
        return;
      }
      if (state.pendingExternalFile) {
        showToast('已有待发送文件，请先发送或取消。', true);
        return;
      }
      state.pendingExternalFile = file;
      renderExternalFile();
      showToast(state.sessionId ? '文件已准备好，确认后发送。' : '文件已准备好，请先进入房间。');
      if (!state.sessionId) setStatus('外部文件已准备好；进入房间后可确认发送。');
    } catch (error) {
      showToast('读取外部文件失败：' + errorText(error), true);
    } finally {
      state.externalFileRequesting = false;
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
    state.pendingExternalFile = null;
    renderExternalFile();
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
    $('send-external-file').addEventListener('click', () => { void sendFile(state.pendingExternalFile); });
    $('cancel-external-file').addEventListener('click', () => {
      state.pendingExternalFile = null;
      renderExternalFile();
      showToast('已取消待发送文件。');
    });
    window.addEventListener('weiqi-miniapp-external-file', () => { void receiveExternalFile(); });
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