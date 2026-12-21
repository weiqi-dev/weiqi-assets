const $ = id => document.getElementById(id);
export const STORAGE_KEY = 'p2p-messenger.last-room';
export const LAST_JOINED_ROOM_KEY = 'p2p-messenger.last-joined-room';
export const ROOM_HISTORY_KEY_PREFIX = 'p2p-messenger.history.';
export const MAX_CACHED_MESSAGES = 500;
export const ROOM_PATTERN = /^[a-z0-9]{4}$/;
const STORAGE_KEY = 'p2p-messenger.last-room';
const LAST_JOINED_ROOM_KEY = 'p2p-messenger.last-joined-room';
const ROOM_HISTORY_KEY_PREFIX = 'p2p-messenger.history.';
const MAX_CACHED_MESSAGES = 500;
const ROOM_PATTERN = /^[a-z0-9]{4}$/;
const state = {
  sessionId: '', roomId: '', connected: false, busy: false,
  selectedFile: null, unsubscribe: null, messages: new Map(), roomReady: false,
  historyRoom: '', historyRecords: [], historyWrite: Promise.resolve(),
  busyOperation: 0, transferHideTimer: null, activeTransfer: null, terminalTransferIds: new Set(), pendingFile: null,
  recordingStartedAt: 0, recordingStarting: false, recordingTimer: null,
  lastSystemNotice: '', lastSystemNoticeAt: 0
};
let toastTimer = null;

export function setStatus(message, error = false) {
  $('status').textContent = message;
  $('status').classList.toggle('error', error);
}

export function setConnectionLabel(message, error = false) {
  const title = $('connection-state');
  if (!title) return;
  title.textContent = message;
  title.classList.toggle('error', error);
  title.classList.toggle('connected', !error && message === '已建立点对点连接');
}

export function showToast(message, error = false) {
  const toast = $('toast');
  toast.textContent = message;
  toast.classList.toggle('error', error);
  toast.classList.remove('hidden');
  if (toastTimer) window.clearTimeout(toastTimer);
  toastTimer = window.setTimeout(() => toast.classList.add('hidden'), 2600);
}

export function normalizeRoom(value) {
  return String(value || '').toLowerCase().replace(/[^a-z0-9]/g, '').slice(0, 4);
}

export function randomRoom() {
  const alphabet = 'abcdefghijklmnopqrstuvwxyz0123456789';
  const bytes = new Uint8Array(4);
  crypto.getRandomValues(bytes);
  return Array.from(bytes, value => alphabet[value % alphabet.length]).join('');
}

export function formatDuration(milliseconds) {
  const seconds = Math.max(0, Math.floor(milliseconds / 1000));
  return Math.floor(seconds / 60) + ':' + String(seconds % 60).padStart(2, '0');
}

export function formatSize(bytes) {
  return bytes < 1024 * 1024 ? Math.max(1, Math.round(bytes / 1024)) + ' KB' : (bytes / 1024 / 1024).toFixed(1) + ' MB';
}

export function errorText(error) { return error && error.message ? error.message : String(error); }

export { $ };
