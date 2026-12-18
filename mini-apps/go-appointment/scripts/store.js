(() => {
  'use strict';

  const PROFILE_KEY = 'go-appointment.profile.v1';
  const ROOM_PATTERN = /^[a-z0-9]{4}$/;

  function makeId() {
    return crypto.randomUUID();
  }

  function randomNickname() {
    const prefixes = ['清风', '星河', '竹影', '云间', '松间', '山月', '听雨', '白鹭', '弈心', '闲云'];
    const suffixes = ['棋友', '落子', '观棋', '棋客', '小弈', '行者', '知音', '棋士', '过客', '同好'];
    const bytes = crypto.getRandomValues(new Uint8Array(2));
    return prefixes[bytes[0] % prefixes.length] + suffixes[bytes[1] % suffixes.length];
  }

  function randomRoom() {
    const alphabet = 'abcdefghijklmnopqrstuvwxyz0123456789';
    const bytes = crypto.getRandomValues(new Uint8Array(4));
    return Array.from(bytes, value => alphabet[value % alphabet.length]).join('');
  }

  async function loadProfile() {
    let profile = await window.miniapp.storage.get(PROFILE_KEY);
    if (!profile || typeof profile !== 'object' || typeof profile.id !== 'string') {
      profile = { id: makeId(), name: '', groups: [] };
      await saveProfile(profile);
    }
    profile.groups = Array.isArray(profile.groups) ? profile.groups : [];
    // 清除旧版本可能遗留在本地资料中的预约/历史记录；预约数据统一由远程群状态管理。
    let cleaned = false;
    for (const key of ['matches', 'appointments', 'reservations', 'appointmentHistory', 'matchHistory']) {
      if (Object.prototype.hasOwnProperty.call(profile, key)) {
        delete profile[key];
        cleaned = true;
      }
    }
    if (cleaned) await saveProfile(profile);
    return profile;
  }

  async function saveProfile(profile) {
    await window.miniapp.storage.set(PROFILE_KEY, profile);
  }

  function rememberGroup(profile, group) {
    const groups = profile.groups.filter(item => item.roomId !== group.roomId);
    groups.unshift({ roomId: group.roomId, name: group.name, ownerId: group.ownerId });
    profile.groups = groups.slice(0, 50);
    return saveProfile(profile);
  }

  async function forgetGroup(profile, roomId) {
    profile.groups = profile.groups.filter(item => item.roomId !== roomId);
    await saveProfile(profile);
  }

  function validRoom(roomId) {
    return ROOM_PATTERN.test(String(roomId || '').toLowerCase());
  }

  async function readRoom(roomId) {
    if (!validRoom(roomId)) throw new Error('房间号必须是 4 位数字或小写英文字母');
    for (let attempt = 0; attempt < 4; attempt += 1) {
      const result = await window.miniapp.p2p.getRoomState(roomId);
      if (result.deleted || !result.data) throw new Error('约棋群不存在或已解散');
      const data = result.data;
      if (data.schemaVersion !== 1 || !data.group || !Array.isArray(data.group.members) || !Array.isArray(data.group.matches)) {
        throw new Error('约棋群数据格式无效');
      }

      const now = Date.now();
      let changed = false;
      const matches = data.group.matches.filter(match => {
        const when = new Date(String(match.date || '') + 'T' + String(match.time || '')).getTime();
        const active = Number.isFinite(when) && when > now;
        if (!active) changed = true;
        return active;
      });
      if (matches.length !== data.group.matches.length) data.group.matches = matches;

      // 旧版曾把“有人申请”误标为已约；没有 acceptedMemberId 的记录恢复为待确认。
      for (const match of data.group.matches) {
        if (match.status === 'matched' && !match.acceptedMemberId) {
          match.status = 'open';
          changed = true;
        }
        const applicants = (Array.isArray(match.applicants) ? match.applicants : []).map(item => ({
          ...item, status: item.status || 'pending'
        }));
        if (!Array.isArray(match.applicants) || applicants.some((item, index) => item.status !== match.applicants[index]?.status)) {
          match.applicants = applicants;
          changed = true;
        }
      }

      if (!changed) return { version: result.version, group: data.group };
      try {
        await window.miniapp.p2p.putRoomState(roomId, result.version, data);
        return { version: result.version + 1, group: data.group };
      } catch (error) {
        if (!/版本|更新/.test(errorText(error)) || attempt === 3) throw error;
      }
    }
    throw new Error('清理过期预约记录失败，请稍后刷新');
  }

  async function updateRoom(roomId, mutate) {
    for (let attempt = 0; attempt < 4; attempt += 1) {
      const current = await readRoom(roomId);
      const next = JSON.parse(JSON.stringify(current.group));
      const result = mutate(next);
      if (result === false) return current.group;
      try {
        await window.miniapp.p2p.putRoomState(roomId, current.version, { schemaVersion: 1, group: next });
        return next;
      } catch (error) {
        if (!/版本|更新/.test(errorText(error)) || attempt === 3) throw error;
      }
    }
    throw new Error('房间更新失败，请稍后重试');
  }

  function errorText(error) {
    return error && error.message ? error.message : String(error);
  }

  window.AppStore = Object.freeze({
    makeId, randomRoom, randomNickname, loadProfile, saveProfile, rememberGroup, forgetGroup,
    validRoom, readRoom, updateRoom
  });
})();
