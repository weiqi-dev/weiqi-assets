/**
 * 万年历小程序纯计算核心。
 * 依赖先加载的 calendar-data.js（LUNAR_TABLE / SOLAR_TERM_TABLE）。
 * 不联网、不读取运行时时钟；法定假期 JSON 由页面网络层注入。
 */
/** 基准：1900-01-31 为农历 1900 年正月初一（公开历法事实，见 README） */


/** 24 节气中文名，按年内出现顺序；与事实表每行 24 个 MMDD 一一对应 */
var TERM_NAMES = ["小寒", "大寒", "立春", "雨水", "惊蛰", "春分", "清明", "谷雨", "立夏", "小满", "芒种", "夏至", "小暑", "大暑", "立秋", "处暑", "白露", "秋分", "寒露", "霜降", "立冬", "小雪", "大雪", "冬至"];

/**
 * 传统节日业务约定（民俗，非天文事实）：农历月日 -> 节日名。
 * 逐条明说、可争议可改，来源与核验方式见同目录 README.md。
 * 除夕单独处理：取该腊月最后一天（廿九或三十），不写死「三十」。
 * 闰月不参与节日：约定只认非闰月的固定月日。
 */
var FESTIVAL_RULES = [
  { month: 1,  day: 1,  name: '春节' },
  { month: 1,  day: 15, name: '元宵' },
  { month: 5,  day: 5,  name: '端午' },
  { month: 7,  day: 7,  name: '七夕' },
  { month: 7,  day: 15, name: '中元' },
  { month: 8,  day: 15, name: '中秋' },
  { month: 9,  day: 9,  name: '重阳' },
  { month: 12, day: 8,  name: '腊八' }
];

/** 求某年 24 节气的 {name, solar} 列表；年份无事实数据时抛错，不猜测 */
function termsOfYear(y) {
  for (var i = 0; i < SOLAR_TERM_TABLE.length; i++) {
    if (SOLAR_TERM_TABLE[i][0] === y) {
      var parts = SOLAR_TERM_TABLE[i][1].split(',');
      var out = [];
      for (var k = 0; k < parts.length; k++) {
        out.push({
          name: TERM_NAMES[k],
          solar: y + '-' + parts[k].slice(0, 2) + '-' + parts[k].slice(2, 4)
        });
      }
      return out;
    }
  }
  throw new Error('年份 ' + y + ' 不在节气事实表范围（1901-2100）内');
}

/**
 * 公历 YYYY-MM-DD 落在哪个节气上；无则 null。
 * 节气事实表只覆盖 1901-2100（HKO 逐年表范围），而农历换算支持 1900-01-31 起；
 * 1900 年不在表内时返回 null，不让 toLunar 因缺少节气数据而整体失败。
 * 独立调用 solarTerms({year}) 遇到表外年份仍明确报错（那是显式查询，不静默）。
 */
function termOn(solar) {
  var y = Number(solar.slice(0, 4));
  if (y < 1901 || y > 2100) return null;
  var list = termsOfYear(y);
  for (var i = 0; i < list.length; i++) if (list[i].solar === solar) return list[i].name;
  return null;
}

/** 该农历月的天数：从朔闰表 monthList 里按 month/isLeap 找 */
function lunarMonthDays(y, month, isLeap) {
  for (var i = 0; i < LUNAR_TABLE.length; i++) {
    if (LUNAR_TABLE[i][0] === y) {
      var ms = monthList(LUNAR_TABLE[i]);
      for (var k = 0; k < ms.length; k++) {
        if (ms[k].month === month && ms[k].isLeap === isLeap) return ms[k].days;
      }
      return null;
    }
  }
  return null;
}

/**
 * 常见西方节日：固定日期 + 按星期计算的节日。
 * 仅用于日历提示，不代表当地法定假日；日期按公历计算。
 */
function nthWeekdayOfMonth(year, month, weekday, nth) {
  var first = new Date(Date.UTC(year, month - 1, 1)).getUTCDay();
  return 1 + ((weekday - first + 7) % 7) + (nth - 1) * 7;
}

