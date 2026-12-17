(() => {
  'use strict';

  const $ = id => document.getElementById(id);
  const state = {
    sessionId: '',
    connected: false,
    busy: false,
    selectedFile: null,
    unsubscribe: null,
    files: new Map()
  };

  function setStatus(message, error = false) {
    $('status').textContent = message;
    $('status').classList.toggle('error', error);
  }

  function setBusy(value) {
    state.busy = value;
    $('create').disabled = value || !!state.sessionId;
    $('join').disabled = value || !!state.sessionId;
  }

  function showSession() {
    $('connect-panel').classList.add('hidden');
    $('session-panel').classList.remove('hidden');
  }

  function setConnectionState(value, message) {
    state.connected = value === 'connected';
    $('connection-state').textContent = message || ({
      connecting: '正在连接信令服务…',
      signaling: '信令已连接，正在等待对方…',
      'peer-connecting': '正在建立点对点连接…',
      authenticating: '正在验证连接密码…',
      connected: '已建立点对点连接',
      disconnected: '连接已断开',
      error: '连接发生错误'
    }[value] || value);
    $('connection-state').classList.toggle('connected', state.connected);
    $('send').disabled = !state.connected;
    $('file').disabled = !state.connected;
  }

  function addMessage(text, mine, time) {
    const empty = $('messages').querySelector('.empty');
    if (empty) empty.remove();
    const item = document.createElement('article');
    item.className = 'message' + (mine ? ' mine' : '');
    const body = document.createElement('div');
    body.className = 'body';
    body.textContent = text;
    const meta = document.createElement('div');
    meta.className = 'meta';
    meta.textContent = (mine ? '我 · ' : '对方 · ') + new Date(time || Date.now()).toLocaleTimeString();
    item.append(body, meta);
    $('messages').append(item);
    $('messages').scrollTop = $('messages').scrollHeight;
  }

  function addFile(file, mine = false) {
    const empty = $('messages').querySelector('.empty');
    if (empty) empty.remove();
    const item = document.createElement('article');
    item.className = 'message file-message' + (mine ? ' mine' : '');
    const body = document.createElement('div');
    body.className = 'body';
    body.textContent = (mine ? '发送文件：' : '收到文件：') + file.name + ' · ' + formatSize(file.size);
    item.append(body);
    if (!mine) {
      const button = document.createElement('button');
      button.type = 'button';
      button.textContent = '下载文件';
      button.addEventListener('click', async () => {
        try {
          await window.miniapp.p2p.download(file.fileId);
          button.disabled = true;
          button.textContent = '已开始下载';
        } catch (error) {
          setStatus(errorText(error), true);
        }
      });
      item.append(button);
    }
    $('messages').append(item);
    $('messages').scrollTop = $('messages').scrollHeight;
  }

  function formatSize(bytes) {
    return bytes < 1024 * 1024 ? Math.max(1, Math.round(bytes / 1024)) + ' KB' : (bytes / 1024 / 1024).toFixed(1) + ' MB';
  }

  function errorText(error) {
    return error && error.message ? error.message : String(error);
  }

  function handleEvent(event) {
    if (!event || event.sessionId !== state.sessionId) return;
    if (event.type === 'state') {
      setConnectionState(event.state, event.message);
      if (event.state === 'connected') setStatus('连接成功，可以开始收发消息和文件。');
      else if (event.state === 'disconnected') setStatus(event.message || '连接已断开', true);
      else if (event.state === 'error') setStatus(event.message || '连接失败', true);
      return;
    }
    if (event.type === 'message') {
      addMessage(event.text, false, event.receivedAt);
      return;
    }
    if (event.type === 'file') {
      const file = { fileId: event.fileId, name: event.name, size: event.size };
      state.files.set(event.fileId, file);
      addFile(file);
      setStatus('收到文件，请及时下载；页面关闭后未下载的文件会清除。');
      return;
    }
    if (event.type === 'file-progress') {
      const percent = event.total ? Math.floor(event.transferred / event.total * 100) : 0;
      $('transfer').classList.remove('hidden');
      $('transfer').replaceChildren();
      const label = document.createElement('span');
      label.textContent = (event.direction === 'send' ? '发送' : '接收') + '文件：' + percent + '%';
      const progress = document.createElement('progress');
      progress.max = event.total || 1;
      progress.value = event.transferred;
      $('transfer').append(label, progress);
      if (percent >= 100) window.setTimeout(() => $('transfer').classList.add('hidden'), 2500);
      return;
    }
    if (event.type === 'error') setStatus(event.message, true);
  }

  function subscribeEvents() {
    if (state.unsubscribe) state.unsubscribe();
    state.unsubscribe = window.miniapp.p2p.onEvent(handleEvent);
  }

  async function createRoom() {
    setBusy(true);
    try {
      const result = await window.miniapp.p2p.create();
      state.sessionId = result.sessionId;
      showSession();
      $('credentials').classList.remove('hidden');
      $('credential-room').textContent = result.roomId;
      $('credential-secret').textContent = result.secret;
      setConnectionState('signaling', '房间已创建，等待对方加入…');
      setStatus('请将房间号和连接密码分别提供给对方。');
      setBusy(false);
    } catch (error) {
      setStatus(errorText(error), true);
      setBusy(false);
    }
  }

  async function joinRoom() {
    const roomId = $('room-id').value.trim();
    const secret = $('secret').value.trim();
    if (!roomId || !secret) { setStatus('请输入房间号和连接密码。', true); return; }
    setBusy(true);
    try {
      const result = await window.miniapp.p2p.join(roomId, secret);
      state.sessionId = result.sessionId;
      showSession();
      setConnectionState('signaling', '已加入房间，正在等待点对点连接…');
      setStatus('正在连接，请稍候。');
      setBusy(false);
    } catch (error) {
      setStatus(errorText(error), true);
      setBusy(false);
    }
  }

  async function sendMessage() {
    const text = $('message').value.trim();
    if (!text || !state.connected) return;
    try {
      await window.miniapp.p2p.sendMessage(state.sessionId, text);
      addMessage(text, true);
      $('message').value = '';
      setStatus('消息已发送。');
    } catch (error) {
      setStatus(errorText(error), true);
    }
  }

  async function sendSelectedFile() {
    const file = state.selectedFile;
    if (!file || !state.connected) return;
    $('file-name').textContent = '正在发送 ' + file.name;
    try {
      await window.miniapp.p2p.sendFile(state.sessionId, file, file.name);
      addFile({ name: file.name, size: file.size }, true);
      setStatus('文件已发送。');
    } catch (error) {
      setStatus(errorText(error), true);
    } finally {
      state.selectedFile = null;
      $('file').value = '';
      $('file-name').textContent = '单个文件最大 50 MB';
    }
  }

  async function disconnect() {
    const sessionId = state.sessionId;
    state.sessionId = '';
    state.connected = false;
    if (sessionId) {
      try { await window.miniapp.p2p.disconnect(sessionId); } catch (error) { setStatus(errorText(error), true); }
    }
    $('session-panel').classList.add('hidden');
    $('connect-panel').classList.remove('hidden');
    $('credentials').classList.add('hidden');
    $('messages').replaceChildren();
    $('messages').innerHTML = '<p class="empty">连接成功后，可以在这里收发消息和文件。</p>';
    $('transfer').classList.add('hidden');
    $('send').disabled = true;
    $('file').disabled = true;
    setBusy(false);
    setStatus('会话已断开。');
  }

  function bindEvents() {
    $('create').addEventListener('click', createRoom);
    $('join').addEventListener('click', joinRoom);
    $('send').addEventListener('click', sendMessage);
    $('message').addEventListener('keydown', event => {
      if (event.key !== 'Enter' || event.isComposing || event.keyCode === 229) return;
      event.preventDefault();
      void sendMessage();
    });
    $('disconnect').addEventListener('click', disconnect);
    $('file').addEventListener('change', () => {
      const file = $('file').files && $('file').files[0];
      if (!file) return;
      if (file.size > 50 * 1024 * 1024) {
        setStatus('文件不能超过 50 MB。', true);
        $('file').value = '';
        return;
      }
      state.selectedFile = file;
      $('file-name').textContent = file.name + ' · ' + formatSize(file.size);
      void sendSelectedFile();
    });
    subscribeEvents();
  }

  bindEvents();
})();