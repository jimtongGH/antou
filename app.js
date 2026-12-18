/* 案头：常驻显示的时钟、天气、计时器。
   需要在 iOS 12 Safari 上运行：不用 ?. 和 ??，不用 AbortController，不用 flex gap。 */
(function () {
  'use strict';

  var KEY_SETTINGS = 'antou.settings';
  var KEY_TIMER = 'antou.timer';
  var KEY_WEATHER = 'antou.weather';
  var WEEK = ['日', '一', '二', '三', '四', '五', '六'];
  var PRESETS = [1, 3, 5, 10, 15, 25, 30, 60];

  function $(id) { return document.getElementById(id); }
  function pad(n) { return n < 10 ? '0' + n : '' + n; }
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

  var settings = load(KEY_SETTINGS, {});
  if (!settings.night) settings.night = { on: true, start: '22:00', end: '07:00' };

  // 禁止双指缩放（双击放大由 CSS touch-action 处理）
  document.addEventListener('gesturestart', function (e) { e.preventDefault(); });

  /* ================= 时钟、日期、农历 ================= */
  var lastDateKey = '';

  function renderClock(now) {
    $('clock').innerHTML = pad(now.getHours()) + ':' + pad(now.getMinutes()) +
      '<span class="sec">' + pad(now.getSeconds()) + '</span>';

    var y = now.getFullYear(), m = now.getMonth() + 1, d = now.getDate();
    var key = y + '-' + m + '-' + d;
    if (key === lastDateKey) return;
    lastDateKey = key;

    $('date').textContent = m + '月' + d + '日  星期' + WEEK[now.getDay()];
    var l = Lunar.toLunar(y, m, d);
    $('lunar').textContent = Lunar.yearName(l.year) + '  ' + Lunar.monthName(l.month, l.isLeap) + Lunar.dayName(l.day);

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

  /* ================= 夜间模式 ================= */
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
  function applyNight(now) {
    var night = isNight(now) && Date.now() > wakeUntil && $('settings').className.indexOf('hidden') >= 0;
    toggleClass(document.body, 'night', night);
  }
  function toggleClass(el, cls, on) {
    var has = (' ' + el.className + ' ').indexOf(' ' + cls + ' ') >= 0;
    if (on && !has) el.className = (el.className + ' ' + cls).trim();
    if (!on && has) el.className = (' ' + el.className + ' ').replace(' ' + cls + ' ', ' ').trim();
  }
  // 夜间轻点屏幕：临时恢复一分钟
  $('app').addEventListener('click', function () {
    if (document.body.className.indexOf('night') >= 0) {
      wakeUntil = Date.now() + 60 * 1000;
      applyNight(new Date());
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
    var moon = '<path d="M30 8a16 16 0 1 0 10 26A13 13 0 0 1 30 8z" fill="#d8d3c4"/>';
    var cloud = function (x, y, c) {
      return '<path transform="translate(' + x + ' ' + y + ')" fill="' + c + '" ' +
        'd="M14 34h20a8 8 0 0 0 0-16 11 11 0 0 0-21-2A9 9 0 0 0 14 34z"/>';
    };
    var g = '';
    if (type === 'clear') g = isDay ? sun : moon;
    else if (type === 'partly') g = '<g transform="translate(-6 -6) scale(.85)">' + (isDay ? sun : moon) + '</g>' + cloud(2, 6, '#c9c9c9');
    else if (type === 'cloud') g = cloud(0, 0, '#b5b5b5');
    else if (type === 'fog') g = '<g stroke="#9a9a9a" stroke-width="3" stroke-linecap="round"><path d="M8 18h32M5 26h38M10 34h28"/></g>';
    else if (type === 'rain') g = cloud(0, -6, '#b5b5b5') + '<g stroke="#5ea9e6" stroke-width="2.5" stroke-linecap="round"><path d="M16 34l-2 6M24 34l-2 6M32 34l-2 6"/></g>';
    else if (type === 'snow') g = cloud(0, -6, '#c9c9c9') + '<g fill="#e8f1ff"><circle cx="15" cy="37" r="2.2"/><circle cx="24" cy="40" r="2.2"/><circle cx="33" cy="37" r="2.2"/></g>';
    else if (type === 'thunder') g = cloud(0, -6, '#9a9a9a') + '<path d="M25 30l-6 9h5l-3 8 9-11h-5l3-6z" fill="#f2c14e"/>';
    else g = cloud(0, 0, '#b5b5b5');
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
      '&daily=weather_code,temperature_2m_max,temperature_2m_min,precipitation_probability_max' +
      '&timezone=auto&forecast_days=1';
    getJSON(url).then(function (data) {
      save(KEY_WEATHER, { at: Date.now(), lat: c.lat, lon: c.lon, data: data });
      renderWeather();
    }).catch(function () { renderWeather(true); });
  }

  function renderWeather(failed) {
    var box = $('weather');
    var c = settings.city;
    if (!c) {
      box.innerHTML = '<div class="w-empty">轻点这里设置城市</div>';
      return;
    }
    var cached = load(KEY_WEATHER, null);
    if (!cached || cached.lat !== c.lat || cached.lon !== c.lon) {
      box.innerHTML = '<div class="w-empty">' + (failed ? '天气获取失败，稍后自动重试' : '天气加载中…') + '</div>';
      return;
    }
    var cur = cached.data.current || {};
    var day = cached.data.daily || {};
    var w = WMO[cur.weather_code] || ['—', 'cloud'];
    var hi = day.temperature_2m_max ? Math.round(day.temperature_2m_max[0]) : '-';
    var lo = day.temperature_2m_min ? Math.round(day.temperature_2m_min[0]) : '-';
    var pop = day.precipitation_probability_max ? day.precipitation_probability_max[0] : null;

    var age = Date.now() - cached.at;
    var updated = new Date(cached.at);
    var stale = age > 60 * 60 * 1000;

    box.innerHTML =
      '<div class="w-place">' + esc(c.name) + '</div>' +
      '<div class="w-main">' + icon(w[1], cur.is_day !== 0) +
        '<div><div class="w-temp">' + Math.round(cur.temperature_2m) + '°</div>' +
        '<div class="w-desc">' + w[0] + '</div></div>' +
      '</div>' +
      '<div class="w-sub dim">' +
        '今天 ' + lo + '° ~ ' + hi + '°' + (pop !== null && pop !== undefined ? ' · 降水 ' + pop + '%' : '') + '<br>' +
        '体感 ' + Math.round(cur.apparent_temperature) + '° · 湿度 ' + cur.relative_humidity_2m + '%' +
        (stale ? ' · 更新于 ' + pad(updated.getHours()) + ':' + pad(updated.getMinutes()) : '') +
      '</div>';
  }

  function scheduleWeather() {
    clearInterval(weatherTimer);
    fetchWeather();
    weatherTimer = setInterval(fetchWeather, 15 * 60 * 1000);
  }

  $('weather').addEventListener('click', function () {
    if (!settings.city) openSettings();
  });

  /* ================= 计时器 ================= */
  // state: idle（设定中）| running | paused
  var timer = load(KEY_TIMER, { state: 'idle', setMs: 5 * 60 * 1000 });
  var renderedState = '';

  function fmt(ms) {
    var s = Math.max(0, Math.ceil(ms / 1000));
    var h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), sec = s % 60;
    return (h ? h + ':' + pad(m) : pad(m)) + ':' + pad(sec);
  }
  function remaining() {
    if (timer.state === 'running') return timer.endAt - Date.now();
    if (timer.state === 'paused') return timer.remainMs;
    return timer.setMs;
  }

  function renderTimer() {
    var box = $('timer');
    if (renderedState !== timer.state) {
      renderedState = timer.state;
      box.className = 'card ' + (timer.state === 'idle' ? '' : timer.state);
      if (timer.state === 'idle') {
        var chips = PRESETS.map(function (p) {
          return '<button class="chip" data-set="' + p + '">' + p + '</button>';
        }).join('');
        box.innerHTML =
          '<div class="t-title">计时器 · 分钟</div>' +
          '<div class="t-display" id="t-display"></div>' +
          '<div class="t-row">' + chips + '</div>' +
          '<div class="t-actions">' +
            '<button class="btn" data-act="minus">−1</button>' +
            '<button class="btn primary" data-act="start">开始</button>' +
            '<button class="btn" data-act="plus">+1</button>' +
          '</div>';
      } else {
        box.innerHTML =
          '<div class="t-title">计时器</div>' +
          '<div class="t-display" id="t-display"></div>' +
          '<div class="t-actions">' +
            '<button class="btn" data-act="cancel">取消</button>' +
            '<button class="btn primary" data-act="' + (timer.state === 'running' ? 'pause' : 'resume') + '">' +
              (timer.state === 'running' ? '暂停' : '继续') + '</button>' +
          '</div>';
      }
    }
    $('t-display').textContent = fmt(remaining());
    toggleClass(document.body, 'timer-on', timer.state !== 'idle');
  }

  function setTimerState(next) {
    timer = next;
    save(KEY_TIMER, timer);
    renderTimer();
  }

  $('timer').addEventListener('click', function (e) {
    var el = e.target;
    while (el && el !== this && !el.getAttribute('data-act') && !el.getAttribute('data-set')) el = el.parentNode;
    if (!el || el === this) return;
    unlockAudio();
    var set = el.getAttribute('data-set');
    var act = el.getAttribute('data-act');
    var MIN = 60 * 1000;
    if (set) { setTimerState({ state: 'idle', setMs: parseInt(set, 10) * MIN }); return; }
    if (act === 'plus') setTimerState({ state: 'idle', setMs: Math.min(timer.setMs + MIN, 600 * MIN) });
    else if (act === 'minus') setTimerState({ state: 'idle', setMs: Math.max(timer.setMs - MIN, MIN) });
    else if (act === 'start') setTimerState({ state: 'running', setMs: timer.setMs, endAt: Date.now() + timer.setMs });
    else if (act === 'pause') setTimerState({ state: 'paused', setMs: timer.setMs, remainMs: timer.endAt - Date.now() });
    else if (act === 'resume') setTimerState({ state: 'running', setMs: timer.setMs, endAt: Date.now() + timer.remainMs });
    else if (act === 'cancel') setTimerState({ state: 'idle', setMs: timer.setMs });
  });

  /* ---------- 响铃 ---------- */
  var audioCtx = null;
  var alarmStart = 0;
  var lastBeep = 0;

  // iOS 需要用户点过一次才能出声：在点击计时器按钮时解锁
  function unlockAudio() {
    var AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    if (!audioCtx) audioCtx = new AC();
    if (audioCtx.state === 'suspended' && audioCtx.resume) audioCtx.resume();
    var buf = audioCtx.createBuffer(1, 1, 22050);
    var src = audioCtx.createBufferSource();
    src.buffer = buf; src.connect(audioCtx.destination); src.start(0);
  }

  function beep() {
    if (!audioCtx) return;
    var t = audioCtx.currentTime;
    [0, 0.18, 0.36].forEach(function (offset) {
      var osc = audioCtx.createOscillator();
      var gain = audioCtx.createGain();
      osc.type = 'sine';
      osc.frequency.value = 880;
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
      wakeUntil = Date.now() + 60 * 1000;
      $('alarm').className = '';
      lastBeep = 0;
    }
    if (alarmStart) {
      var over = Date.now() - alarmStart;
      $('a-over').textContent = '+' + fmt(over).replace(/^0(\d:)/, '$1');
      if (over > 5 * 60 * 1000) { stopAlarm(); return; } // 最多响 5 分钟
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
  }
  function openSettings() {
    renderSettings();
    $('s-results').innerHTML = '';
    $('settings').className = '';
    applyNight(new Date());
  }
  function closeSettings() {
    $('settings').className = 'hidden';
    if (document.activeElement && document.activeElement.blur) document.activeElement.blur();
    window.scrollTo(0, 0);
    applyNight(new Date());
  }
  function setCity(city) {
    settings.city = city;
    save(KEY_SETTINGS, settings);
    renderSettings();
    $('s-results').innerHTML = '';
    renderWeather();
    scheduleWeather();
  }

  $('gear').addEventListener('click', function (e) { e.stopPropagation(); openSettings(); });
  $('s-close').addEventListener('click', closeSettings);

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
      setCity({ name: '当前位置', lat: Math.round(pos.coords.latitude * 100) / 100, lon: Math.round(pos.coords.longitude * 100) / 100 });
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

  /* ================= 主循环 ================= */
  var lastReloadCheck = Date.now();

  function tick() {
    var now = new Date();
    renderClock(now);
    applyNight(now);
    if (timer.state !== 'idle') renderTimer();
    checkTimerDone();

    // 每天凌晨 4 点自动刷新一次页面，拿到新版本并释放内存（计时中或设置中不刷新）
    if (now.getHours() === 4 && now.getMinutes() === 0 && Date.now() - lastReloadCheck > 2 * 60 * 1000 &&
        timer.state === 'idle' && !alarmStart && $('settings').className.indexOf('hidden') >= 0 &&
        navigator.onLine !== false) {
      location.reload();
      return;
    }

    setTimeout(tick, 1000 - (Date.now() % 1000) + 5);
  }

  // 从后台回来时立刻刷新显示
  document.addEventListener('visibilitychange', function () {
    if (!document.hidden) {
      lastDateKey = '';
      var cached = load(KEY_WEATHER, null);
      if (!cached || Date.now() - cached.at > 15 * 60 * 1000) fetchWeather();
    }
  });

  renderWeather();
  renderTimer();
  scheduleWeather();
  tick();
})();
