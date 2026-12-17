(() => {
  'use strict';

  const $ = id => document.getElementById(id);
  const CONFIG_KEY = 'weather-recipe-config-v1';
  const CACHE_KEY = 'weather-recipe-cache-v1';
  const FAVORITES_KEY = 'weather-recipe-favorites-v1';
  const CACHE_TTL = 30 * 60 * 1000;

  const RECIPE_POOLS = {
    proteins: ['鸡蛋', '豆腐', '虾仁', '鱼片', '鸡胸肉', '瘦猪肉', '牛肉', '粉丝', '玉米', '毛豆', '花生', '火腿', '皮蛋', '蛤蜊', '鱿鱼'],
    vegetables: ['冬瓜', '丝瓜', '番茄', '白菜', '西兰花', '蘑菇', '茄子', '莴笋', '黄瓜', '苦瓜', '南瓜', '胡萝卜', '莲藕', '菠菜', '生菜', '豆角', '土豆', '青椒', '洋葱', '萝卜', '山药', '芦笋', '芹菜', '空心菜'],
    methods: ['清蒸', '快炒', '凉拌', '炖煮', '焖烧', '白灼', '煎烤', '做汤', '蒸拌', '爆炒', '卤煮', '烩制'],
    flavors: ['清淡', '鲜甜', '微酸', '咸鲜', '酱香', '蒜香', '黑椒', '香辣', '咖喱', '葱香', '五香', '麻酱'],
    textures: ['汤汁多一些', '少油干香', '软烂入味', '脆嫩爽口', '浓稠下饭', '清爽不腻', '一口锅完成', '适合配米饭'],
    accents: ['撒少量白芝麻', '点缀香菜', '加几粒枸杞', '淋少许香醋', '放少量蒜末', '加一点柠檬汁', '撒少量胡椒', '放几片紫菜', '加少量坚果碎', '淋少许香油']
  };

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

  function randomInt(max) {
    const crypto = window.crypto || window.msCrypto;
    if (crypto && typeof crypto.getRandomValues === 'function') {
      const values = new Uint32Array(1);
      crypto.getRandomValues(values);
      return values[0] % max;
    }
    return Math.floor(Math.random() * max);
  }

  function pickMany(pool, count) {
    const items = pool.slice();
    const picked = [];
    const total = Math.min(count, items.length);
    for (let i = 0; i < total; i += 1) {
      picked.push(items.splice(randomInt(items.length), 1)[0]);
    }
    return picked;
  }

  function buildRandomConstraints() {
    const proteins = pickMany(RECIPE_POOLS.proteins, 2);
    const vegetables = pickMany(RECIPE_POOLS.vegetables, 3);
    const methods = pickMany(RECIPE_POOLS.methods, 2);
    const flavors = pickMany(RECIPE_POOLS.flavors, 2);
    const texture = pickMany(RECIPE_POOLS.textures, 1)[0];
    const accent = pickMany(RECIPE_POOLS.accents, 1)[0];
    return {
      seed: String(randomInt(900000) + 100000),
      proteins,
      vegetables,
      methods,
      flavors,
      texture,
      accent
    };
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
    return summary.length > 150 ? summary.slice(0, 150).trimEnd() + '…' : summary;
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

  async function requestRecipe(weather, constraints) {
    const prompt = [
      '你是一位擅长家常菜和应季饮食的专业厨师。请结合天气、温度和用户饮食偏好，设计一道真正可以照着完成的家常菜。',
      '必须遵守随机食材与做法约束，但可以合理补充常见辅料和调味料；若饮食偏好冲突，以用户偏好为先。',
      '主食材候选：' + constraints.proteins.join('、'),
      '蔬菜候选：' + constraints.vegetables.join('、'),
      '做法候选：' + constraints.methods.join('、'),
      '口味候选：' + constraints.flavors.join('、'),
      '口感要求：' + constraints.texture,
      '点缀要求：' + constraints.accent,
      '内容要求：',
      '1. 不要为了简短而省略关键内容，给出完整、可操作的食谱，全文建议 500 至 800 个中文字符。',
      '2. 食材列出具体用量，按 2 人份估算；调味料单独列出用量。用量要合理，不要只写食材名称。',
      '3. 写清楚烹饪前的处理和准备工作，例如清洗、切配、腌制及需要提前浸泡的食材。',
      '4. 烹饪步骤写 4 至 6 步，每步单独一行，说明先后顺序、火候、时间和关键判断标准；不要把全部步骤压缩成一句话。',
      '5. 补充 1 至 3 条实用小贴士，例如替代食材、避免翻车的要点或搭配建议。',
      '6. 推荐理由要结合当前城市天气和温度，解释这道菜为何适合当下，不要泛泛而谈。',
      '7. 不要编造营养数据，不要给医疗建议；涉及生肉、海鲜、蛋类时，确保提示充分加热。',
      '严格按以下纯文本结构输出，不要输出 JSON 或 Markdown 代码块：',
      '第一行：菜名',
      '推荐理由：具体说明天气与菜品的联系',
      '食材用量：逐项列出食材和用量',
      '调味料：逐项列出调味料和用量',
      '准备工作：说明清洗、切配、腌制等准备',
      '烹饪步骤：',
      '步骤1：具体操作、火候和时间',
      '步骤2：具体操作、火候和时间',
      '继续列出步骤，直到完成',
      '烹饪小贴士：列出实用提示'
    ].join('\n');

    const result = await window.miniapp.llm.execute({
      prompt,
      input: {
        city: weather.city,
        currentWeather: weather.weather,
        temperatureC: weather.temp,
        dietPreference: state.config.diet || '无',
        randomSeed: constraints.seed,
        randomConstraints: constraints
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

    let currentSection = null;
    let sectionBody = null;
    const sectionNames = /^(推荐理由|理由|食材用量|食材|用料|材料|调味料|准备工作|烹饪步骤|做法|烹饪小贴士|小贴士)\s*[：:]?\s*(.*)$/;
    const startSection = (name, firstLine) => {
      const section = node('section', 'recipe-section');
      section.appendChild(node('h3', '', name));
      sectionBody = node('div', 'recipe-section-body');
      section.appendChild(sectionBody);
      root.appendChild(section);
      currentSection = name;
      if (firstLine) appendRecipeLine(firstLine);
    };
    const appendRecipeLine = line => {
      if (!sectionBody) {
        startSection('食谱说明', line);
        return;
      }
      const step = line.match(/^(步骤\s*\d+)[：:]\s*(.*)$/);
      const item = node(step ? 'div' : 'p', step ? 'recipe-step' : 'recipe-line');
      if (step) {
        item.appendChild(node('strong', 'step-label', step[1]));
        item.appendChild(document.createTextNode(step[2]));
      } else {
        const pair = line.match(/^([^：:]{1,16})[：:]\s*(.+)$/);
        if (pair && /^(?:主料|配料|用量|时间|火候)$/.test(pair[1])) {
          item.appendChild(node('strong', 'inline-label', pair[1] + '：'));
          item.appendChild(document.createTextNode(pair[2]));
        } else {
          item.textContent = line;
        }
      }
      sectionBody.appendChild(item);
    };

    lines.forEach(line => {
      const match = line.match(sectionNames);
      if (match) {
        const name = match[1] === '理由' ? '推荐理由'
          : (match[1] === '食材' || match[1] === '用料' || match[1] === '材料') ? '食材用量'
          : (match[1] === '做法') ? '烹饪步骤'
          : (match[1] === '小贴士') ? '烹饪小贴士' : match[1];
        startSection(name, match[2]);
      } else {
        appendRecipeLine(line);
      }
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
      const constraints = buildRandomConstraints();
      const text = await requestRecipe(weather, constraints);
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
