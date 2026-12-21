(() => {
  'use strict';
  const { ROOM_PATTERN, MAX_CACHED_MESSAGES } = window.P2PMessengerShared;
  function createMessageController({ state, $, showToast, errorText, formatSize, formatDuration, saveRoomHistory }) {
    // 宿主 audio.play() 在播放开始时就会 resolve；播放结束由消息自己的时长计时器管理。
    let activeVoicePlayback = null;
    function resetVoicePlayback(playback) {
      if (!playback || activeVoicePlayback !== playback) return;
      if (playback.timer !== null) window.clearTimeout(playback.timer);
      playback.timer = null;
      activeVoicePlayback = null;
      playback.button.disabled = false;
      playback.button.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M8 5.8c0-.8.9-1.3 1.6-.9l9.1 5.4a1 1 0 0 1 0 1.7l-9.1 5.4c-.7.4-1.6-.1-1.6-.9z"/></svg>';
      playback.button.title = '播放语音';
      playback.button.setAttribute('aria-label', '播放语音');
      playback.button.classList.remove('is-playing');
    }
    function scheduleVoiceFinish(playback) {
      if (playback.remainingMs <= 0) {
        resetVoicePlayback(playback);
        return;
      }
      playback.startedAt = Date.now();
      playback.timer = window.setTimeout(() => resetVoicePlayback(playback), playback.remainingMs);
    }
    async function stopActiveVoicePlayback() {
      const previous = activeVoicePlayback;
      if (!previous) return;
      resetVoicePlayback(previous);
      try { await window.miniapp.audio.stop(); }
      catch (error) { showToast('停止上一条语音失败：' + errorText(error), true); }
    }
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
      if (isVoice) item.classList.add('voice-message');
      const hasVoiceDuration = isVoice && Number.isFinite(Number(file.durationMs)) && Number(file.durationMs) > 0;
      const copyValue = file
        ? (isVoice ? (hasVoiceDuration ? '语音消息 · ' + formatDuration(file.durationMs) : '语音消息') : (mine ? '文件 · ' : '收到文件 · ') + file.name) + (isVoice ? '' : ' · ' + formatSize(file.size))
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
        if (activeVoicePlayback?.button && item.contains(activeVoicePlayback.button)) {
          void stopActiveVoicePlayback();
        }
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
      if (isVoice && file.audioRecordId) {
        const voicePlay = document.createElement('button');
        voicePlay.type = 'button';
        voicePlay.className = 'message-action voice-play-button';
        const durationMs = Number(file.durationMs);
        const renderVoiceIcon = (playing, paused) => {
          voicePlay.innerHTML = playing && !paused
            ? '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7 5h4v14H7zM14 5h4v14h-4z"/></svg>'
            : '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M8 5.8c0-.8.9-1.3 1.6-.9l9.1 5.4a1 1 0 0 1 0 1.7l-9.1 5.4c-.7.4-1.6-.1-1.6-.9z"/></svg>';
          voicePlay.title = playing ? (paused ? '继续播放' : '暂停播放') : '播放语音';
          voicePlay.setAttribute('aria-label', voicePlay.title);
          voicePlay.classList.toggle('is-playing', playing && !paused);
        };
        renderVoiceIcon(false, false);
        voicePlay.addEventListener('click', async () => {
          const active = activeVoicePlayback;
          if (active?.button === voicePlay) {
            if (!active.paused) {
              try {
                await window.miniapp.audio.pause();
                if (activeVoicePlayback !== active) return;
                if (active.timer !== null) window.clearTimeout(active.timer);
                active.timer = null;
                active.remainingMs = Math.max(0, active.remainingMs - (Date.now() - active.startedAt));
                active.paused = true;
                renderVoiceIcon(true, true);
              } catch (error) { showToast('暂停播放失败：' + errorText(error), true); }
            } else {
              try {
                await window.miniapp.audio.resume();
                if (activeVoicePlayback !== active) return;
                active.paused = false;
                renderVoiceIcon(true, false);
                scheduleVoiceFinish(active);
              } catch (error) { showToast('继续播放失败：' + errorText(error), true); }
            }
            return;
          }

          await stopActiveVoicePlayback();
          const playback = {
            button: voicePlay,
            timer: null,
            startedAt: 0,
            remainingMs: Number.isFinite(durationMs) && durationMs > 0 ? durationMs : 0,
            paused: false,
          };
          activeVoicePlayback = playback;
          voicePlay.disabled = true;
          renderVoiceIcon(true, false);
          try {
            await window.miniapp.audio.play(file.audioRecordId);
            if (activeVoicePlayback !== playback) return;
            voicePlay.disabled = false;
            // 新消息均携带 durationMs；旧历史若缺失时长，则保留手动暂停/继续，
            // 但不伪造结束时间，避免播放尚未结束就错误复位图标。
            if (playback.remainingMs > 0) scheduleVoiceFinish(playback);
          } catch (error) {
            if (activeVoicePlayback === playback) resetVoicePlayback(playback);
            showToast('语音播放失败：' + errorText(error), true);
          }
        });
        actions.append(voicePlay);
      }
      if (file && (file.audioRecordId || (!mine && (file.saved === true || file.fileId)))) {
        const fileAction = document.createElement('button');
        fileAction.type = 'button';
        fileAction.className = 'message-action ' + (file.audioRecordId ? 'open-audio-file' : file.fileId ? 'save-as-file' : 'open-received-file');
        fileAction.title = file.audioRecordId ? (file.saved ? '打开文件 / 另存为' : '打开语音文件') : file.fileId ? (file.saved ? '另存为' : '下载文件') : '打开文件';
        fileAction.setAttribute('aria-label', fileAction.title);
        fileAction.innerHTML = file.audioRecordId
          ? '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M14 3h7v7"/><path d="m21 3-10 10"/><path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6"/></svg>'
          : file.fileId
          ? '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3v12m-5-5 5 5 5-5"/><path d="M5 17v3h14v-3"/></svg>'
          : '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M14 3h7v7"/><path d="m21 3-10 10"/><path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6"/></svg>';
        fileAction.addEventListener('click', async () => {
          fileAction.disabled = true;
          try {
            if (file.audioRecordId) {
              await window.miniapp.audio.open(file.audioRecordId, file.name);
              showToast('已开始处理语音文件。');
            } else if (file.fileId) {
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
      const sizeLabel = file ? (hasVoiceDuration ? formatDuration(file.durationMs) : formatSize(file.size)) : Array.from(copyValue).length + ' 字';
      meta.textContent = timeLabel + ' · ' + sizeLabel;
      const footer = document.createElement('div');
      footer.className = 'message-footer';
      footer.append(meta, actions);
      bubble.append(footer);
      line.append(bubble);
      const content = document.createElement('div');
      content.className = 'message-content';
      content.append(line);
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
    return { addMessage };
  }
  window.P2PMessengerMessages = { createMessageController };
})();
