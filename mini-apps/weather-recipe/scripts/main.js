(() => {
  'use strict';

  const $ = id => document.getElementById(id);
  const CONFIG_KEY = 'weather-recipe-config-v1';
  const CACHE_KEY = 'weather-recipe-cache-v1';
  const FAVORITES_KEY = 'weather-recipe-favorites-v1';
  const CACHE_TTL = 30 * 60 * 1000;

  const state = {
    config: { city: '北京', diet: '' },
    favorites: [],
    current: '',
    currentId: '',
    busy: false
  };

  function node(tag, cls, text) {
    const el = document.createElement(tag);
    if (cls) el.className = cls;
    if (text !== undefined) el.textContent = text;
    return el;
  }

  function clean(value) {
    return typeof value === 'string' ? value.trim() : '';
  }

  function setStatus(message, isError) {
    const el = $('status');
    if (!el) return;
    el.textContent = message || '';
    el.classList.toggle('error', !!isError);
  }

  function showOverlay(id) {
    const el = $(id);
    if (el) el.hidden = false;
  }

  function hideOverlay(id) {
    const el = $(id);
    if (el) el.hidden = true;
  }

  function hash(text) {
    let value = 0;
    const source = clean(text);
    for (let i = 0; i < source.length; i += 1) value = (value * 31 + source.charCodeAt(i)) >>> 0;
    return String(value);
  }

  function fieldValue(text, names) {
    const lines = clean(text).split(/\n/).map(line => line.trim()).filter(Boolean);
    for (const line of lines) {
      const match = line.match(new RegExp('^(?:' + names.join('|') + ')\\s*[：:]\\s*(.+)$'));
      if (match) return clean(match[1]);
    }
    return '';
  }

  function recipeDetail(item) {
    const lines = clean(item.text).split(/\n/).map(line => line.trim()).filter(Boolean);
    const content = [];
    for (const line of lines) {
      if (/^(?:菜名|理由|推荐理由)\s*[：:]/.test(line)) continue;
      const match = line.match(/^(?:食材|用料|材料|做法)\s*[：:]\s*(.+)$/);
      content.push(match ? match[1] : line);
    }
    const summary = content.join(' · ').replace(/\s+/g, ' ').trim();
    return summary.length > 80 ? summary.slice(0, 80).trimEnd() + '…' : summary;
  }

  function timeLabel(timestamp) {
    const d = new Date(timestamp);
    const now = new Date();
    const hm = String(d.getHours()).padStart(2, '0') + ':' + String(d.getMinutes()).padStart(2, '0');
    return d.toDateString() === now.toDateString()
      ? '今天 ' + hm
      : (d.getMonth() + 1) + '月' + d.getDate() + '日 ' + hm;
  }

  async function loadConfig() {
    try {
      const saved = await window.miniapp.storage.get(CONFIG_KEY);
      if (saved && typeof saved === 'object') {
        state.config.city = clean(saved.city).slice(0, 40) || '北京';
        state.config.diet = clean(saved.diet).slice(0, 80);
      }
    } catch (error) {}
    $('city').value = state.config.city;
    $('diet').value = state.config.diet;
  }

  async function saveConfig() {
    state.config.city = clean($('city').value).slice(0, 40) || '北京';
    state.config.diet = clean($('diet').value).slice(0, 80);
    try {
      await window.miniapp.storage.set(CONFIG_KEY, state.config);
    } catch (error) {}
    hideOverlay('settings-overlay');
    setStatus('设置已保存');
  }

  async function loadFavorites() {
    try {
      const saved = await window.miniapp.storage.get(FAVORITES_KEY);
      const items = saved && Array.isArray(saved.items) ? saved.items : [];
      state.favorites = items.filter(item => item && clean(item.text)).slice(0, 50).map(item => ({
        id: clean(item.id) || hash(clean(item.text)),
        text: clean(item.text),
        savedAt: Number(item.savedAt) || Date.now()
      }));
    } catch (error) {}
    renderFavorites();
  }

  async function persistFavorites() {
    try {
      await window.miniapp.storage.set(FAVORITES_KEY, { items: state.favorites });
    } catch (error) {}
  }

  async function saveCache(text) {
    try {
      await window.miniapp.storage.set(CACHE_KEY, { savedAt: Date.now(), text: clean(text) });
    } catch (error) {}
  }

  async function loadCache() {
    try {
      const cached = await window.miniapp.storage.get(CACHE_KEY);
      if (!cached || !clean(cached.text)) return null;
      const savedAt = Number(cached.savedAt);
      const age = Date.now() - savedAt;
      if (!savedAt || age > CACHE_TTL || age < 0) return null;
      return clean(cached.text);
    } catch (error) {
      return null;
    }
  }

  function responseText(result) {
    if (!result) return '';
    if (typeof result === 'string') return result;
    if (typeof result.text === 'string') return result.text;
    if (typeof result.content === 'string') return result.content;
    if (Array.isArray(result.content)) {
      return result.content.map(item => item && typeof item.text === 'string' ? item.text : '').join('\n').trim();
    }
    if (result.data) return responseText(result.data);
    if (result.output) return responseText(result.output);
    return '';
  }

  async function getWeather(city) {
    const url = 'https://wttr.in/' + encodeURIComponent(city) + '?format=j1&lang=zh';
    const response = await window.miniapp.network.fetch(url);
    if (!response || !response.ok) {
      throw new Error('天气接口请求失败：HTTP ' + (response && response.status));
    }
    let data = null;
    try {
      data = JSON.parse(response.text);
    } catch (error) {
      throw new Error('天气数据解析失败');
    }
    const current = data && data.current_condition && data.current_condition[0];
    if (!current) throw new Error('天气接口返回为空');
    const descList = current.lang_zh || current.weatherDesc || [{}];
    const desc = descList[0] && descList[0].value;
    return {
      city,
      weather: clean(desc) || '未知',
      temp: String(current.temp_C === undefined ? '?' : current.temp_C)
    };
  }

  async function requestRecipe(weather) {
    const prompt = [
      '你是一位家常菜厨师。',
      '请根据城市当天的天气、温度和饮食偏好，随机推荐一道简单、易做的一餐。',
      '固定按以下格式输出四行，不要输出JSON或代码块：',
      '菜名：菜名',
      '理由：一句话说明为什么适合这个天气，必须明确提及天气和温度',
      '食材：列出少量主要食材',
      '做法：用一句话概括简单做法'
    ].join('\n');

    const result = await window.miniapp.llm.execute({
      prompt,
      input: {
        city: weather.city,
        currentWeather: weather.weather,
        temperatureC: weather.temp,
        dietPreference: state.config.diet || '无'
      }
    });
    const text = clean(responseText(result));
    if (!text) throw new Error('AI 没有返回食谱内容');
    return text;
  }

  function renderRecipe(text) {
    const root = $('recipe');
    if (!root) return;
    root.replaceChildren();
    const lines = clean(text).split(/\n/).map(line => line.trim()).filter(Boolean);
    let title = lines.shift() || '今日食谱';
    title = title.replace(/^(?:菜名|标题)\s*[：:]\s*/, '').replace(/^#+\s*/, '');
    root.appendChild(node('h2', '', title));
    lines.forEach(line => {
      const match = line.match(/^(理由|食材|做法)\s*[：:]\s*(.+)$/);
      if (!match) {
        root.appendChild(node('p', '', line));
        return;
      }
      const p = node('p', match[1] === '理由' ? 'reason' : '');
      p.appendChild(node('span', 'label', match[1] + '：'));
      p.appendChild(document.createTextNode(match[2]));
      root.appendChild(p);
    });
    const actions = $('recipe-actions');
    if (actions) actions.hidden = false;
    updateFavoriteButton();
  }

  function updateFavoriteButton() {
    const btn = $('favorite-btn');
    if (!btn) return;
    const favorited = state.currentId && state.favorites.some(item => item.id === state.currentId);
    btn.textContent = favorited ? '已收藏' : '收藏';
  }

  function renderFavorites() {
    const list = $('favorites-list');
    if (!list) return;
    list.replaceChildren();
    if (!state.favorites.length) {
      list.appendChild(node('p', 'empty', '还没有收藏的食谱'));
      return;
    }
    state.favorites.forEach(item => {
      const card = node('article', 'favorite-card');
      const title = node('h3', '', fieldValue(item.text, ['菜名', '标题']) || '未命名食谱');
      const detail = node('p', 'favorite-detail', recipeDetail(item));
      const meta = node('time', 'favorite-time', timeLabel(item.savedAt));
      const remove = node('button', 'remove-favorite');
      remove.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 7h16M9 7V5h6v2M6 7l1 13h10l1-13M10 11v5M14 11v5"/></svg>';
      remove.type = 'button';
      remove.title = '删除收藏';
      remove.setAttribute('aria-label', '删除收藏');
      remove.addEventListener('click', event => {
        event.stopPropagation();
        state.favorites = state.favorites.filter(fav => fav.id !== item.id);
        persistFavorites();
        renderFavorites();
        updateFavoriteButton();
      });
      card.addEventListener('click', () => {
        state.current = item.text;
        state.currentId = item.id;
        renderRecipe(item.text);
        hideOverlay('favorites-overlay');
        setStatus('');
      });
      const main = node('div', 'favorite-main');
      main.appendChild(title);
      main.appendChild(detail);
      const foot = node('div', 'favorite-foot');
      foot.appendChild(node('span', 'favorite-tag', '食谱'));
      foot.appendChild(meta);
      main.appendChild(foot);
      card.appendChild(main);
      card.appendChild(remove);
      list.appendChild(card);
    });
  }

  async function toggleFavorite() {
    if (!state.current) return;
    const existing = state.favorites.find(item => item.id === state.currentId);
    if (existing) {
      state.favorites = state.favorites.filter(item => item.id !== state.currentId);
      setStatus('已取消收藏');
    } else {
      state.favorites.unshift({
        id: state.currentId || hash(state.current),
        text: state.current,
        savedAt: Date.now()
      });
      state.favorites = state.favorites.slice(0, 50);
      setStatus('已收藏');
    }
    await persistFavorites();
    renderFavorites();
    updateFavoriteButton();
  }

  async function recommend() {
    if (state.busy) return;
    state.busy = true;
    setStatus('正在获取天气并生成食谱…');
    try {
      const weather = await getWeather(state.config.city);
      const text = await requestRecipe(weather);
      state.current = text;
      state.currentId = hash(text);
      renderRecipe(text);
      await saveCache(text);
      setStatus('');
    } catch (error) {
      setStatus(error && error.message ? error.message : '生成失败，请稍后重试', true);
    } finally {
      state.busy = false;
    }
  }

  function bindEvents() {
    $('settings-btn').addEventListener('click', () => showOverlay('settings-overlay'));
    $('favorites-btn').addEventListener('click', () => {
      renderFavorites();
      showOverlay('favorites-overlay');
    });
    $('save-settings').addEventListener('click', saveConfig);
    $('recommend-btn').addEventListener('click', recommend);
    $('favorite-btn').addEventListener('click', toggleFavorite);
    document.querySelectorAll('[data-close]').forEach(btn => {
      btn.addEventListener('click', () => hideOverlay(btn.getAttribute('data-close')));
    });
    document.querySelectorAll('.overlay').forEach(overlay => {
      overlay.addEventListener('click', event => {
        if (event.target === overlay) hideOverlay(overlay.id);
      });
    });
    document.addEventListener('keydown', event => {
      if (event.key !== 'Escape') return;
      document.querySelectorAll('.overlay').forEach(overlay => hideOverlay(overlay.id));
    });
  }

  async function init() {
    bindEvents();
    await loadConfig();
    await loadFavorites();
    const cached = await loadCache();
    if (cached) {
      state.current = cached;
      state.currentId = hash(cached);
      renderRecipe(cached);
      setStatus('');
      return;
    }
    await recommend();
  }

  init();
})();
