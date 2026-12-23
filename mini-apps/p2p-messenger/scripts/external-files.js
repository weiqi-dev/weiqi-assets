(() => {
  'use strict';

  function createExternalFileController({ state, $, formatSize, showToast, setStatus, errorText, sendFile }) {
    function render() {
      const file = state.pendingExternalFile;
      const panel = $('external-file');
      panel.classList.toggle('hidden', !file);
      $('external-file-name').textContent = file ? `${file.name} · ${formatSize(file.size)}` : '';
      $('send-external-file').disabled = !state.connected || state.busy
        || !!state.activeTransfer && !['completed', 'failed', 'cancelled'].includes(state.activeTransfer.status);
    }

    async function receive() {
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
        render();
        showToast(state.sessionId ? '文件已准备好，确认后发送。' : '文件已准备好，请先进入房间。');
        if (!state.sessionId) setStatus('外部文件已准备好；进入房间后可确认发送。');
      } catch (error) {
        showToast('读取外部文件失败：' + errorText(error), true);
      } finally {
        state.externalFileRequesting = false;
      }
    }

    function bindEvents() {
      $('send-external-file').addEventListener('click', () => { void sendFile(state.pendingExternalFile); });
      $('cancel-external-file').addEventListener('click', () => {
        state.pendingExternalFile = null;
        render();
        showToast('已取消待发送文件。');
      });
      window.addEventListener('weiqi-miniapp-external-file', () => { void receive(); });
    }

    function clear() {
      state.pendingExternalFile = null;
      render();
    }

    return { render, receive, bindEvents, clear };
  }

  window.P2PMessengerExternalFiles = { createExternalFileController };
})();
