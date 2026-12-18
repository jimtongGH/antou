/* 案头：常驻显示的时钟、农历、日出日落、天气、计时器。
   需要在 iOS 12 Safari 上运行：不用 ?. 和 ??，不用 AbortController，不用 flex gap。 */
(function () {
  'use strict';

  var KEY_SETTINGS = 'antou.settings';
  var KEY_TIMER = 'antou.timer';
  var KEY_WEATHER = 'antou.weather';
  var WEEK = ['日', '一', '二', '三', '四', '五', '六'];
  var MIN = 60 * 1000;
  var MAX_MIN = 180; // 计时器最多 3 小时（3 圈）

  function $(id) { return document.getElementById(id); }
  function pad(n) { return n < 10 ? '0' + n : '' + n; }
  function hm(d) { return pad(d.getHours()) + ':' + pad(d.getMinutes()); }
  function load(key, fallback) {
    try { var v = JSON.parse(localStorage.getItem(key)); return v || fallback; } catch (e) { return fallback; }
  }
  function save(key, value) {
    try { localStorage.setItem(key, JSON.stringify(value)); } catch (e) { /* 存储不可用时忽略 */ }
  }
  function esc(s) {
    return String(s).replace(/[&<>"]/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c];
    });
  }
  function hasClass(el, cls) { return (' ' + el.getAttribute('class') + ' ').indexOf(' ' + cls + ' ') >= 0; }
  function toggleClass(el, cls, on) {
    var cur = el.getAttribute('class') || '';
    var has = hasClass(el, cls);
    if (on && !has) el.setAttribute('class', (cur + ' ' + cls).trim());
    if (!on && has) el.setAttribute('class', (' ' + cur + ' ').replace(' ' + cls + ' ', ' ').trim());
  }

  var settings = load(KEY_SETTINGS, {});
  if (!settings.night) settings.night = { on: true, start: '22:00', end: '07:00' };
  if (!settings.theme) settings.theme = 'auto';

  document.addEventListener('gesturestart', function (e) { e.preventDefault(); });

  /* ================= 布局：时钟撑满宽度，左栏铺满高度 ================= */
  var clockEl = $('clock');
  clockEl.innerHTML = '<span id="clock-t">00:00</span>';
  var clockText = $('clock-t');

  // 横竖屏判断和 CSS 用同一个条件，避免转屏过程中两边不一致
  var portraitQuery = window.matchMedia ? window.matchMedia('(orientation: portrait)') : null;
  function isPortrait() {
    return portraitQuery ? portraitQuery.matches : window.innerHeight > window.innerWidth;
  }

  function layout() {
    var left = $('left');
    var portrait = isPortrait();
    var night = hasClass(document.body, 'night');
    var cs = window.getComputedStyle(left);
    var w = left.clientWidth - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight);
    var h = portrait ? window.innerHeight * 0.42 : left.clientHeight - parseFloat(cs.paddingTop) - parseFloat(cs.paddingBottom);
    if (night) h = left.clientHeight * 0.9;
    if (!(w > 80) || !(h > 80)) return; // 页面还没排好（启动或转屏途中），等下一次检查

    // 用 100px 量出“00:00”的宽度，再按可用宽度换算字号
    var saved = clockText.textContent;
    clockText.textContent = '00:00';
    clockEl.style.fontSize = '100px';
    var ratio = clockText.offsetWidth / 100;
    clockText.textContent = saved;
    if (!(ratio > 0)) return;

    var clockSize = (w * 0.985) / ratio;
    var base = w / (portrait ? 16 : 13);
    if (night) clockSize = Math.min(clockSize, h * 0.62 / 0.84);

    var info = $('info');
    // 信息文字不折行：按最长的一行缩到刚好放下
    info.style.fontSize = base + 'px';
    var widest = 0, rows = info.children;
    for (var j = 0; j < rows.length; j++) widest = Math.max(widest, rows[j].scrollWidth);
    if (widest > w) base *= w / widest;

    for (var i = 0; i < 6; i++) {
      clockEl.style.fontSize = clockSize + 'px';
      info.style.fontSize = base + 'px';
      var total = clockEl.offsetHeight + info.offsetHeight;
      if (total <= h * 0.97) break;
      var s = (h * 0.95) / total;
      clockSize *= s; base *= s;
    }
    layoutDial();
  }

  function layoutDial() {
    var wrap = $('dial-wrap');
    var dial = $('dial');
    var ww = wrap.clientWidth, wh = wrap.clientHeight;
    if (!(ww > 20) || !(wh > 20)) return;
    var size = Math.min(ww, wh);
    dial.style.width = size + 'px';
    dial.style.height = size + 'px';
    dial.style.left = (ww - size) / 2 + 'px';
    dial.style.top = (wh - size) / 2 + 'px';
  }

  // iOS 12 转屏和启动时尺寸会晚一点才稳定：除了事件，再每秒比对一次实际尺寸，变了就重排
  var lastSizeKey = '';
  function sizeKey() {
    var left = $('left'), wrap = $('dial-wrap');
    return [window.innerWidth, window.innerHeight, isPortrait(), left.clientWidth, left.clientHeight,
            wrap.clientWidth, wrap.clientHeight, document.body.className].join(',');
  }
  function layoutIfChanged() {
    var key = sizeKey();
    if (key === lastSizeKey) return;
    layout();
    lastSizeKey = sizeKey(); // 重排本身可能改变尺寸，以重排后的为准
  }
  function relayoutSoon() {
    lastSizeKey = '';
    [50, 300, 800, 1500].forEach(function (ms) { setTimeout(layoutIfChanged, ms); });
  }
  window.addEventListener('resize', relayoutSoon);
  window.addEventListener('orientationchange', relayoutSoon);
  window.addEventListener('load', relayoutSoon);
  window.addEventListener('pageshow', relayoutSoon);

  /* ================= 时钟、日期、农历、日出日落 ================= */
  var lastDateKey = '';

  function sunToday(now) {
    var c = settings.city;
    if (!c) return null;
    var key = now.toDateString() + c.lat + ',' + c.lon;
    if (sunToday.key !== key) { sunToday.key = key; sunToday.val = Sun.times(now, c.lat, c.lon); }
    return sunToday.val;
  }

  function renderSun(now) {
    var s = sunToday(now);
    var el = $('sun');
    if (!s) { el.textContent = '设置位置后显示日出日落'; return; }
    if (s.polar) { el.textContent = s.polar === 'day' ? '今日极昼' : '今日极夜'; return; }
    el.innerHTML = '日出 ' + hm(s.rise) + '<span class="gap"></span>日落 ' + hm(s.set);
  }

  function renderClock(now) {
    var t = hm(now);
    if (clockText.textContent !== t) clockText.textContent = t;

    var y = now.getFullYear(), m = now.getMonth() + 1, d = now.getDate();
    var key = y + '-' + m + '-' + d;
    if (key === lastDateKey) return;
    lastDateKey = key;

    $('date').textContent = m + '月' + d + '日 星期' + WEEK[now.getDay()];
    var l = Lunar.toLunar(y, m, d);
    $('lunar').textContent = Lunar.yearName(l.year) + ' ' + Lunar.monthName(l.month, l.isLeap) + Lunar.dayName(l.day);
    renderSun(now);

    var today = [Lunar.festival(y, m, d, l), Lunar.solarTerm(y, m, d)].filter(Boolean);
    var text = '';
    if (today.length) {
      text = '今天 ' + today.join(' · ');
    } else {
      var term = Lunar.nextEvent(y, m, d, 20);
      var fest = Lunar.nextFestival(y, m, d, 400);
      var parts = [];
      if (term && (!fest || term.days < fest.days)) parts.push(term.name + ' 还有 ' + term.days + ' 天');
      if (fest) parts.push(fest.name + ' 还有 ' + fest.days + ' 天');
      text = parts.join(' · ');
    }
    $('event').textContent = text;
  }

  /* ================= 深浅色 + 夜间模式 ================= */
  var wakeUntil = 0;

  function toMinutes(hhmm) {
    var p = (hhmm || '00:00').split(':');
    return parseInt(p[0], 10) * 60 + parseInt(p[1], 10);
  }
  function isNight(now) {
    var n = settings.night;
    if (!n || !n.on) return false;
    var t = now.getHours() * 60 + now.getMinutes();
    var s = toMinutes(n.start), e = toMinutes(n.end);
    if (s === e) return false;
    return s < e ? (t >= s && t < e) : (t >= s || t < e);
  }
  function isDaylight(now) {
    if (settings.theme === 'light') return true;
    if (settings.theme === 'dark') return false;
    var s = sunToday(now);
    if (!s) return now.getHours() >= 6 && now.getHours() < 18; // 没设位置时按 6:00–18:00
    if (s.polar) return s.polar === 'day';
    return now >= s.rise && now < s.set;
  }
  function applyAppearance(now) {
    var settingsOpen = !hasClass($('settings'), 'hidden');
    var night = isNight(now) && Date.now() > wakeUntil && !settingsOpen;
    var wasNight = hasClass(document.body, 'night');
    toggleClass(document.body, 'night', night);
    toggleClass(document.body, 'light', !night && isDaylight(now));
    if (wasNight !== night) layout();
  }
  // 夜间轻点屏幕：临时恢复一分钟
  $('app').addEventListener('click', function () {
    if (hasClass(document.body, 'night')) {
      wakeUntil = Date.now() + MIN;
      applyAppearance(new Date());
    }
  });

  /* ================= 天气（Open-Meteo，免费、无需 key） ================= */
  var WMO = {
    0: ['晴', 'clear'], 1: ['晴间少云', 'clear'], 2: ['多云', 'partly'], 3: ['阴', 'cloud'],
    45: ['雾', 'fog'], 48: ['雾凇', 'fog'],
    51: ['小毛毛雨', 'rain'], 53: ['毛毛雨', 'rain'], 55: ['大毛毛雨', 'rain'],
    56: ['冻毛毛雨', 'rain'], 57: ['冻毛毛雨', 'rain'],
    61: ['小雨', 'rain'], 63: ['中雨', 'rain'], 65: ['大雨', 'rain'],
    66: ['冻雨', 'rain'], 67: ['冻雨', 'rain'],
    71: ['小雪', 'snow'], 73: ['中雪', 'snow'], 75: ['大雪', 'snow'], 77: ['雪粒', 'snow'],
    80: ['小阵雨', 'rain'], 81: ['阵雨', 'rain'], 82: ['强阵雨', 'rain'],
    85: ['阵雪', 'snow'], 86: ['强阵雪', 'snow'],
    95: ['雷阵雨', 'thunder'], 96: ['雷阵雨伴冰雹', 'thunder'], 99: ['雷阵雨伴冰雹', 'thunder']
  };

  function icon(type, isDay) {
    var sun = '<circle cx="24" cy="24" r="8" fill="#f2c14e"/>' +
      '<g stroke="#f2c14e" stroke-width="2.5" stroke-linecap="round">' +
      '<path d="M24 6v5M24 37v5M6 24h5M37 24h5M11.3 11.3l3.5 3.5M33.2 33.2l3.5 3.5M11.3 36.7l3.5-3.5M33.2 14.8l3.5-3.5"/></g>';
    var moon = '<path d="M30 8a16 16 0 1 0 10 26A13 13 0 0 1 30 8z" fill="#cfc9b8"/>';
    var cloud = function (x, y, c) {
      return '<path transform="translate(' + x + ' ' + y + ')" fill="' + c + '" ' +
        'd="M14 34h20a8 8 0 0 0 0-16 11 11 0 0 0-21-2A9 9 0 0 0 14 34z"/>';
    };
    var g = '';
    if (type === 'clear') g = isDay ? sun : moon;
    else if (type === 'partly') g = '<g transform="translate(-6 -6) scale(.85)">' + (isDay ? sun : moon) + '</g>' + cloud(2, 6, '#bdbdbd');
    else if (type === 'cloud') g = cloud(0, 0, '#aaa');
    else if (type === 'fog') g = '<g stroke="#999" stroke-width="3" stroke-linecap="round"><path d="M8 18h32M5 26h38M10 34h28"/></g>';
    else if (type === 'rain') g = cloud(0, -6, '#aaa') + '<g stroke="#5ea9e6" stroke-width="2.5" stroke-linecap="round"><path d="M16 34l-2 6M24 34l-2 6M32 34l-2 6"/></g>';
    else if (type === 'snow') g = cloud(0, -6, '#bdbdbd') + '<g fill="#9cc3ea"><circle cx="15" cy="37" r="2.2"/><circle cx="24" cy="40" r="2.2"/><circle cx="33" cy="37" r="2.2"/></g>';
    else if (type === 'thunder') g = cloud(0, -6, '#999') + '<path d="M25 30l-6 9h5l-3 8 9-11h-5l3-6z" fill="#f2c14e"/>';
    else g = cloud(0, 0, '#aaa');
    return '<svg class="w-icon" viewBox="0 0 48 48">' + g + '</svg>';
  }

  function withTimeout(promise, ms) {
    return Promise.race([promise, new Promise(function (_, reject) {
      setTimeout(function () { reject(new Error('timeout')); }, ms);
    })]);
  }
  function getJSON(url) {
    return withTimeout(fetch(url), 15000).then(function (r) {
      if (!r.ok) throw new Error('HTTP ' + r.status);
      return r.json();
    });
  }

  var weatherTimer = null;

  function fetchWeather() {
    var c = settings.city;
    if (!c) { renderWeather(); return; }
    var url = 'https://api.open-meteo.com/v1/forecast?latitude=' + c.lat + '&longitude=' + c.lon +
      '&current=temperature_2m,apparent_temperature,relative_humidity_2m,weather_code,is_day' +
      '&daily=temperature_2m_max,temperature_2m_min,precipitation_probability_max' +
      '&timezone=auto&forecast_days=1';
    getJSON(url).then(function (data) {
      save(KEY_WEATHER, { at: Date.now(), lat: c.lat, lon: c.lon, data: data });
      renderWeather();
    }).catch(function () { renderWeather(true); });
  }

  function renderWeather(failed) {
    var box = $('weather');
    var c = settings.city;
    if (!c) { box.innerHTML = '<div class="w-empty">轻点这里设置位置</div>'; return; }
    var place = '<div class="w-place">' + esc(c.name) + '</div>';
    var cached = load(KEY_WEATHER, null);
    if (!cached || cached.lat !== c.lat || cached.lon !== c.lon) {
      box.innerHTML = place + '<div class="w-empty">' + (failed ? '天气获取失败，稍后自动重试' : '天气加载中…') + '</div>';
      return;
    }
    var cur = cached.data.current || {};
    var day = cached.data.daily || {};
    var w = WMO[cur.weather_code] || ['—', 'cloud'];
    var hi = day.temperature_2m_max ? Math.round(day.temperature_2m_max[0]) : '-';
    var lo = day.temperature_2m_min ? Math.round(day.temperature_2m_min[0]) : '-';
    var pop = day.precipitation_probability_max ? day.precipitation_probability_max[0] : null;
    var stale = Date.now() - cached.at > 60 * MIN;

    box.innerHTML = place +
      '<div class="w-main">' + icon(w[1], cur.is_day !== 0) +
        '<div><div class="w-temp">' + Math.round(cur.temperature_2m) + '°</div>' +
        '<div class="w-desc">' + w[0] + '</div></div>' +
      '</div>' +
      '<div class="w-sub">' +
        '今天 ' + lo + '° ~ ' + hi + '°' + (pop !== null && pop !== undefined ? ' · 降水 ' + pop + '%' : '') + '<br>' +
        '体感 ' + Math.round(cur.apparent_temperature) + '° · 湿度 ' + cur.relative_humidity_2m + '%' +
        (stale ? ' · ' + hm(new Date(cached.at)) + ' 更新' : '') +
      '</div>';
  }

  function scheduleWeather() {
    clearInterval(weatherTimer);
    fetchWeather();
    weatherTimer = setInterval(fetchWeather, 15 * MIN);
  }

  // 轻点天气卡片打开设置
  $('weather').addEventListener('click', function (e) {
    if (hasClass(document.body, 'night')) return;
    e.stopPropagation();
    openSettings();
  });

  /* ---------- 定位后显示真实地名（BigDataCloud 免费反查接口） ---------- */
  function reverseName(lat, lon) {
    return getJSON('https://api.bigdatacloud.net/data/reverse-geocode-client?latitude=' + lat +
      '&longitude=' + lon + '&localityLanguage=zh-Hans').then(function (d) {
      var city = (d.city || d.principalSubdivision || '').replace(/市$/, '');
      var loc = d.locality || '';
      if (city && loc && loc.indexOf(city) !== 0) return city + ' · ' + loc;
      return city || loc || null;
    });
  }
  function resolvePlaceName() {
    var c = settings.city;
    if (!c || !(c.gps || c.name === '当前位置')) return;
    if (c.gps && c.resolved) return;
    reverseName(c.lat, c.lon).then(function (name) {
      if (!name || settings.city !== c) return;
      c.name = name; c.gps = true; c.resolved = true;
      save(KEY_SETTINGS, settings);
      renderWeather();
      renderSettings();
    }).catch(function () { /* 下次启动再试 */ });
  }

  /* ================= 计时器：棘轮转盘 ================= */
  // state: idle（设定中）| running | paused
  var timer = load(KEY_TIMER, { state: 'idle', setMs: 0 });
  var R = 72; // 进度环半径（viewBox 坐标）

  (function buildTicks() {
    var g = $('ticks'), html = '';
    for (var i = 0; i < 60; i++) {
      var a = (i * 6 - 90) * Math.PI / 180;
      var major = i % 5 === 0;
      var r1 = major ? 84 : 86, r2 = major ? 95 : 92;
      html += '<line class="tick' + (major ? ' major' : '') + '" x1="' + (100 + r1 * Math.cos(a)).toFixed(2) +
        '" y1="' + (100 + r1 * Math.sin(a)).toFixed(2) + '" x2="' + (100 + r2 * Math.cos(a)).toFixed(2) +
        '" y2="' + (100 + r2 * Math.sin(a)).toFixed(2) + '"/>';
    }
    g.innerHTML = html;
  })();

  function fmt(ms) {
    var s = Math.max(0, Math.ceil(ms / 1000));
    var h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), sec = s % 60;
    return (h ? h + ':' + pad(m) : pad(m)) + ':' + pad(sec);
  }
  function remaining() {
    if (timer.state === 'running') return Math.max(0, timer.endAt - Date.now());
    if (timer.state === 'paused') return timer.remainMs;
    return timer.setMs;
  }
  function point(deg, r) {
    var a = (deg - 90) * Math.PI / 180;
    return [100 + r * Math.cos(a), 100 + r * Math.sin(a)];
  }

  function renderTimer() {
    var ms = remaining();
    var hourMs = 60 * MIN;
    var frac = (ms % hourMs) / hourMs;
    if (frac === 0 && ms > 0) frac = 1;
    var deg = frac * 360;

    var arc = $('arc');
    if (ms <= 0) {
      arc.setAttribute('d', '');
    } else if (deg >= 359.99) {
      arc.setAttribute('d', 'M100 ' + (100 - R) + 'A' + R + ' ' + R + ' 0 1 1 99.99 ' + (100 - R) + 'Z');
    } else {
      var end = point(deg, R);
      arc.setAttribute('d', 'M100 ' + (100 - R) + 'A' + R + ' ' + R + ' 0 ' + (deg > 180 ? 1 : 0) + ' 1 ' +
        end[0].toFixed(2) + ' ' + end[1].toFixed(2));
    }
    var k = point(deg, R);
    $('knob').setAttribute('cx', k[0]); $('knob').setAttribute('cy', k[1]);
    $('knob-dot').setAttribute('cx', k[0]); $('knob-dot').setAttribute('cy', k[1]);

    // 超过 1 小时：中间上方用小圆点表示整小时数
    var laps = Math.floor((ms - 1) / hourMs);
    var lapHtml = '';
    for (var i = 0; i < laps; i++) {
      lapHtml += '<circle class="lap" r="2.6" cx="' + (100 - (laps - 1) * 5 + i * 10) + '" cy="72"/>';
    }
    $('laps').innerHTML = lapHtml;

    $('t-time').textContent = fmt(ms);
    var label = '转动设定';
    if (timer.state === 'running') label = '轻点暂停';
    else if (timer.state === 'paused') label = '已暂停 · 轻点继续';
    else if (ms > 0) label = '轻点开始';
    $('t-label').textContent = label;

    var reset = $('t-reset');
    if (timer.state !== 'idle') { reset.textContent = '取消'; toggleClass(reset, 'hidden', false); }
    else if (ms > 0) { reset.textContent = '清零'; toggleClass(reset, 'hidden', false); }
    else toggleClass(reset, 'hidden', true);

    $('timer').className = 'card ' + (timer.state === 'idle' ? '' : timer.state);
    var on = timer.state !== 'idle';
    if (on !== hasClass(document.body, 'timer-on')) {
      toggleClass(document.body, 'timer-on', on);
      if (hasClass(document.body, 'night')) layout();
    }
  }

  function setTimerState(next) {
    timer = next;
    save(KEY_TIMER, timer);
    renderTimer();
  }

  function centerTap() {
    if (timer.state === 'idle' && timer.setMs > 0) setTimerState({ state: 'running', setMs: timer.setMs, endAt: Date.now() + timer.setMs });
    else if (timer.state === 'running') setTimerState({ state: 'paused', setMs: timer.setMs, remainMs: timer.endAt - Date.now() });
    else if (timer.state === 'paused') setTimerState({ state: 'running', setMs: timer.setMs, endAt: Date.now() + timer.remainMs });
  }

  $('t-reset').addEventListener('click', function (e) {
    e.stopPropagation();
    if (timer.state === 'idle') setTimerState({ state: 'idle', setMs: 0 });
    else setTimerState({ state: 'idle', setMs: timer.setMs });
  });

  // ---- 拖动转盘：每 6° 一格（1 分钟），一圈 60 分钟，每过一格“咔哒”一下 ----
  var dial = $('dial');
  var drag = null;

  function svgPoint(e) {
    var t = e.changedTouches ? e.changedTouches[0] : e;
    var r = dial.getBoundingClientRect();
    return { x: (t.clientX - r.left) / r.width * 200, y: (t.clientY - r.top) / r.height * 200 };
  }
  function angleOf(p) { return Math.atan2(p.y - 100, p.x - 100) * 180 / Math.PI; }
  function distOf(p) { return Math.sqrt((p.x - 100) * (p.x - 100) + (p.y - 100) * (p.y - 100)); }

  function dragStart(e) {
    if (hasClass(document.body, 'night')) return; // 夜间交给“轻点唤醒”
    e.preventDefault();
    unlockAudio();
    var p = svgPoint(e);
    drag = { a: angleOf(p), acc: 0, base: Math.round(timer.setMs / MIN), p0: p, r0: distOf(p), moved: false };
  }
  function dragMove(e) {
    if (!drag) return;
    e.preventDefault();
    var p = svgPoint(e);
    if (Math.abs(p.x - drag.p0.x) + Math.abs(p.y - drag.p0.y) > 8) drag.moved = true;
    if (timer.state !== 'idle') return;
    var a = angleOf(p);
    if (distOf(p) < 18) { drag.a = a; return; } // 太靠近圆心时角度不稳定
    var d = a - drag.a;
    if (d > 180) d -= 360;
    if (d < -180) d += 360;
    drag.a = a;
    drag.acc += d;
    var m = drag.base + Math.round(drag.acc / 6);
    if (m < 0) { m = 0; drag.base = 0; drag.acc = 0; }
    if (m > MAX_MIN) { m = MAX_MIN; drag.base = MAX_MIN; drag.acc = 0; }
    if (m * MIN !== timer.setMs) {
      timer.setMs = m * MIN;
      save(KEY_TIMER, timer);
      tickSound();
      renderTimer();
    }
  }
  function dragEnd(e) {
    if (!drag) return;
    e.preventDefault();
    unlockAudio();
    if (!drag.moved && drag.r0 < 60) centerTap();
    drag = null;
  }
  dial.addEventListener('touchstart', dragStart, false);
  dial.addEventListener('touchmove', dragMove, false);
  dial.addEventListener('touchend', dragEnd, false);
  dial.addEventListener('touchcancel', function () { drag = null; }, false);
  dial.addEventListener('mousedown', function (e) {
    dragStart(e);
    function mm(ev) { dragMove(ev); }
    function mu(ev) { dragEnd(ev); window.removeEventListener('mousemove', mm); window.removeEventListener('mouseup', mu); }
    window.addEventListener('mousemove', mm);
    window.addEventListener('mouseup', mu);
  });

  /* ---------- 声音 ---------- */
  var audioCtx = null;
  var alarmStart = 0;
  var lastBeep = 0;

  // iOS 需要用户触摸过才能出声：每次触摸转盘时解锁
  function unlockAudio() {
    var AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    if (!audioCtx) audioCtx = new AC();
    if (audioCtx.state === 'suspended' && audioCtx.resume) audioCtx.resume();
    var buf = audioCtx.createBuffer(1, 1, 22050);
    var src = audioCtx.createBufferSource();
    src.buffer = buf; src.connect(audioCtx.destination); src.start(0);
  }
  function tickSound() {
    if (!audioCtx) return;
    var t = audioCtx.currentTime;
    var osc = audioCtx.createOscillator(), gain = audioCtx.createGain();
    osc.type = 'square'; osc.frequency.value = 2200;
    gain.gain.setValueAtTime(0.06, t);
    gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.02);
    osc.connect(gain); gain.connect(audioCtx.destination);
    osc.start(t); osc.stop(t + 0.025);
  }
  function beep() {
    if (!audioCtx) return;
    var t = audioCtx.currentTime;
    [0, 0.18, 0.36].forEach(function (offset) {
      var osc = audioCtx.createOscillator(), gain = audioCtx.createGain();
      osc.type = 'sine'; osc.frequency.value = 880;
      gain.gain.setValueAtTime(0.0001, t + offset);
      gain.gain.exponentialRampToValueAtTime(0.6, t + offset + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.0001, t + offset + 0.15);
      osc.connect(gain); gain.connect(audioCtx.destination);
      osc.start(t + offset); osc.stop(t + offset + 0.16);
    });
  }

  function checkTimerDone() {
    if (timer.state === 'running' && Date.now() >= timer.endAt) {
      alarmStart = timer.endAt;
      setTimerState({ state: 'idle', setMs: timer.setMs });
      wakeUntil = Date.now() + MIN;
      $('alarm').className = '';
      lastBeep = 0;
    }
    if (alarmStart) {
      var over = Date.now() - alarmStart;
      $('a-over').textContent = '+' + fmt(over).replace(/^0(\d:)/, '$1');
      if (over > 5 * MIN) { stopAlarm(); return; } // 最多响 5 分钟
      if (Date.now() - lastBeep > 1500) { beep(); lastBeep = Date.now(); }
    }
  }
  function stopAlarm() {
    alarmStart = 0;
    $('alarm').className = 'hidden';
  }
  $('alarm').addEventListener('click', stopAlarm);

  /* ================= 设置面板 ================= */
  function renderSettings() {
    $('s-current').textContent = settings.city ? '当前：' + settings.city.name : '未设置';
    toggleClass($('s-night'), 'on', settings.night.on);
    $('s-night-start').value = settings.night.start;
    $('s-night-end').value = settings.night.end;
    var btns = $('s-theme').getElementsByTagName('button');
    for (var i = 0; i < btns.length; i++) toggleClass(btns[i], 'on', btns[i].getAttribute('data-theme') === settings.theme);
  }
  function openSettings() {
    renderSettings();
    $('s-results').innerHTML = '';
    $('settings').className = '';
    applyAppearance(new Date());
  }
  function closeSettings() {
    $('settings').className = 'hidden';
    if (document.activeElement && document.activeElement.blur) document.activeElement.blur();
    window.scrollTo(0, 0);
    applyAppearance(new Date());
    relayoutSoon();
  }
  function setCity(city) {
    settings.city = city;
    save(KEY_SETTINGS, settings);
    renderSettings();
    $('s-results').innerHTML = '';
    lastDateKey = '';
    renderClock(new Date());
    renderWeather();
    scheduleWeather();
    resolvePlaceName();
  }

  $('s-close').addEventListener('click', closeSettings);

  $('s-theme').addEventListener('click', function (e) {
    var t = e.target.getAttribute && e.target.getAttribute('data-theme');
    if (!t) return;
    settings.theme = t;
    save(KEY_SETTINGS, settings);
    renderSettings();
    applyAppearance(new Date());
  });

  function searchCity() {
    var q = $('s-city').value.trim();
    if (!q) return;
    var list = $('s-results');
    list.innerHTML = '<div class="s-note">搜索中…</div>';
    getJSON('https://geocoding-api.open-meteo.com/v1/search?count=8&language=zh&format=json&name=' + encodeURIComponent(q))
      .then(function (data) {
        var rs = data.results || [];
        if (!rs.length) { list.innerHTML = '<div class="s-note">没有找到，换个写法试试（比如去掉“市”）</div>'; return; }
        list.innerHTML = '';
        rs.forEach(function (r) {
          var b = document.createElement('button');
          var region = [r.admin1, r.country].filter(Boolean).join(' · ');
          b.innerHTML = esc(r.name) + '<small>' + esc(region) + '</small>';
          b.addEventListener('click', function () {
            setCity({ name: r.name, lat: Math.round(r.latitude * 1000) / 1000, lon: Math.round(r.longitude * 1000) / 1000 });
          });
          list.appendChild(b);
        });
      })
      .catch(function () { list.innerHTML = '<div class="s-note">搜索失败，请检查网络</div>'; });
  }
  $('s-search').addEventListener('click', searchCity);
  $('s-city').addEventListener('keydown', function (e) { if (e.keyCode === 13) { e.preventDefault(); searchCity(); } });

  $('s-locate').addEventListener('click', function () {
    var list = $('s-results');
    if (!navigator.geolocation) { list.innerHTML = '<div class="s-note">这台设备不支持定位</div>'; return; }
    list.innerHTML = '<div class="s-note">定位中…</div>';
    navigator.geolocation.getCurrentPosition(function (pos) {
      setCity({ name: '当前位置', gps: true,
        lat: Math.round(pos.coords.latitude * 100) / 100, lon: Math.round(pos.coords.longitude * 100) / 100 });
    }, function () {
      list.innerHTML = '<div class="s-note">定位失败：请在 设置 → 隐私 → 定位服务 里允许，或直接搜索城市</div>';
    }, { timeout: 15000, maximumAge: 3600000 });
  });

  $('s-night').addEventListener('click', function () {
    settings.night.on = !settings.night.on;
    save(KEY_SETTINGS, settings);
    renderSettings();
  });
  function onTimeChange() {
    settings.night.start = $('s-night-start').value || '22:00';
    settings.night.end = $('s-night-end').value || '07:00';
    save(KEY_SETTINGS, settings);
  }
  $('s-night-start').addEventListener('change', onTimeChange);
  $('s-night-end').addEventListener('change', onTimeChange);

  /* ================= 自动更新 ================= */
  // iOS 主屏幕网页缓存很顽固：发现新版本时换一个带 ?v= 的新网址加载，绕开旧缓存
  var VERSION = window.APP_VERSION || '0';
  var pendingVersion = null;

  function canReloadNow() {
    return timer.state === 'idle' && !alarmStart && !drag && hasClass($('settings'), 'hidden');
  }
  function goVersion(v) {
    var key = 'antou.update.' + v;
    var last = parseInt(localStorage.getItem(key) || '0', 10);
    if (Date.now() - last < 60 * MIN) return; // 一小时内只尝试一次，避免反复刷新
    try { localStorage.setItem(key, String(Date.now())); } catch (e) { /* 忽略 */ }
    location.replace(location.pathname + '?v=' + encodeURIComponent(v));
  }
  function checkVersion() {
    getJSON('version.json?t=' + Date.now()).then(function (d) {
      if (!d || !d.v || String(d.v) === VERSION) return;
      if (canReloadNow()) goVersion(String(d.v));
      else pendingVersion = String(d.v); // 计时中或设置中，等空闲了再更新
    }).catch(function () { /* 离线时忽略 */ });
  }
  setInterval(checkVersion, 30 * MIN);

  /* ================= 主循环 ================= */
  var startedAt = Date.now();

  function tick() {
    var now = new Date();
    renderClock(now);
    applyAppearance(now);
    layoutIfChanged();
    if (timer.state !== 'idle') renderTimer();
    checkTimerDone();

    // 每天凌晨 4 点自动刷新一次页面，拿到新版本并释放内存（计时中或设置中不刷新）
    if (now.getHours() === 4 && now.getMinutes() === 0 && Date.now() - startedAt > 2 * MIN &&
        timer.state === 'idle' && !alarmStart && hasClass($('settings'), 'hidden') &&
        navigator.onLine !== false) {
      location.reload();
      return;
    }
    if (pendingVersion && canReloadNow()) { goVersion(pendingVersion); pendingVersion = null; }
    setTimeout(tick, 1000 - (Date.now() % 1000) + 5);
  }

  // 从后台回来时立刻刷新显示
  document.addEventListener('visibilitychange', function () {
    if (!document.hidden) {
      lastDateKey = '';
      var cached = load(KEY_WEATHER, null);
      if (!cached || Date.now() - cached.at > 15 * MIN) fetchWeather();
      checkVersion();
    }
  });

  renderClock(new Date());
  applyAppearance(new Date());
  layout();
  renderWeather();
  renderTimer();
  scheduleWeather();
  resolvePlaceName();
  checkVersion();
  tick();
  relayoutSoon();
})();