function easterSunday(year) {
  // Gregorian computus (Meeus/Jones/Butcher).
  var a = year % 19, b = Math.floor(year / 100), c = year % 100;
  var d = Math.floor(b / 4), e = b % 4, f = Math.floor((b + 8) / 25);
  var g = Math.floor((b - f + 1) / 3), h = (19 * a + b - d - g + 15) % 30;
  var i = Math.floor(c / 4), k = c % 4, l = (32 + 2 * e + 2 * i - h - k) % 7;
  var m = Math.floor((a + 11 * h + 22 * l) / 451);
  var month = Math.floor((h + l - 7 * m + 114) / 31);
  var day = ((h + l - 7 * m + 114) % 31) + 1;
  return String(year) + '-' + pad2(month) + '-' + pad2(day);
}

function westernFestivalOn(iso) {
  var year = Number(iso.slice(0, 4));
  var month = Number(iso.slice(5, 7));
  var day = Number(iso.slice(8, 10));
  var fixed = {
    '01-01': '新年',
    '02-14': '情人节',
    '03-17': '圣帕特里克节',
    '04-01': '愚人节',
    '10-31': '万圣节',
    '12-24': '平安夜',
    '12-25': '圣诞节'
  };
  var key = iso.slice(5);
  if (fixed[key]) return fixed[key];
  if (month === 3 && iso === easterSunday(year)) return '复活节';
  if (month === 5 && day === nthWeekdayOfMonth(year, 5, 0, 2)) return '母亲节';
  if (month === 6 && day === nthWeekdayOfMonth(year, 6, 0, 3)) return '父亲节';
  if (month === 11 && day === nthWeekdayOfMonth(year, 11, 4, 4)) return '感恩节';
  return null;
}

/** 当天传统节日；无则 null。除夕 = 腊月最后一天（该腊月无三十时以廿九为除夕） */
function festivalOn(l) {
  if (l.isLeap) return null;
  if (l.month === 12) {
    var md = lunarMonthDays(l.year, 12, false);
    if (md !== null && l.day === md) return '除夕';
  }
  for (var i = 0; i < FESTIVAL_RULES.length; i++) {
    var r = FESTIVAL_RULES[i];
    if (l.month === r.month && l.day === r.day) return r.name;
  }
  return null;
}

var BASE_UTC = Date.UTC(1900, 0, 31);
var DAY_MS = 86400000;

function pad2(n) { return (n < 10 ? '0' : '') + n; }

/** 严格解析 YYYY-MM-DD；用 UTC 回显比对，拒绝 2026-02-30 这类被静默归一化的日期 */
function parseDate(s) {
  if (typeof s !== 'string') throw new Error('日期必须是 YYYY-MM-DD 字符串');
  var m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s);
  if (!m) throw new Error('日期格式必须是 YYYY-MM-DD：' + s);
  var y = Number(m[1]), mo = Number(m[2]), d = Number(m[3]);
  if (mo < 1 || mo > 12 || d < 1 || d > 31) throw new Error('日期超出范围：' + s);
  var t = Date.UTC(y, mo - 1, d);
  var back = new Date(t);
  if (back.getUTCFullYear() !== y || back.getUTCMonth() !== mo - 1 || back.getUTCDate() !== d) {
    throw new Error('不存在的日期：' + s);
  }
  return { y: y, m: mo, d: d, t: t };
}

function isoOf(t) {
  var dt = new Date(t);
  return String(dt.getUTCFullYear()) + '-' + pad2(dt.getUTCMonth() + 1) + '-' + pad2(dt.getUTCDate());
}

/** 该农历年总天数：12 个月各 29/30 天，加闰月天数。全部由表行推导，无外部常数 */
function yearDays(row) {
  var sum = 0;
  for (var i = 0; i < 12; i++) sum += row[2].charAt(i) === '1' ? 30 : 29;
  if (row[1] > 0) sum += row[3] ? 30 : 29;
  return sum;
}

