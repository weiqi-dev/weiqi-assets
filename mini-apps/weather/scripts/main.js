(() => {
  const $ = id => document.getElementById(id);
  const KEY = 'weather-city-list-v1';
  const LAST_KEY = 'weather-last-viewed-city-v1';
  const state = { favorites: [], current: null, reports: new Map(), activeTab: 'favorites' };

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
  function localizedDescription(record) {
    const value = record?.lang_xx?.[0]?.value;
    if (typeof value !== 'string' || !value.trim()) throw new Error('天气接口未返回中文天气描述。');
    return value.trim();
  }
  async function getWeather(city) {
    const url = 'https://wttr.in/' + encodeURIComponent(city) + '?format=j1&lang=zh-cn';
    const response = await window.miniapp.network.fetch(url, { 'Accept-Language': 'zh-CN,zh;q=0.9' });
    if (!response.ok) throw new Error('天气接口请求失败：HTTP ' + response.status);
    const data = JSON.parse(response.text);
    const current = data.current_condition && data.current_condition[0];
    if (!current) throw new Error('天气接口没有返回当前天气。');
    const days = Array.isArray(data.weather) ? data.weather.slice(0, 3) : [];
    return {
      city, temp: current.temp_C, feels: current.FeelsLikeC,
      description: localizedDescription(current), humidity: current.humidity,
      wind: current.windspeedKmph, windDirection: current.winddir16Point,
      days: days.map(day => ({
        date: day.date, max: day.maxtempC, min: day.mintempC,
        description: localizedDescription(day.hourly?.[4]),
        rain: day.hourly?.[4]?.chanceofrain || '0'
      }))
    };
  }
  function renderWeather(report, target) {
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
  function activateTab(tab) {
    state.activeTab = tab;
    document.querySelectorAll('[data-tab]').forEach(button => button.classList.toggle('active', button.dataset.tab === tab));
    $('favorites-view').hidden = tab !== 'favorites';
    $('query-view').hidden = tab !== 'query';
  }
  async function persistFavorites() {
    await window.miniapp.storage.set(KEY, state.favorites);
  }
  async function rememberViewed(city) {
    await window.miniapp.storage.set(LAST_KEY, city);
  }
  async function promoteFavorite(city) {
    if (!state.favorites.includes(city)) return;
    state.favorites = [city, ...state.favorites.filter(item => item !== city)];
    await persistFavorites();
    renderFavorites();
  }
  function renderFavorites() {
    const root = $('favorites');
    root.replaceChildren();
    if (!state.favorites.length) {
      root.append(node('p', 'empty', '还没有自选城市，去查询并添加吧。'));
      return;
    }
    state.favorites.forEach(city => {
      const row = node('div', 'favorite' + (state.current?.city === city ? ' selected' : ''));
      const report = state.reports.get(city);
      const label = city + (report ? '　' + report.temp + '°　' + report.description : '');
      const info = node('button', 'favorite-main', label);
      info.addEventListener('click', () => selectFavorite(city));
      const remove = node('button', 'remove', '移除');
      remove.addEventListener('click', () => removeCity(city));
      row.append(info, remove);
      root.append(row);
    });
  }
  function updateSaveButton() {
    const saved = state.current && state.favorites.includes(state.current.city);
    $('save-city').disabled = !state.current || Boolean(saved);
    $('save-city').textContent = saved ? '已加入自选' : '加入自选';
  }
  async function selectFavorite(city) {
    const report = state.reports.get(city);
    if (report) {
      state.current = report;
      renderWeather(report, $('favorites-weather'));
      await promoteFavorite(city);
      await rememberViewed(city);
      return;
    }
    try {
      const fresh = await getWeather(city);
      state.reports.set(city, fresh);
      state.current = fresh;
      renderWeather(fresh, $('favorites-weather'));
      await promoteFavorite(city);
      await rememberViewed(city);
    } catch (error) {
      status(error instanceof Error ? error.message : String(error), true);
    }
  }
  async function queryCity(city) {
    const name = String(city || '').trim();
    if (!name) { status('请输入城市名称。', true); return; }
    $('query').disabled = true;
    status('正在查询 ' + name + '…');
    try {
      const report = await getWeather(name);
      state.reports.set(name, report);
      state.current = report;
      renderWeather(report, $('query-weather'));
      updateSaveButton();
      if (state.favorites.includes(name)) {
        await promoteFavorite(name);
      }
      await rememberViewed(name);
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
    state.favorites = [state.current.city, ...state.favorites];
    await persistFavorites();
    await rememberViewed(state.current.city);
    renderFavorites();
    updateSaveButton();
  }
  async function removeCity(city) {
    state.favorites = state.favorites.filter(item => item !== city);
    await persistFavorites();
    if (state.current?.city === city) {
      state.current = null;
      $('favorites-weather').replaceChildren(node('p', 'empty', '选择一个自选城市查看天气。'));
      $('favorites-weather').className = 'empty';
    }
    renderFavorites();
    if (state.favorites.length && !state.current) await selectFavorite(state.favorites[0]);
  }
  async function refreshFavorites() {
    if (!state.favorites.length) {
      $('favorites-weather').replaceChildren(node('p', 'empty', '还没有自选城市，去查询并添加吧。'));
      $('favorites-weather').className = 'empty';
      return;
    }
    $('refresh').disabled = true;
    const results = await Promise.allSettled(state.favorites.map(getWeather));
    results.forEach(result => {
      if (result.status === 'fulfilled') state.reports.set(result.value.city, result.value);
    });
    const first = state.favorites.find(city => state.reports.has(city));
    if (first) {
      state.current = state.reports.get(first);
      renderWeather(state.current, $('favorites-weather'));
      await rememberViewed(first);
    } else {
      $('favorites-weather').replaceChildren(node('p', 'empty', '暂时无法获取自选城市天气，请稍后刷新。'));
      $('favorites-weather').className = 'empty';
    }
    renderFavorites();
    $('refresh').disabled = false;
  }
  async function init() {
    document.querySelectorAll('[data-tab]').forEach(button => button.addEventListener('click', () => activateTab(button.dataset.tab)));
    $('query').addEventListener('click', () => queryCity($('city').value));
    $('city').addEventListener('keydown', event => { if (event.key === 'Enter') queryCity($('city').value); });
    $('save-city').addEventListener('click', saveCity);
    $('refresh').addEventListener('click', refreshFavorites);
    try {
      const [saved, lastViewed] = await Promise.all([
        window.miniapp.storage.get(KEY), window.miniapp.storage.get(LAST_KEY)
      ]);
      if (Array.isArray(saved)) state.favorites = [...new Set(saved.filter(value => typeof value === 'string' && value.trim()).map(value => value.trim()))];
      if (typeof lastViewed === 'string' && state.favorites.includes(lastViewed)) {
        state.favorites = [lastViewed, ...state.favorites.filter(city => city !== lastViewed)];
      }
      renderFavorites();
      activateTab('favorites');
      await refreshFavorites();
    } catch (error) {
      $('favorites-weather').replaceChildren(node('p', 'empty', '读取自选城市失败：' + (error instanceof Error ? error.message : String(error))));
      $('favorites-weather').className = 'empty';
    }
  }
  init();
})();
