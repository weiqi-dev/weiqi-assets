(() => {
  'use strict';

  const $ = id => document.getElementById(id);
  const state = { recording: false, startedAt: 0, timer: null, records: [] };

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

  function updateTimer() {
    $('duration').textContent = formatDuration(Date.now() - state.startedAt);
  }

  function updateControls() {
    $('record').disabled = state.recording;
    $('record').classList.toggle('recording', state.recording);
    $('record').querySelector('b').textContent = state.recording ? '正在录音' : '开始录音';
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
      name.textContent = record.name || '录音';
      const meta = document.createElement('div');
      meta.className = 'record-meta';
      meta.textContent = formatDate(record.createdAt) + ' · ' + formatDuration(record.durationMs) + ' · ' + formatSize(record.size);
      main.append(name, meta);

      const actions = document.createElement('div');
      actions.className = 'record-actions';
      const play = document.createElement('button');
      play.className = 'play';
      play.type = 'button';
      play.textContent = '播放';
      play.addEventListener('click', async () => {
        try {
          await window.miniapp.audio.play(record.id);
          setStatus('正在播放录音');
        } catch (error) {
          setStatus(error && error.message ? error.message : '打开播放器失败', true);
        }
      });
      const rename = document.createElement('button');
      rename.className = 'rename';
      rename.type = 'button';
      rename.textContent = '改名';
      rename.addEventListener('click', () => {
        if (main.querySelector('.record-editor')) return;
        const editor = document.createElement('div');
        editor.className = 'record-editor';
        const input = document.createElement('input');
        input.className = 'record-name-input';
        input.type = 'text';
        input.maxLength = 100;
        input.value = record.name || '录音';
        input.setAttribute('aria-label', '录音名称');
        const save = document.createElement('button');
        save.type = 'button';
        save.textContent = '保存';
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
        const cancel = document.createElement('button');
        cancel.type = 'button';
        cancel.textContent = '取消';
        cancel.addEventListener('click', () => editor.remove());
        editor.append(input, save, cancel);
        main.append(editor);
      });
      const rename = document.createElement('button');
      rename.className = 'rename';
      rename.type = 'button';
      rename.textContent = '改名';
      rename.addEventListener('click', () => {
        if (main.querySelector('.record-editor')) return;
        const editor = document.createElement('div');
        editor.className = 'record-editor';
        const input = document.createElement('input');
        input.className = 'record-name-input';
        input.type = 'text';
        input.maxLength = 100;
        input.value = record.name || '录音';
        input.setAttribute('aria-label', '录音名称');
        const save = document.createElement('button');
        save.type = 'button';
        save.textContent = '保存';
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
        const cancel = document.createElement('button');
        cancel.type = 'button';
        cancel.textContent = '取消';
        cancel.addEventListener('click', () => editor.remove());
        editor.append(input, save, cancel);
        main.append(editor);
      });
      const remove = document.createElement('button');
      remove.className = 'delete';
      remove.type = 'button';
      remove.textContent = '删除';
      remove.addEventListener('click', async () => {
        try {
          await window.miniapp.audio.delete(record.id);
          await loadHistory();
          setStatus('录音已删除');
        } catch (error) {
          setStatus(error && error.message ? error.message : '删除失败', true);
        }
      });
      actions.append(play, rename, remove);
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
