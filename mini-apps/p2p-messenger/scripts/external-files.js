(() => {
  'use strict';

  function createExternalFileController({ state, showToast, errorText, sendFile }) {
    let sending = false;
    async function trySend() {
      const file = state.pendingExternalFile;
      if (!file || sending || !state.sessionId || !state.connected || state.busy || state.recordingStartedAt || state.recordingStarting) return;
      if (state.activeTransfer?.direction === 'send'
        && !['completed', 'failed', 'cancelled'].includes(state.activeTransfer.status)) return;
      sending = true;
      try {
        const sent = await sendFile(file);
        if (sent && state.pendingExternalFile === file) {
          state.pendingExternalFile = null;
          showToast('已确认的文件已自动加入发送。');
        }
      } catch (error) {
        showToast('文件自动发送失败：' + errorText(error), true);
      } finally { sending = false; }
    }
    async function receive() {
      if (state.externalFileRequesting || state.pendingExternalFile) return;
      state.externalFileRequesting = true;
      try {
        const result = await window.miniapp.input.request({
          mode: 'file-confirm', title: '发送文件', submitText: '发送', cancelText: '取消'
        });
        const file = result?.files?.[0];
        if (!file) return;
        if (file.size > 100 * 1024 * 1024) {
          showToast('文件不能超过 100 MB。', true);
          return;
        }
        state.pendingExternalFile = file;
        showToast(state.connected ? '已确认，正在自动发送。' : '已确认，连接成功后自动发送。');
        await trySend();
      } catch (error) {
        showToast('读取外部文件失败：' + errorText(error), true);
      } finally { state.externalFileRequesting = false; }
    }
    function bindEvents() {
      window.addEventListener('weiqi-miniapp-external-file', () => { void receive(); });
    }
    function clear() { state.pendingExternalFile = null; }
    return { receive, bindEvents, onReady: trySend, clear };
  }
  window.P2PMessengerExternalFiles = { createExternalFileController };
})();
