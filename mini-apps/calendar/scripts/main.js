(() => {
  const $ = id => document.getElementById(id);
  const HOLIDAY_URL = 'https://raw.githubusercontent.com/lanceliao/china-holiday-calender/master/holidayAPI.json';
  const today = new Date();
  const state = { year: today.getFullYear(), month: today.getMonth() + 1, holidays: null, selected: isoDate(today.getFullYear(), today.getMonth() + 1, today.getDate()) };
  const core = window.CalendarCore;

  function el(tag, cls, value) {
    const item = document.createElement(tag);
    if (cls) item.className = cls;
    if (value !== undefined) item.textContent = value;
    return item;
  }
  function isoDate(year, month, day) {
    return String(year).padStart(4, '0') + '-' + String(month).padStart(2, '0') + '-' + String(day).padStart(2, '0');
  }
  function formatHolidayDate(value, includeYear = true) {
    const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(value || ''));
    if (!match) return value || '';
    const [, year, month, day] = match;
    return (includeYear ? year + '年' : '') + Number(month) + '月' + Number(day) + '日';
  }
  function formatHolidayRange(start, end) {
    if (!start) return '';
    if (!end || start === end) return formatHolidayDate(start);
    const startYear = String(start).slice(0, 4);
    const endYear = String(end).slice(0, 4);
    return formatHolidayDate(start) + ' 至 ' + formatHolidayDate(end, startYear !== endYear);
  }
  function formatGenerated(value, timezone) {
    const match = /^(\d{4})(\d{2})(\d{2})T(\d{2})(\d{2})(\d{2})Z$/.exec(String(value || ''));
    if (!match) return value || '';
    const [, year, month, day, hour, minute, second] = match;
    const date = new Date(Date.UTC(Number(year), Number(month) - 1, Number(day), Number(hour), Number(minute), Number(second)));
    try {
      return new Intl.DateTimeFormat('zh-CN', {
        timeZone: timezone || 'Asia/Shanghai',
        year: 'numeric', month: '2-digit', day: '2-digit',
        hour: '2-digit', minute: '2-digit', hour12: false
      }).format(date);
    } catch {
      return year + '年' + Number(month) + '月' + Number(day) + '日 ' + hour + ':' + minute;
    }
  }
  function setStatus(message, error = false) {
    $('holiday-status').textContent = message;
    $('holiday-status').classList.toggle('error', error);
  }
  function holidayInfo(iso) {
    const years = state.holidays?.Years;
    if (!years) return { covered: false, name: '', kind: '' };
    let result = { covered: Object.prototype.hasOwnProperty.call(years, iso.slice(0, 4)), name: '', kind: '' };
    let holidayName = '';
    let workName = '';
    for (const list of Object.values(years)) {
      if (!Array.isArray(list)) continue;
      for (const item of list) {
        if (item.StartDate <= iso && item.EndDate >= iso) holidayName = item.Name || '节假日';
        if (Array.isArray(item.CompDays) && item.CompDays.includes(iso)) workName = item.Name || '调休';
      }
    }
    if (workName) return { ...result, name: workName, kind: 'work' };
    if (holidayName) return { ...result, name: holidayName, kind: 'holiday' };
    return result;
  }
  function renderMonth() {
    $('year').value = state.year;
    $('month').value = String(state.month);
    const calendar = core.monthCalendar({ year: state.year, month: state.month });
    const grid = $('days');
    grid.replaceChildren();
    for (let i = 1; i < calendar.firstWeekday; i++) grid.append(el('span', 'blank'));
    calendar.days.forEach((day, index) => {
      const date = day.solar;
      const dayNumber = index + 1;
      const holiday = holidayInfo(date);
      const weekday = new Date(Date.UTC(state.year, state.month - 1, dayNumber)).getUTCDay();
      const button = el('button', 'date-cell', '');
      if (weekday === 0 || weekday === 6) button.classList.add('is-weekend');
      if (holiday.kind === 'holiday') button.classList.add('is-holiday');
      if (holiday.kind === 'work') button.classList.add('is-workday');
      if (state.selected === date) button.classList.add('selected');
      button.append(el('span', 'solar-day', String(dayNumber)));
      button.append(el('span', 'lunar-day', day.festival || day.westernFestival || day.term || day.day));
      if (holiday.kind === 'holiday') button.append(el('span', 'cell-mark', '休'));
      else if (holiday.kind === 'work') button.append(el('span', 'cell-mark', '班'));
      button.addEventListener('click', () => selectDate(date));
      grid.append(button);
    });
    $('holiday-year').textContent = state.year + '年';
    renderHolidayList();
    if (state.selected && state.selected.slice(0, 7) === isoDate(state.year, state.month, 1).slice(0, 7)) selectDate(state.selected);
    else selectDate(isoDate(state.year, state.month, 1));
  }
  function selectDate(iso) {
    state.selected = iso;
    document.querySelectorAll('.date-cell').forEach(button => button.classList.remove('selected'));
    const index = Number(iso.slice(8, 10)) - 1;
    const target = $('days').querySelectorAll('.date-cell')[index];
    if (target) target.classList.add('selected');
    const lunar = core.toLunar({ date: iso }).days[0];
    const info = holidayInfo(iso);
    const [year, month, day] = iso.split('-').map(Number);
    const weekday = ['日','一','二','三','四','五','六'][new Date(Date.UTC(year, month - 1, day)).getUTCDay()];
    $('detail-title').textContent = year + '年' + month + '月' + day + '日';
    $('detail-badge').textContent = info.kind === 'holiday' ? '法定放假' : info.kind === 'work' ? '调休上班' : !info.covered ? '数据未覆盖' : (new Date(Date.UTC(year, month - 1, day)).getUTCDay() % 6 === 0 ? '周末休息' : '工作日');
    const root = $('detail');
    root.replaceChildren();
    const lines = [
      ['星期', '星期' + weekday],
      ['农历', lunar.lunarText],
      ['节气', lunar.solarTerm || '—'],
      ['传统节日', lunar.festival || '—'],
      ['西方节日', lunar.westernFestival || '—'],
      ['休假安排', info.kind === 'holiday' ? info.name + ' · 放假' : info.kind === 'work' ? info.name + ' · 调休上班' : info.covered ? '无特殊安排' : '该年份暂无节假日数据']
    ];
    lines.forEach(([label, value]) => {
      const row = el('div', 'detail-row');
      row.append(el('span', 'detail-label', label), el('strong', 'detail-value', value));
      root.append(row);
    });
    if (!info.covered) setStatus('节假日数据暂未覆盖 ' + year + ' 年；农历和节气仍可正常查询。', true);
    else setStatus('节假日数据已加载 · ' + state.holidays.Name + ' · ' + formatGenerated(state.holidays.Generated, state.holidays.Timezone));
  }
  function renderHolidayList() {
    const root = $('holidays');
    root.replaceChildren();
    const entries = state.holidays?.Years?.[String(state.year)];
    if (!Array.isArray(entries)) {
      root.append(el('p', 'empty', '暂无 ' + state.year + ' 年的公开节假日数据。'));
      return;
    }
    if (!entries.length) {
      root.append(el('p', 'empty', '该年度暂未公布假期安排。'));
      return;
    }
    entries.forEach(item => {
      const card = el('article', 'holiday-item');
      const heading = el('div', 'holiday-heading');
      heading.append(el('strong', '', item.Name || '节假日'), el('span', 'holiday-duration', item.Duration ? item.Duration + '天' : '假期'));
      const dates = el('p', 'holiday-dates', formatHolidayRange(item.StartDate, item.EndDate));
      card.append(heading, dates);
      if (Array.isArray(item.CompDays) && item.CompDays.length) {
        card.append(el('p', 'comp-days', '调休上班：' + item.CompDays.map(date => formatHolidayDate(date)).join('、')));
      } else {
        card.append(el('p', 'comp-days muted', '无额外调休上班日'));
      }
      if (item.Memo) card.append(el('p', 'holiday-memo', item.Memo));
      if (item.URL && /^https?:\/\//i.test(item.URL)) {
        const link = el('a', 'notice-link', '查看放假通知');
        link.href = item.URL; link.target = '_blank'; link.rel = 'noopener noreferrer';
        card.append(link);
      }
      root.append(card);
    });
  }
  function changeMonth(delta) {
    const date = new Date(Date.UTC(state.year, state.month - 1 + delta, 1));
    state.year = date.getUTCFullYear();
    state.month = date.getUTCMonth() + 1;
    renderMonth();
  }
  async function loadHolidays() {
    setStatus('正在获取中国法定节假日和调休安排…');
    try {
      const response = await window.miniapp.network.fetch(HOLIDAY_URL + '?_=' + Date.now());
      if (!response.ok) throw new Error('节假日数据请求失败：HTTP ' + response.status);
      const data = JSON.parse(response.text);
      if (!data || !data.Years || typeof data.Years !== 'object') throw new Error('节假日数据格式不正确。');
      state.holidays = data;
      renderMonth();
      setStatus('节假日数据已更新 · ' + (data.Generated ? formatGenerated(data.Generated, data.Timezone) : data.Name || '公开数据源'));
    } catch (error) {
      state.holidays = null;
      renderMonth();
      setStatus('节假日数据获取失败：' + (error instanceof Error ? error.message : String(error)) + '。农历与节气仍可查询。', true);
    }
  }

  $('previous').addEventListener('click', () => changeMonth(-1));
  $('next').addEventListener('click', () => changeMonth(1));
  $('refresh').addEventListener('click', () => loadHolidays());
  $('year').addEventListener('change', () => {
    const value = Number($('year').value);
    if (!Number.isInteger(value) || value < 1901 || value > 2100) {
      $('year').value = state.year;
      return;
    }
    state.year = value; renderMonth();
  });
  $('month').addEventListener('change', () => {
    state.month = Number($('month').value); renderMonth();
  });
  renderMonth();
  loadHolidays();
})();