/** 年内月份序列：正月..腊月，闰月插在同名月之后 */
function monthList(row) {
  var arr = [];
  var leap = row[1];
  for (var m = 1; m <= 12; m++) {
    arr.push({ month: m, isLeap: false, days: row[2].charAt(m - 1) === '1' ? 30 : 29 });
    if (m === leap) arr.push({ month: m, isLeap: true, days: row[3] ? 30 : 29 });
  }
  return arr;
}

var MONTH_CN = ['正月','二月','三月','四月','五月','六月','七月','八月','九月','十月','冬月','腊月'];
var DAY_CN_NUM = ['','一','二','三','四','五','六','七','八','九','十'];

function dayText(d) {
  if (d === 10) return '初十';
  if (d === 20) return '二十';
  if (d === 30) return '三十';
  if (d < 10) return '初' + DAY_CN_NUM[d];
  if (d < 20) return '十' + DAY_CN_NUM[d - 10];
  if (d < 30) return '廿' + DAY_CN_NUM[d - 20];
  return String(d);
}

/** 公历某日 → 农历年月日。offset 逐层扣减年天数、月天数，定位到具体月日 */
function solarToLunar(y, m, d) {
  var target = Date.UTC(y, m - 1, d);
  var offset = Math.round((target - BASE_UTC) / DAY_MS);
  if (offset < 0) throw new Error('日期早于支持范围起点 1900-01-31');
  var i = 0;
  while (i < LUNAR_TABLE.length) {
    var yd = yearDays(LUNAR_TABLE[i]);
    if (offset < yd) break;
    offset -= yd;
    i++;
  }
  if (i >= LUNAR_TABLE.length) throw new Error('日期超出数据表范围（1900-01-31 起，至 2100 农历年末）');
  var row = LUNAR_TABLE[i];
  var months = monthList(row);
  var k = 0;
  while (k < months.length) {
    if (offset < months[k].days) break;
    offset -= months[k].days;
    k++;
  }
  var hit = months[k];
  return {
    year: row[0], month: hit.month, day: offset + 1, isLeap: hit.isLeap,
    text: (hit.isLeap ? '闰' : '') + MONTH_CN[hit.month - 1] + dayText(offset + 1)
  };
}

/**
 * 对外的唯一方法。
 *   { date: '2026-11-17' }              单日（等价于 from=to）
 *   { from: '2026-11-17', to: '2026-11-19' }  日期范围
 *   { year: 2026, month: 11, day: 17 }  数字形式单日
 * 一律返回 { from, to, count, days[] }，单日即 count=1 的数组，形状稳定。
 * 范围长度不设人为上限：逐日次数由起止日期差推导，超长输出由宿主既有输出体积约束回喂。
 */
function toLunar(spec) {
  if (!spec || typeof spec !== 'object') throw new Error('参数必须是对象');
  var fromStr, toStr;
  if (typeof spec.date === 'string') {
    fromStr = spec.date; toStr = spec.date;
  } else if (spec.year !== undefined && spec.month !== undefined && spec.day !== undefined) {
    fromStr = String(spec.year) + '-' + pad2(spec.month) + '-' + pad2(spec.day);
    toStr = fromStr;
  } else if (typeof spec.from === 'string' && typeof spec.to === 'string') {
    fromStr = spec.from; toStr = spec.to;
  } else {
    throw new Error('需要 {date} 或 {year,month,day} 或 {from,to}');
  }
  var a = parseDate(fromStr), b = parseDate(toStr);
  var span = Math.round((b.t - a.t) / DAY_MS);
  if (span < 0) throw new Error('起始日期不能晚于结束日期');
  var days = [];
  for (var k = 0; k <= span; k++) {
    var t = a.t + k * DAY_MS;
    var dt = new Date(t);
    var iso = isoOf(t);
    var l = solarToLunar(dt.getUTCFullYear(), dt.getUTCMonth() + 1, dt.getUTCDate());
    days.push({
      solar: iso,
      lunar: { year: l.year, month: l.month, day: l.day, isLeap: l.isLeap },
      lunarText: l.text,
      solarTerm: termOn(iso),
      festival: festivalOn(l),
      westernFestival: westernFestivalOn(iso)
    });
  }
  return { from: fromStr, to: toStr, count: days.length, days: days };
}

