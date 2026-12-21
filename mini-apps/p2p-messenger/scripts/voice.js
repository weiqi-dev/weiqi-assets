(() => {
  'use strict';
  function createVoiceController({ state, $, updateAction, renderTransfer, setConnectionLabel, showToast, errorText, formatDuration }) {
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
      if (state.recordingStarting) return;
      if (!state.sessionId || !state.connected) {
        showToast('请先建立点对点连接，再开始录音。', true);
        return;
      }
      if (state.busy) {
        showToast('当前操作尚未完成，请稍后再录音。', true);
        return;
      }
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
    return { cancelVoiceRecording, toggleVoiceRecording };
  }
  window.P2PMessengerVoice = { createVoiceController };
})();
