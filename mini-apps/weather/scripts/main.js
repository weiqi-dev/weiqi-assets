(() => {
  const $ = id => document.getElementById(id);
  const KEY = 'weather-city-list-v1';
  const state = { favorites: [], current: null, reports: new Map() };

  function node(tag, cls, value) {
    const item = document.createElement(tag);
    if (cls) item.className = cls;
    if (value !== undefined) item.textContent = value;
    return item;
  }
  function status(message, error = false) {
    $('status').textContent = message;
    $('status').classList.toggle('error', error);
  }
  function localizedDescription(record, fallback = '天气情况') {
    if (!record || typeof record !== 'object') return fallback;
    const candidates = [
      record.lang_xx,
      record.lang_zh_cn,
      record.lang_zh,
      record.weatherDesc
    ];
    for (const entries of candidates) {
      const value = Array.isArray(entries) && entries[0] && entries[0].value;
      if (typeof value === 'string' && value.trim()) return value.trim();
    }
    return fallback;
  }
  async function getWeather(city) {
    const url = 'https://wttr.in/' + encodeURIComponent(city) + '?format=j1&lang=zh-cn';
    const response = await window.miniapp.network.fetch(url, {
      'Accept-Language': 'zh-CN,zh;q=0.9'
    });
    if (!response.ok) throw new Error('天气接口请求失败：HTTP ' + response.status);
    const data = JSON.parse(response.text);
    const current = data.current_condition && data.current_condition[0];
    if (!current) throw new Error('天气接口没有返回当前天气。');
    const days = Array.isArray(data.weather) ? data.weather.slice(0, 3) : [];
    return {
      city,
      temp: current.temp_C,
      feels: current.FeelsLikeC,
      description: localizedDescription(current),
      humidity: current.humidity,
      wind: current.windspeedKmph,
      windDirection: current.winddir16Point,
      days: days.map(day => ({
        date: day.date,
        max: day.maxtempC,
        min: day.mintempC,
        description: localizedDescription(day.hourly?.[4], '—'),
        rain: day.hourly?.[4]?.chanceofrain || '0'
      }))
    };
  }
  function renderWeather(report, target = $('weather')) {
    target.replaceChildren();
    target.className = 'weather-result';
    const hero = node('div', 'hero');
    const place = node('div', 'place');
    place.append(node('strong', '', report.city), node('span', '', report.description));
    hero.append(place, node('strong', 'temperature', report.temp + '°'));
    const details = node('div', 'details');
    details.append(
      node('div', 'detail', '体感 ' + report.feels + '°'),
      node('div', 'detail', '湿度 ' + report.humidity + '%'),
      node('div', 'detail', '风 ' + report.windDirection + ' ' + report.wind + ' km/h')
    );
    target.append(hero, details);
    if (report.days.length) {
      target.append(node('h3', 'forecast-title', '未来三天'));
      const forecast = node('div', 'forecast');
      report.days.forEach(day => {
        const card = node('article', 'day');
        card.append(node('strong', '', day.date), node('span', '', day.description),
          node('b', '', day.max + '° / ' + day.min + '°'),
          node('small', '', '降雨概率 ' + day.rain + '%'));
        forecast.append(card);
      });
      target.append(forecast);
    }
  }
  function renderFavorites() {
    const root = $('favorites');
    root.replaceChildren();
    if (!state.favorites.length) {
      root.append(node('p', 'empty', '还没有收藏城市。查询后可以加入常用城市。'));
      return;
    }
    state.favorites.forEach(city => {
      const row = node('div', 'favorite');
      const report = state.reports.get(city);
      const info = node('button', 'favorite-main', city + (report ? '　' + report.temp + '°　' + report.description : ''));
      info.addEventListener('click', () => report ? show(report) : queryCity(city));
      const remove = node('button', 'remove', '移除');
      remove.addEventListener('click', () => removeCity(city));
      row.append(info, remove);
      root.append(row);
    });
  }
  function show(report) {
    state.current = report;
    $('current-title').textContent = report.city + ' 天气';
    $('save-city').disabled = state.favorites.includes(report.city);
    $('save-city').textContent = state.favorites.includes(report.city) ? '已收藏' : '收藏城市';
    renderWeather(report);
  }
  async function queryCity(city) {
    const name = String(city || '').trim();
    if (!name) { status('请输入城市名称。', true); return; }
    $('query').disabled = true;
    status('正在查询 ' + name + '…');
    try {
      const report = await getWeather(name);
      state.reports.set(name, report);
      show(report);
      renderFavorites();
      status('天气已更新。');
    } catch (error) {
      status(error instanceof Error ? error.message : String(error), true);
    } finally {
      $('query').disabled = false;
    }
  }
  async function saveCity() {
    if (!state.current || state.favorites.includes(state.current.city)) return;
    state.favorites.push(state.current.city);
    await window.miniapp.storage.set(KEY, state.favorites);
    renderFavorites();
    show(state.current);
    status('已收藏 ' + state.current.city + '。');
  }
  async function removeCity(city) {
    state.favorites = state.favorites.filter(item => item !== city);
    await window.miniapp.storage.set(KEY, state.favorites);
    renderFavorites();
    if (state.current) show(state.current);
    status('已移除 ' + city + '。');
  }
  async function refreshFavorites() {
    if (!state.favorites.length) { status('常用城市列表为空。'); return; }
    $('refresh').disabled = true;
    status('正在刷新 ' + state.favorites.length + ' 个城市…');
    const results = await Promise.allSettled(state.favorites.map(getWeather));
    results.forEach(result => {
      if (result.status === 'fulfilled') state.reports.set(result.value.city, result.value);
    });
    renderFavorites();
    const failures = results.filter(result => result.status === 'rejected').length;
    status(failures ? '刷新完成，' + failures + ' 个城市查询失败。' : '常用城市天气已全部更新。', failures > 0);
    $('refresh').disabled = false;
  }
  async function init() {
    $('query').addEventListener('click', () => queryCity($('city').value));
    $('city').addEventListener('keydown', event => { if (event.key === 'Enter') queryCity($('city').value); });
    $('save-city').addEventListener('click', saveCity);
    $('refresh').addEventListener('click', refreshFavorites);
    try {
      const saved = await window.miniapp.storage.get(KEY);
      if (Array.isArray(saved)) state.favorites = [...new Set(saved.filter(value => typeof value === 'string' && value.trim()).map(value => value.trim()))];
      renderFavorites();
      if (state.favorites.length) await refreshFavorites();
    } catch (error) {
      status('读取常用城市失败：' + (error instanceof Error ? error.message : String(error)), true);
    }
  }
  init();
})();