/**
 * 月历紧凑视图：一次给出生成一张公历月表所需的全部历法信息。
 *   { year: 2027, month: 2 }
 * 返回 { year, month, daysInMonth, firstWeekday, monthSpan, days }。
 *
 * 字段取舍（每个字段都对应配方的一个明确用途，不设压缩技巧、不丢事实）：
 * - days[].solar     → 表格里的公历日
 * - days[].day       → 表格里的纯农历日名（dayText()，本来就无月份字眼）
 * - days[].term      → 表格里的节气名；仅当日有节气时存在
 * - days[].festival  → 表格里的传统节日名；仅当日有节日时存在
 * - monthSpan[]      → 表格外说明「本月跨哪些农历月、有无闰月」
 * - firstWeekday     → 月首在周一..周日的排布（1..7，ISO 周一起算）
 * - daysInMonth      → 该月天数，由 Date.UTC 推导，不写死月份天数表
 * 不输出 lunar{} 结构化字段、lunarText、solarTerms 全年列表：配方不再自行判定，
 * 这些是内部中间量。省略 null 字段是为了让观察不被重复的空值占满；上限来自
 * 宿主 CONTEXT_LIMITS.maxCharsPerMessage，由 ToolLoop 统一裁剪，此处不设阈值。
 */
function monthCalendar(spec) {
  if (!spec || typeof spec !== 'object') throw new Error('参数必须是对象');
  var y = spec.year, m = spec.month;
  if (!Number.isInteger(y) || !Number.isInteger(m) || m < 1 || m > 12) {
    throw new Error('需要整数 {year, month}，month 取 1-12');
  }
  // 下月第 0 天 = 本月最后一天；Date.UTC 自带闰年规则，不需要月份天数常量表。
  var daysInMonth = new Date(Date.UTC(y, m, 0)).getUTCDate();
  // getUTCDay(): 0=周日..6=周六；换成周一起算的 1..7。
  var wd = new Date(Date.UTC(y, m - 1, 1)).getUTCDay();
  var firstWeekday = wd === 0 ? 7 : wd;

  var fromStr = String(y) + '-' + pad2(m) + '-01';
  var toStr = String(y) + '-' + pad2(m) + '-' + pad2(daysInMonth);
  var r = toLunar({ from: fromStr, to: toStr });

  var days = [];
  var monthSpan = [];
  for (var i = 0; i < r.days.length; i++) {
    var d = r.days[i];
    var item = { solar: d.solar, day: dayText(d.lunar.day) };
    if (d.lunar.isLeap) item.day = '闰' + item.day;
    if (d.solarTerm !== null) item.term = d.solarTerm;
    if (d.festival !== null) item.festival = d.festival;
    if (d.westernFestival !== null) item.westernFestival = d.westernFestival;
    days.push(item);

    // 农历月切换处记一段；同一农历月连续只记首日与末日。
    var key = d.lunar.year + '/' + d.lunar.month + '/' + (d.lunar.isLeap ? 1 : 0);
    var last = monthSpan.length > 0 ? monthSpan[monthSpan.length - 1] : null;
    if (last === null || last.key !== key) {
      monthSpan.push({
        key: key,
        lunarYear: d.lunar.year,
        lunarMonth: d.lunar.month,
        isLeap: d.lunar.isLeap,
        from: d.solar,
        to: d.solar
      });
    } else {
      last.to = d.solar;
    }
  }
  // key 是内部拼接用的比较键，不进对外结果。
  for (var j = 0; j < monthSpan.length; j++) delete monthSpan[j].key;

  return {
    year: y,
    month: m,
    daysInMonth: daysInMonth,
    firstWeekday: firstWeekday,
    monthSpan: monthSpan,
    days: days
  };
}


/** 带圈数字：公历日 1..31 → Unicode 带圈数字（历史月历配方明文列出的标识，非拟合常数） */
var CIRCLED_DAY = ['①','②','③','④','⑤','⑥','⑦','⑧','⑨','⑩',
  '⑪','⑫','⑬','⑭','⑮','⑯','⑰','⑱','⑲','⑳',
  '㉑','㉒','㉓','㉔','㉕','㉖','㉗','㉘','㉙','㉚','㉛'];

