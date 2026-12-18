/* 农历、节气、节日。纯本地计算，不联网。为兼容 iOS 12 只用 ES2015 语法。 */
(function (root) {
  'use strict';

  // 1900–2100 农历数据：低 4 位 = 闰月月份；bit4–15 = 1–12 月大小；bit16 = 闰月大小
  var INFO = [
    0x04bd8,0x04ae0,0x0a570,0x054d5,0x0d260,0x0d950,0x16554,0x056a0,0x09ad0,0x055d2,
    0x04ae0,0x0a5b6,0x0a4d0,0x0d250,0x1d255,0x0b540,0x0d6a0,0x0ada2,0x095b0,0x14977,
    0x04970,0x0a4b0,0x0b4b5,0x06a50,0x06d40,0x1ab54,0x02b60,0x09570,0x052f2,0x04970,
    0x06566,0x0d4a0,0x0ea50,0x16a95,0x05ad0,0x02b60,0x186e3,0x092e0,0x1c8d7,0x0c950,
    0x0d4a0,0x1d8a6,0x0b550,0x056a0,0x1a5b4,0x025d0,0x092d0,0x0d2b2,0x0a950,0x0b557,
    0x06ca0,0x0b550,0x15355,0x04da0,0x0a5b0,0x14573,0x052b0,0x0a9a8,0x0e950,0x06aa0,
    0x0aea6,0x0ab50,0x04b60,0x0aae4,0x0a570,0x05260,0x0f263,0x0d950,0x05b57,0x056a0,
    0x096d0,0x04dd5,0x04ad0,0x0a4d0,0x0d4d4,0x0d250,0x0d558,0x0b540,0x0b6a0,0x195a6,
    0x095b0,0x049b0,0x0a974,0x0a4b0,0x0b27a,0x06a50,0x06d40,0x0af46,0x0ab60,0x09570,
    0x04af5,0x04970,0x064b0,0x074a3,0x0ea50,0x06b58,0x05ac0,0x0ab60,0x096d5,0x092e0,
    0x0c960,0x0d954,0x0d4a0,0x0da50,0x07552,0x056a0,0x0abb7,0x025d0,0x092d0,0x0cab5,
    0x0a950,0x0b4a0,0x0baa4,0x0ad50,0x055d9,0x04ba0,0x0a5b0,0x15176,0x052b0,0x0a930,
    0x07954,0x06aa0,0x0ad50,0x05b52,0x04b60,0x0a6e6,0x0a4e0,0x0d260,0x0ea65,0x0d530,
    0x05aa0,0x076a3,0x096d0,0x04afb,0x04ad0,0x0a4d0,0x1d0b6,0x0d250,0x0d520,0x0dd45,
    0x0b5a0,0x056d0,0x055b2,0x049b0,0x0a577,0x0a4b0,0x0aa50,0x1b255,0x06d20,0x0ada0,
    0x14b63,0x09370,0x049f8,0x04970,0x064b0,0x168a6,0x0ea50,0x06b20,0x1a6c4,0x0aae0,
    0x092e0,0x0d2e3,0x0c960,0x0d557,0x0d4a0,0x0da50,0x05d55,0x056a0,0x0a6d0,0x055d4,
    0x052d0,0x0a9b8,0x0a950,0x0b4a0,0x0b6a6,0x0ad50,0x055a0,0x0aba4,0x0a5b0,0x052b0,
    0x0b273,0x06930,0x07337,0x06aa0,0x0ad50,0x14b55,0x04b60,0x0a570,0x054e4,0x0d160,
    0x0e968,0x0d520,0x0daa0,0x16aa6,0x056d0,0x04ae0,0x0a9d4,0x0a2d0,0x0d150,0x0f252,
    0x0d520
  ];

  var STEMS = '甲乙丙丁戊己庚辛壬癸';
  var BRANCHES = '子丑寅卯辰巳午未申酉戌亥';
  var ANIMALS = '鼠牛虎兔龙蛇马羊猴鸡狗猪';
  var MONTHS = ['正', '二', '三', '四', '五', '六', '七', '八', '九', '十', '冬', '腊'];
  var DAY_TENS = ['初', '十', '廿', '三'];
  var DIGITS = ['日', '一', '二', '三', '四', '五', '六', '七', '八', '九', '十'];
  // 按太阳视黄经 0°、15°、30°…排列
  var TERMS = ['春分', '清明', '谷雨', '立夏', '小满', '芒种', '夏至', '小暑', '大暑', '立秋', '处暑', '白露',
               '秋分', '寒露', '霜降', '立冬', '小雪', '大雪', '冬至', '小寒', '大寒', '立春', '雨水', '惊蛰'];

  function leapMonth(y) { return INFO[y - 1900] & 0xf; }
  function leapDays(y) { return leapMonth(y) ? ((INFO[y - 1900] & 0x10000) ? 30 : 29) : 0; }
  function monthDays(y, m) { return (INFO[y - 1900] & (0x10000 >> m)) ? 30 : 29; }
  function yearDays(y) {
    var sum = 348;
    for (var i = 0x8000; i > 0x8; i >>= 1) sum += (INFO[y - 1900] & i) ? 1 : 0;
    return sum + leapDays(y);
  }

  // 公历 → 农历。y/m/d 为公历年月日（m 从 1 开始）
  function toLunar(y, m, d) {
    var offset = Math.round((Date.UTC(y, m - 1, d) - Date.UTC(1900, 0, 31)) / 86400000);
    var year = 1900, temp = 0;
    while (year < 2101 && offset > 0) { temp = yearDays(year); offset -= temp; year++; }
    if (offset < 0) { offset += temp; year--; }

    var leap = leapMonth(year), isLeap = false, month = 1;
    for (month = 1; month < 13 && offset > 0; month++) {
      if (leap > 0 && month === leap + 1 && !isLeap) {
        month--; isLeap = true; temp = leapDays(year);
      } else {
        temp = monthDays(year, month);
      }
      if (isLeap && month === leap + 1) isLeap = false;
      offset -= temp;
    }
    if (offset === 0 && leap > 0 && month === leap + 1) {
      if (isLeap) { isLeap = false; } else { isLeap = true; month--; }
    }
    if (offset < 0) { offset += temp; month--; }

    var monthLen = isLeap ? leapDays(year) : monthDays(year, month);
    return { year: year, month: month, day: offset + 1, isLeap: isLeap, monthLen: monthLen };
  }

  function dayName(d) {
    if (d === 10) return '初十';
    if (d === 20) return '二十';
    if (d === 30) return '三十';
    return DAY_TENS[Math.floor(d / 10)] + DIGITS[d % 10];
  }
  function monthName(m, isLeap) { return (isLeap ? '闰' : '') + MONTHS[m - 1] + '月'; }
  function yearName(y) {
    return STEMS[(y - 4) % 10] + BRANCHES[(y - 4) % 12] + ANIMALS[(y - 4) % 12] + '年';
  }

  // ---- 节气：用 Meeus 低精度太阳位置公式（误差约 0.01°，即十几分钟）----
  function sunLongitude(jd) {
    var T = (jd - 2451545.0) / 36525;
    var rad = Math.PI / 180;
    var L0 = 280.46646 + 36000.76983 * T + 0.0003032 * T * T;
    var M = (357.52911 + 35999.05029 * T - 0.0001537 * T * T) * rad;
    var C = (1.914602 - 0.004817 * T - 0.000014 * T * T) * Math.sin(M) +
            (0.019993 - 0.000101 * T) * Math.sin(2 * M) + 0.000289 * Math.sin(3 * M);
    var omega = (125.04 - 1934.136 * T) * rad;
    var lon = L0 + C - 0.00569 - 0.00478 * Math.sin(omega);
    lon = lon % 360;
    return lon < 0 ? lon + 360 : lon;
  }
  // 北京时间 y-m-d 00:00 对应的儒略日（含约 69 秒 ΔT）
  function jdBeijingMidnight(y, m, d) {
    return Date.UTC(y, m - 1, d) / 86400000 + 2440587.5 - 8 / 24 + 69 / 86400;
  }
  // 当天（北京时间）交节则返回节气名，否则返回空字符串
  function solarTerm(y, m, d) {
    var jd = jdBeijingMidnight(y, m, d);
    var a = Math.floor(sunLongitude(jd) / 15);
    var b = Math.floor(sunLongitude(jd + 1) / 15);
    if (a === b) return '';
    return TERMS[b % 24];
  }

  var SOLAR_FEST = { '1-1': '元旦', '5-1': '劳动节', '10-1': '国庆节' };
  var LUNAR_FEST = { '1-1': '春节', '1-15': '元宵节', '5-5': '端午节', '7-7': '七夕',
                     '8-15': '中秋节', '9-9': '重阳节', '12-8': '腊八' };

  // 当天的节日（不含节气）
  function festival(y, m, d, lunar) {
    var l = lunar || toLunar(y, m, d);
    if (SOLAR_FEST[m + '-' + d]) return SOLAR_FEST[m + '-' + d];
    if (!l.isLeap) {
      if (LUNAR_FEST[l.month + '-' + l.day]) return LUNAR_FEST[l.month + '-' + l.day];
      if (l.month === 12 && l.day === l.monthLen) return '除夕';
    }
    return '';
  }

  // 从明天起往后找最近的节日或节气（不超过 limit 天）
  function nextEvent(y, m, d, limit) {
    var base = Date.UTC(y, m - 1, d);
    for (var i = 1; i <= (limit || 400); i++) {
      var t = new Date(base + i * 86400000);
      var yy = t.getUTCFullYear(), mm = t.getUTCMonth() + 1, dd = t.getUTCDate();
      var name = festival(yy, mm, dd) || solarTerm(yy, mm, dd);
      if (name) return { name: name, days: i };
    }
    return null;
  }

  // 只找节日（不含节气），用于倒计时
  function nextFestival(y, m, d, limit) {
    var base = Date.UTC(y, m - 1, d);
    for (var i = 1; i <= (limit || 400); i++) {
      var t = new Date(base + i * 86400000);
      var name = festival(t.getUTCFullYear(), t.getUTCMonth() + 1, t.getUTCDate());
      if (name) return { name: name, days: i };
    }
    return null;
  }

  var api = {
    toLunar: toLunar, dayName: dayName, monthName: monthName, yearName: yearName,
    solarTerm: solarTerm, festival: festival, nextEvent: nextEvent, nextFestival: nextFestival
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.Lunar = api;
})(this);
