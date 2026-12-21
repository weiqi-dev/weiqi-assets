(() => {
  'use strict';

  const $ = id => document.getElementById(id);
  const ICONS = {
    mic: '<path d="M12 2a3 3 0 0 0-3 3v7a3 3 0 0 0 6 0V5a3 3 0 0 0-3-3Z"/><path d="M19 10v2a7 7 0 0 1-14 0v-2M12 19v3m-4 0h8"/>',
    stop: '<rect x="6" y="6" width="12" height="12" rx="2"/>',
    check: '<path d="m5 12 4 4L19 6"/>',
    x: '<path d="m18 6-12 12M6 6l12 12"/>',
    play: '<path d="m8 5 12 7-12 7V5Z"/>',
    pause: '<path d="M8 5v14M16 5v14"/>',
    download: '<path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><path d="m7 10 5 5 5-5M12 15V3"/>',
    edit: '<path d="M12 20h9"/><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L8 18l-4 1 1-4Z"/>',
    trash: '<path d="M3 6h18M8 6V4h8v2m3 0-1 14H6L5 6m4 4v6m6-6v6"/>'
  };

  function setIcon(button, name, label) {
    button.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false">' + ICONS[name] + '</svg>';
    button.setAttribute('aria-label', label);
    button.title = label;
  }

  function createIconButton(className, name, label) {
    const button = document.createElement('button');
    button.className = className;
    button.type = 'button';
    setIcon(button, name, label);
    return button;
  }

  const state = {
    recording: false, startedAt: 0, timer: null, records: [],
    playingId: null, playing: false, playButton: null,
    playbackTimer: null, playbackStartedAt: 0, playbackRemainingMs: 0
  };

  function clearPlaybackTimer() {
    if (state.playbackTimer !== null) window.clearTimeout(state.playbackTimer);
    state.playbackTimer = null;
  }

  function resetPlayback() {
    clearPlaybackTimer();
    if (state.playButton) {
      setIcon(state.playButton, 'play', '播放');
      state.playButton.setAttribute('aria-pressed', 'false');
    }
    state.playButton = null;
    state.playingId = null;
    state.playing = false;
    state.playbackStartedAt = 0;
    state.playbackRemainingMs = 0;
  }

  function updatePlaybackButton(button, playing) {
    state.playButton = button;
    state.playing = playing;
    setIcon(button, playing ? 'pause' : 'play', playing ? '暂停' : '播放');
    button.setAttribute('aria-pressed', playing ? 'true' : 'false');
  }

  function schedulePlaybackEnd(durationMs) {
    clearPlaybackTimer();
    state.playbackRemainingMs = Math.max(0, durationMs);
    state.playbackStartedAt = Date.now();
    state.playbackTimer = window.setTimeout(() => {
      resetPlayback();
      setStatus('录音播放结束');
    }, state.playbackRemainingMs);
  }

  function setStatus(message, error = false) {
    $('status').textContent = message;
    $('status').classList.toggle('error', error);
  }

  function formatDuration(ms) {
    const seconds = Math.max(0, Math.floor(ms / 1000));
    return String(Math.floor(seconds / 60)).padStart(2, '0') + ':' + String(seconds % 60).padStart(2, '0');
  }

  function formatSize(bytes) {
    return bytes < 1024 * 1024 ? (bytes / 1024).toFixed(0) + ' KB' : (bytes / 1024 / 1024).toFixed(1) + ' MB';
  }

  function formatDate(timestamp) {
    return new Date(timestamp).toLocaleString();
  }

  function displayRecordName(name) {
    if (!name) return '录音';
    return /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(name)
      ? name.slice(0, 6)
      : name;
  }

  function updateTimer() {
    $('duration').textContent = formatDuration(Date.now() - state.startedAt);
  }

  function updateControls() {
    $('record').disabled = state.recording;
    $('record').classList.toggle('recording', state.recording);
    setIcon($('record'), 'mic', state.recording ? '正在录音' : '开始录音');
    $('stop').disabled = !state.recording;
    $('cancel').disabled = !state.recording;
  }

  async function startRecording() {
    if (state.recording) return;
    try {
      const result = await window.miniapp.audio.record.start();
      state.recording = true;
      state.startedAt = result.startedAt;
      updateControls();
      updateTimer();
      state.timer = window.setInterval(updateTimer, 250);
      setStatus('正在录音，请对着麦克风说话');
    } catch (error) {
      setStatus(error && error.message ? error.message : '无法开始录音', true);
    }
  }

  async function stopRecording() {
    if (!state.recording) return;
    try {
      await window.miniapp.audio.record.stop();
      state.recording = false;
      window.clearInterval(state.timer);
      state.timer = null;
      $('duration').textContent = '00:00';
      updateControls();
      await loadHistory();
      setStatus('录音已保存');
    } catch (error) {
      setStatus(error && error.message ? error.message : '录音保存失败', true);
      state.recording = false;
      window.clearInterval(state.timer);
      updateControls();
    }
  }

  async function cancelRecording() {
    if (!state.recording) return;
    try {
      await window.miniapp.audio.record.cancel();
      state.recording = false;
      window.clearInterval(state.timer);
      state.timer = null;
      $('duration').textContent = '00:00';
      updateControls();
      setStatus('已取消，本次录音未保存');
    } catch (error) {
      setStatus(error && error.message ? error.message : '取消录音失败', true);
    }
  }

  function renderHistory() {
    const root = $('records');
    root.replaceChildren();
    $('count').textContent = state.records.length + ' 条';
    if (!state.records.length) {
      const empty = document.createElement('p');
      empty.className = 'empty';
      empty.textContent = '还没有录音，按下上方按钮开始吧。';
      root.append(empty);
      return;
    }
    state.records.forEach(record => {
      const item = document.createElement('article');
      item.className = 'record-item';
      const main = document.createElement('div');
      main.className = 'record-main';
      const name = document.createElement('div');
      name.className = 'record-name';
      name.textContent = displayRecordName(record.name);
      const meta = document.createElement('div');
      meta.className = 'record-meta';
      const date = document.createElement('span');
      date.className = 'record-date';
      date.textContent = formatDate(record.createdAt);
      const duration = document.createElement('span');
      duration.className = 'record-duration';
      duration.textContent = '时长 ' + formatDuration(record.durationMs);
      const size = document.createElement('span');
      size.className = 'record-size';
      size.textContent = '大小 ' + formatSize(record.size);
      meta.append(date, duration, size);
      main.append(name, meta);

      const actions = document.createElement('div');
      actions.className = 'record-actions';
      const play = createIconButton('play', 'play', '播放');
      play.setAttribute('aria-pressed', 'false');
      play.addEventListener('click', async () => {
        try {
          if (state.playingId === record.id && state.playing) {
            await window.miniapp.audio.pause();
            state.playbackRemainingMs = Math.max(
              0, state.playbackRemainingMs - (Date.now() - state.playbackStartedAt)
            );
            clearPlaybackTimer();
            updatePlaybackButton(play, false);
            setStatus('已暂停播放');
            return;
          }
          if (state.playingId === record.id && !state.playing) {
            await window.miniapp.audio.resume();
            updatePlaybackButton(play, true);
            schedulePlaybackEnd(state.playbackRemainingMs);
            setStatus('正在播放录音');
            return;
          }
          if (state.playingId) await window.miniapp.audio.stop();
          resetPlayback();
          await window.miniapp.audio.play(record.id);
          state.playingId = record.id;
          updatePlaybackButton(play, true);
          schedulePlaybackEnd(record.durationMs);
          setStatus('正在播放录音');
        } catch (error) {
          resetPlayback();
          setStatus(error && error.message ? error.message : '播放录音失败', true);
        }
      });
      const download = createIconButton('download', 'download', '下载');
      download.addEventListener('click', async () => {
        try {
          await window.miniapp.audio.download(record.id);
          setStatus('已开始下载，请查看设备的下载列表');
        } catch (error) {
          setStatus(error && error.message ? error.message : '下载失败', true);
        }
      });
      const rename = createIconButton('rename', 'edit', '改名');
      rename.addEventListener('click', () => {
        if (main.querySelector('.record-editor')) return;
        const editor = document.createElement('div');
        editor.className = 'record-editor';
        const input = document.createElement('input');
        input.className = 'record-name-input';
        input.type = 'text';
        input.maxLength = 100;
        input.value = displayRecordName(record.name);
        input.setAttribute('aria-label', '录音名称');
        const save = createIconButton('editor-save', 'check', '保存');
        save.addEventListener('click', async () => {
          const nextName = input.value.trim();
          if (!nextName) { setStatus('录音名称不能为空', true); return; }
          try {
            await window.miniapp.audio.rename(record.id, nextName);
            await loadHistory();
            setStatus('录音名称已更新');
          } catch (error) {
            setStatus(error && error.message ? error.message : '修改名称失败', true);
          }
        });
        const cancel = createIconButton('editor-cancel', 'x', '取消');
        cancel.addEventListener('click', () => editor.remove());
        editor.append(input, save, cancel);
        main.append(editor);
      });
      const remove = createIconButton('delete', 'trash', '删除');
      remove.addEventListener('click', async () => {
        try {
          if (state.playingId === record.id) {
            await window.miniapp.audio.stop();
            resetPlayback();
          }
          await window.miniapp.audio.delete(record.id);
          await loadHistory();
          setStatus('录音已删除');
        } catch (error) {
          setStatus(error && error.message ? error.message : '删除失败', true);
        }
      });
      actions.append(play, download, rename, remove);
      item.append(main, actions);
      root.append(item);
    });
  }

  async function loadHistory() {
    try {
      state.records = await window.miniapp.audio.list();
      renderHistory();
    } catch (error) {
      setStatus(error && error.message ? error.message : '读取录音历史失败', true);
    }
  }

  function bindEvents() {
    $('record').addEventListener('click', startRecording);
    $('stop').addEventListener('click', stopRecording);
    $('cancel').addEventListener('click', cancelRecording);
  }

  async function init() {
    bindEvents();
    updateControls();
    await loadHistory();
  }

  init();
})();