/** 某 ISO 日期是否落在指定公历年月（纯字符串比较，不读时钟） */
function inMonth(iso, y, m) {
  return iso.slice(0, 4) === String(y) && Number(iso.slice(5, 7)) === m;
}

/** 逐日枚举 [from,to]（含首尾）回调 ISO 日期；UTC 纯换算，不读运行时时钟 */
function eachDay(from, to, fn) {
  var a = parseDate(from), b = parseDate(to);
  var span = Math.round((b.t - a.t) / DAY_MS);
  if (span < 0) throw new Error('节假日区间起始晚于结束：' + from + '..' + to);
  for (var k = 0; k <= span; k++) fn(isoOf(a.t + k * DAY_MS));
}

/**
 * 从节假日 JSON 收集本月两类日期标记。
 * 口径（明说，见 README）：每条假期 StartDate..EndDate 连休区间内每一天＝法定放假日；
 * CompDays 每一天＝调休上班日；两者同日时补班优先。遍历 Years 下所有年份，按「日期是否
 * 落在本月」筛选，不假定假期一定归在同年键下。Years 缺失/结构不合法即抛错，
 * 由 workflow 结构化失败回灌，绝不编造法定假。
 */
function holidayMarks(holidays, y, m) {
  if (!holidays || typeof holidays !== 'object' || !holidays.Years
      || typeof holidays.Years !== 'object') {
    throw new Error('节假日数据缺失或结构不合法（需要 Years 对象）');
  }
  var off = {}, comp = {};
  var yearKeys = Object.keys(holidays.Years);
  for (var i = 0; i < yearKeys.length; i++) {
    var arr = holidays.Years[yearKeys[i]];
    if (!Array.isArray(arr)) continue;
    for (var j = 0; j < arr.length; j++) {
      var h = arr[j];
      if (!h || typeof h !== 'object') continue;
      if (typeof h.StartDate === 'string' && typeof h.EndDate === 'string') {
        eachDay(h.StartDate, h.EndDate, function (iso) {
          if (inMonth(iso, y, m)) off[iso] = true;
        });
      }
      if (Array.isArray(h.CompDays)) {
        for (var k = 0; k < h.CompDays.length; k++) {
          var d = h.CompDays[k];
          if (typeof d === 'string' && inMonth(d, y, m)) comp[d] = true;
        }
      }
    }
  }
  for (var key in comp) {
    if (Object.prototype.hasOwnProperty.call(comp, key)) delete off[key];
  }
  return { off: off, comp: comp };
}

/**
 * 单元格文本：公历日 + 一个内容。
 * 标记约定（出处见 README）：法定放假日用带圈数字 ①..㉛（历史月历配方 v12 明文列出的标识，
 * 且带圈数字不是 markdown 语法字符，能穿过宿主 display 的 cell() 转义）；
 * 补班日与其余日子都是普通数字 —— v12 靠「其余日子加粗」区分，但宿主 cell() 会把
 * '*' 转成 '&#42;'，加粗在旁路里不可表达，故不写「班」字、不新造标记，
 * 调休上班日改由表格外说明（buildLegend）逐日列出，信息不丢。
 * 内容优先级：农历传统节日 > 西方节日 > 节气 > 农历日名，只取一个。
 */
function cellText(dayNum, cd, marks) {
  var num = marks.off[cd.solar] ? CIRCLED_DAY[dayNum - 1] : String(dayNum);
  var content = cd.festival || cd.westernFestival || cd.term || cd.day;
  return num + ' ' + content;
}

var WEEK_KEYS = ['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'];

function weekRow(cells) {
  var row = {};
  for (var i = 0; i < 7; i++) row[WEEK_KEYS[i]] = cells[i];
  return row;
}

