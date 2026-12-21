(() => {
  'use strict';
  function createTransferUi({ state, $, showToast, errorText }) {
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
  
    return { clearTransferProgress, renderTransfer };
  }
  window.P2PMessengerTransfers = { createTransferUi };
})();
