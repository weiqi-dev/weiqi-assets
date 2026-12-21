(() => {
  'use strict';
  const { ROOM_HISTORY_KEY_PREFIX, MAX_CACHED_MESSAGES } = window.P2PMessengerShared;
  function createHistoryController({ state, $, addMessage, showToast, roomPattern }) {
    function roomHistoryKey(roomId) { return ROOM_HISTORY_KEY_PREFIX + roomId; }
  
    async function saveRoomHistory() {
      const roomId = state.historyRoom || state.roomId;
      if (!roomPattern.test(roomId)) return;
      const records = state.historyRecords.slice(-MAX_CACHED_MESSAGES);
      state.historyWrite = state.historyWrite.catch(() => {}).then(() =>
        window.miniapp.storage.set(roomHistoryKey(roomId), records)
      );
      try { await state.historyWrite; } catch { showToast('聊天记录缓存失败。', true); }
    }
  
    async function restoreRoomHistory(roomId) {
      if (!roomPattern.test(roomId) || state.historyRoom === roomId) return;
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
          placeholder.textContent = '暂无聊天记录，发送一条消息开始聊天吧。';
          $('messages').append(placeholder);
        }
      } catch {
        showToast('读取本房间聊天记录失败。', true);
      }
    }
    return { saveRoomHistory, restoreRoomHistory };
  }
  window.P2PMessengerHistory = { createHistoryController };
})();