/** 整月排成周网格：月首按 firstWeekday 补空格，尾周补齐 7 列 */
function buildWeeks(cal, marks) {
  var cells = [], weeks = [];
  for (var i = 1; i < cal.firstWeekday; i++) cells.push('');
  for (var d = 0; d < cal.days.length; d++) {
    cells.push(cellText(d + 1, cal.days[d], marks));
    if (cells.length === 7) { weeks.push(weekRow(cells)); cells = []; }
  }
  if (cells.length > 0) {
    while (cells.length < 7) cells.push('');
    weeks.push(weekRow(cells));
  }
  return weeks;
}

/** 表格外动态说明：每行一条纯文本（宿主按 list 渲染，不进模型上下文） */
function buildLegend(cal, marks, holidays) {
  var lines = [];
  lines.push('公历 ' + cal.year + ' 年 ' + cal.month + ' 月，共 ' + cal.daysInMonth + ' 天');

  var spans = [];
  for (var i = 0; i < cal.monthSpan.length; i++) {
    var s = cal.monthSpan[i];
    spans.push((s.isLeap ? '闰' : '') + '农历 ' + s.lunarYear + ' 年 ' + s.lunarMonth
      + ' 月（' + s.from.slice(5) + '—' + s.to.slice(5) + '）');
  }
  lines.push('本月农历月段：' + spans.join('；'));

  var terms = [], fests = [], westernFests = [];
  for (var j = 0; j < cal.days.length; j++) {
    var cd = cal.days[j];
    if (cd.term) terms.push(cd.term + '（' + cd.solar.slice(5) + '）');
    if (cd.festival) fests.push(cd.festival + '（' + cd.solar.slice(5) + '）');
    if (cd.westernFestival) westernFests.push(cd.westernFestival + '（' + cd.solar.slice(5) + '）');
  }
  lines.push('本月节气：' + (terms.length ? terms.join('、') : '无'));
  lines.push('本月传统节日：' + (fests.length ? fests.join('、') : '无'));
  lines.push('本月西方节日：' + (westernFests.length ? westernFests.join('、') : '无'));

  function short(list) {
    var out = [];
    for (var k = 0; k < list.length; k++) out.push(list[k].slice(5));
    return out.length ? out.join('、') : '无';
  }
  lines.push('本月法定放假日：' + short(Object.keys(marks.off).sort()));
  lines.push('本月调休上班日：' + short(Object.keys(marks.comp).sort()));
  lines.push('数据来源：历法＝插件内置朔闰与节气事实表（HKO 1901-2100）；法定假＝'
    + (holidays.Name || '中国节假日 JSON'));

  var out = [];
  for (var n = 0; n < lines.length; n++) out.push({ text: lines[n] });
  return out;
}

/**
 * 日历月表算子：一次算完「历法 + 法定假 + 排版」，产出宿主可直接渲染的结构。
 * 入参 {year, month, holidays}；出参 {weeks, legend}：
 *   weeks[]  每项 {mon..sun} 七个纯文本单元格（display 的 table 模式）
 *   legend[] 每项 {text} 一行说明（display 的 list 模式）
 * 两段都由宿主 effects 旁路交付，模型不接触任何业务数据。
 */
function buildMonth(spec) {
  if (!spec || typeof spec !== 'object') throw new Error('参数必须是对象');
  var y = spec.year, m = spec.month;
  if (!Number.isInteger(y) || !Number.isInteger(m) || m < 1 || m > 12) {
    throw new Error('需要整数 {year, month}，month 取 1-12');
  }
  var cal = monthCalendar({ year: y, month: m });
  var marks = holidayMarks(spec.holidays, y, m);
  return { weeks: buildWeeks(cal, marks), legend: buildLegend(cal, marks, spec.holidays) };
}

/** workflow-operator 扩展点入口：宿主以 call({method,args}) 调用，只认 buildMonth */
function call(input) {
  if (!input || typeof input.method !== 'string') throw new Error('缺少 method');
  if (!Array.isArray(input.args) || input.args.length !== 1) throw new Error('args 必须是含一个参数对象的数组');
  if (input.method === 'buildMonth') return buildMonth(input.args[0]);
  throw new Error('不支持的方法：' + input.method);
}


// Mini-app adapter: expose the existing deterministic calendar calculations.
window.CalendarCore = { monthCalendar, holidayMarks, buildMonth, toLunar };
