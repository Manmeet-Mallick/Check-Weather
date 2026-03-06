/* ════════════════════════════════════════════════════
   ATMOSIQ v2 — script.js
   Smart Weather Intelligence Dashboard
   Vanilla JS ES6+ | OpenWeatherMap API
════════════════════════════════════════════════════ */

'use strict';

/* ════════════════════════════════════════
   ★ INSERT YOUR API KEY BELOW ★
════════════════════════════════════════ */
const API_KEY = '38ab7b9ddba17e9d2962b51b9e30960d';

/* ── API BASE URLS ── */
const GEO_URL      = 'https://api.openweathermap.org/geo/1.0/direct';
const WEATHER_URL  = 'https://api.openweathermap.org/data/2.5/weather';
const FORECAST_URL = 'https://api.openweathermap.org/data/2.5/forecast';
const ICON_URL     = id => `https://openweathermap.org/img/wn/${id}@2x.png`;

/* ── LOCAL STORAGE KEYS ── */
const LS = { THEME: 'atmosiq_theme', UNIT: 'atmosiq_unit', RECENT: 'atmosiq_recent' };

/* ── APP STATE ── */
let unit     = localStorage.getItem(LS.UNIT)  || 'metric';
let theme    = localStorage.getItem(LS.THEME) || 'dark';
let clockID  = null;
let lastLat  = null, lastLon = null;
let lastCity = null;   // used by retry

/* ── ELEMENT SHORTCUTS ── */
const $ = id => document.getElementById(id);

const E = {
  html:        document.documentElement,
  splash:      $('splash'),
  splashSub:   $('splash-sub'),
  dashboard:   $('dashboard'),
  errBanner:   $('error-banner'),
  errText:     $('error-text'),
  errHint:     $('error-hint'),
  errRetry:    $('error-retry'),
  errClose:    $('error-close'),
  toasts:      $('toast-zone'),
  cityInput:   $('city-input'),
  searchBtn:   $('search-btn'),
  geoBtn:      $('geo-btn'),
  btnC:        $('btn-c'),
  btnF:        $('btn-f'),
  themeBtn:    $('theme-btn'),
  themeIcon:   $('theme-icon'),
  recentSec:   $('recent-section'),
  recentChips: $('recent-chips'),
  // Current
  locCity:   $('loc-city'),
  locCountry:$('loc-country'),
  locCoords: $('loc-coords'),
  wxIcon:    $('wx-icon'),
  wxDesc:    $('wx-desc'),
  wxTemp:    $('wx-temp'),
  wxFeels:   $('wx-feels'),
  wxHi:      $('wx-hi'),
  wxLo:      $('wx-lo'),
  cHum:      $('c-hum'),
  cPres:     $('c-pres'),
  cVis:      $('c-vis'),
  cWind:     $('c-wind'),
  liveClock: $('live-clock'),
  // Comfort
  comfortArc:   $('comfort-arc'),
  comfortScore: $('comfort-score'),
  comfortLabel: $('comfort-label'),
  // Mood
  moodIcon:  $('mood-icon'),
  moodTitle: $('mood-title'),
  moodSub:   $('mood-sub'),
  // Clothing
  clothingList: $('clothing-list'),
  // Hourly
  hourlyTrack:  $('hourly-track'),
  // Forecast
  forecastBody: $('forecast-body'),
  // Activity / Suitability
  activityGrid: $('activity-grid'),
  // Metrics
  metricsGrid:  $('metrics-grid'),
  // Wind
  compassNeedle: $('compass-needle'),
  windDirLabel:  $('wind-dir-label'),
  wsSpeed:    $('ws-speed'),
  wsGusts:    $('ws-gusts'),
  wsDir:      $('ws-dir'),
  wsBeaufort: $('ws-beaufort'),
  // Sun
  sunOrb:    $('sun-orb'),
  sunRise:   $('sun-rise'),
  sunSet:    $('sun-set'),
  sunGolden: $('sun-golden'),
  sunLen:    $('sun-len'),
  // Energy
  energyList: $('energy-list'),
  // Map
  mapIframe:  $('map-iframe'),
  // Canvas bg
  wxCanvas:   $('weather-canvas'),
};

/* ════════════════════════════════════════════════════
   INIT
════════════════════════════════════════════════════ */
function init() {
  applyTheme(theme, false);
  applyUnit(unit);
  renderRecentChips();
  bindEvents();
  detectLocation();
}

/* ════════════════════════════════════════════════════
   EVENT BINDING
════════════════════════════════════════════════════ */
function bindEvents() {
  E.searchBtn.addEventListener('click', () => {
    const city = E.cityInput.value.trim();
    if (city) doSearch(city);
  });
  E.cityInput.addEventListener('keydown', e => {
    if (e.key === 'Enter') { const c = E.cityInput.value.trim(); if (c) doSearch(c); }
  });
  E.geoBtn.addEventListener('click', detectLocation);
  E.btnC.addEventListener('click', () => switchUnit('metric'));
  E.btnF.addEventListener('click', () => switchUnit('imperial'));
  E.themeBtn.addEventListener('click', () => applyTheme(theme === 'dark' ? 'light' : 'dark', true));

  // Error retry — re-run last search or geo
  E.errRetry.addEventListener('click', () => {
    clearError();
    if (lastCity) doSearch(lastCity);
    else detectLocation();
  });
  E.errClose.addEventListener('click', clearError);
}

/* ════════════════════════════════════════════════════
   AUTO LOCATION DETECTION
════════════════════════════════════════════════════ */
function detectLocation() {
  setSplashSub('Requesting location permission…');
  showSplash();

  if (!navigator.geolocation) {
    setSplashSub('Geolocation not available — search a city above.');
    return;
  }

  navigator.geolocation.getCurrentPosition(
    async pos => {
      const { latitude: lat, longitude: lon } = pos.coords;
      setSplashSub('Location found — loading weather…');
      toast('Location detected', 'info');
      try {
        // Use weather endpoint for fast reverse-geocode (city name in response)
        const wx = await fetchJSON(`${WEATHER_URL}?lat=${lat}&lon=${lon}&units=${unit}&appid=${API_KEY}`);
        lastLat = lat; lastLon = lon; lastCity = wx.name;
        const fc = await fetchJSON(`${FORECAST_URL}?lat=${lat}&lon=${lon}&units=${unit}&appid=${API_KEY}`);
        addRecent(wx.name);
        renderAll(wx, fc, { name: wx.name, country: wx.sys.country, lat, lon });
      } catch (err) {
        handleError(err, 'auto-location');
      }
    },
    err => {
      // Permission denied or unavailable
      const denied = err.code === 1;
      setSplashSub(denied
        ? 'Location access denied — search a city to get started.'
        : 'Could not detect location — please search manually.');
      // Try loading last recent city automatically
      const recents = getRecents();
      if (recents.length) {
        toast(`Loading last city: ${recents[0]}`, 'info');
        doSearch(recents[0]);
      }
    }
  );
}

/* ════════════════════════════════════════════════════
   SEARCH FLOW
════════════════════════════════════════════════════ */
async function doSearch(city) {
  showSplash(`Loading weather for ${city}…`);
  clearError();
  lastCity = city;

  try {
    const coords = await getCoordinates(city);
    if (!coords) {
      showError(
        `City "${city}" not found.`,
        'Check spelling or try a different name (e.g. "Mumbai" instead of "Bombay")'
      );
      toast('City not found', 'error');
      return;
    }

    lastLat = coords.lat; lastLon = coords.lon;

    const [wx, fc] = await Promise.all([
      fetchCurrentWeather(coords.lat, coords.lon),
      fetchForecast(coords.lat, coords.lon),
    ]);

    addRecent(coords.name);
    renderAll(wx, fc, coords);
  } catch (err) {
    handleError(err, 'search');
  }
}

/* ════════════════════════════════════════════════════
   API FUNCTIONS
════════════════════════════════════════════════════ */

/** getCoordinates — OWM Geocoding → { lat, lon, name, country } */
async function getCoordinates(city) {
  const data = await fetchJSON(`${GEO_URL}?q=${encodeURIComponent(city)}&limit=1&appid=${API_KEY}`);
  if (!data.length) return null;
  return { lat: data[0].lat, lon: data[0].lon, name: data[0].name, country: data[0].country };
}

/** fetchCurrentWeather — /data/2.5/weather */
async function fetchCurrentWeather(lat, lon) {
  return fetchJSON(`${WEATHER_URL}?lat=${lat}&lon=${lon}&units=${unit}&appid=${API_KEY}`);
}

/** fetchForecast — /data/2.5/forecast */
async function fetchForecast(lat, lon) {
  return fetchJSON(`${FORECAST_URL}?lat=${lat}&lon=${lon}&units=${unit}&appid=${API_KEY}`);
}

/** fetchJSON — generic fetcher with status check */
async function fetchJSON(url) {
  const res = await fetch(url);
  if (res.status === 401) throw new Error('HTTP 401');
  if (res.status === 404) throw new Error('HTTP 404');
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return res.json();
}

/* ════════════════════════════════════════════════════
   MASTER RENDER
════════════════════════════════════════════════════ */
function renderAll(wx, fc, coords) {
  renderWeather(wx, coords);
  renderComfortIndex(wx);
  renderMood(wx);
  renderClothing(wx);
  renderHourly(fc);
  renderForecast(fc);
  renderSuitabilityScores(wx);   // renamed
  renderMetrics(wx);
  renderWindPanel(wx);
  renderSunPanel(wx);
  renderEnergySuggestions(wx);
  renderMap(coords.lat, coords.lon);
  startClock(wx.timezone);
  triggerWeatherCanvas(wx.weather[0].id, wx.weather[0].icon);
  smartAlerts(wx);

  showDashboard();
  E.cityInput.value = coords.name;
  toast(`${coords.name}${coords.country ? ', ' + coords.country : ''} loaded`, 'success');
}

/* ════════════════════════════════════════════════════
   CURRENT WEATHER
════════════════════════════════════════════════════ */
function renderWeather(wx, coords) {
  const sym = unitSym();
  const spd = speedUnit();

  E.locCity.textContent    = coords.name;
  E.locCountry.textContent = getFlagEmoji(coords.country) + ' ' + (coords.country || '');
  E.locCoords.textContent  = `${coords.lat.toFixed(2)}°, ${coords.lon.toFixed(2)}°`;
  E.wxIcon.src             = ICON_URL(wx.weather[0].icon);
  E.wxIcon.alt             = wx.weather[0].description;
  E.wxDesc.textContent     = wx.weather[0].description;
  E.wxTemp.textContent     = `${Math.round(wx.main.temp)}${sym}`;
  E.wxFeels.textContent    = `${Math.round(wx.main.feels_like)}${sym}`;
  E.wxHi.textContent       = `${Math.round(wx.main.temp_max)}${sym}`;
  E.wxLo.textContent       = `${Math.round(wx.main.temp_min)}${sym}`;
  E.cHum.textContent       = `${wx.main.humidity}%`;
  E.cPres.textContent      = `${wx.main.pressure} hPa`;
  E.cVis.textContent       = wx.visibility ? `${(wx.visibility / 1000).toFixed(1)} km` : 'N/A';
  E.cWind.textContent      = `${Math.round(wx.wind.speed)} ${spd}`;
}

/* ════════════════════════════════════════════════════
   COMFORT INDEX
   100-point score from live temp + humidity + wind + conditions
════════════════════════════════════════════════════ */
function calcComfortIndex(wx) {
  const t   = wx.main.temp;       // always in °C for scoring
  const rh  = wx.main.humidity;
  const ws  = wx.wind.speed;
  const code= wx.weather[0].id;
  let score = 100;

  // Temperature
  if      (t < -10) score -= 50;
  else if (t < 0)   score -= 35;
  else if (t < 8)   score -= 20;
  else if (t < 12)  score -= 10;
  else if (t > 38)  score -= 50;
  else if (t > 32)  score -= 30;
  else if (t > 28)  score -= 15;
  else if (t >= 18 && t <= 26) score += 5;

  // Humidity
  if      (rh > 85) score -= 20;
  else if (rh > 70) score -= 10;
  else if (rh < 20) score -= 12;

  // Wind
  if      (ws > 15) score -= 20;
  else if (ws > 10) score -= 10;
  else if (ws > 6)  score -= 5;

  // Weather condition penalties
  if      (code >= 200 && code < 300) score -= 35;
  else if (code >= 300 && code < 600) score -= 20;
  else if (code >= 600 && code < 700) score -= 25;
  else if (code >= 700 && code < 800) score -= 10;

  return clamp(score);
}

function renderComfortIndex(wx) {
  const score = calcComfortIndex(wx);
  E.comfortScore.textContent = score;

  let label, color;
  if      (score >= 80) { label = 'Excellent';     color = '#22c55e'; }
  else if (score >= 65) { label = 'Comfortable';   color = '#86efac'; }
  else if (score >= 50) { label = 'Moderate';       color = '#f59e0b'; }
  else if (score >= 35) { label = 'Uncomfortable'; color = '#f97316'; }
  else                  { label = 'Harsh';          color = '#ef4444'; }

  E.comfortLabel.textContent = label;
  E.comfortScore.style.color = color;

  const offset = 188 - (score / 100) * 188;
  setTimeout(() => {
    E.comfortArc.style.strokeDashoffset = offset;
    E.comfortArc.style.transition = 'stroke-dashoffset 1.3s cubic-bezier(0.22,0.61,0.36,1)';
  }, 200);
}

/* ════════════════════════════════════════════════════
   WEATHER SUMMARY (was "Mood")
════════════════════════════════════════════════════ */
function renderMood(wx) {
  const t    = wx.main.temp;
  const code = wx.weather[0].id;
  let icon, title, sub;

  if      (code >= 200 && code < 300) { icon = '⚡'; title = 'Thunderstorm Active'; sub = 'Stay indoors — lightning risk.'; }
  else if (code >= 300 && code < 400) { icon = '🌦'; title = 'Light Drizzle';       sub = 'Light rain, umbrella useful.'; }
  else if (code >= 500 && code < 600) { icon = '🌧'; title = 'Rainy Day';           sub = 'Wet conditions — waterproof gear advised.'; }
  else if (code >= 600 && code < 700) { icon = '❄️'; title = 'Snowing';             sub = 'Bundle up, slippery surfaces.'; }
  else if (code >= 700 && code < 800) { icon = '🌫'; title = 'Low Visibility';      sub = 'Mist or fog — drive carefully.'; }
  else if (code === 800) {
    if (t > 35)      { icon = '🥵'; title = 'Extreme Heat';    sub = 'Dangerous heat — stay cool & hydrated.'; }
    else if (t > 28) { icon = '☀️'; title = 'Hot & Clear';     sub = 'Sunny & warm. Sunscreen recommended.'; }
    else if (t < 5)  { icon = '🥶'; title = 'Cold Clear Sky';  sub = 'Crisp and cold — dress warmly.'; }
    else             { icon = '😎'; title = 'Perfect Day';     sub = 'Clear sky, great conditions outside.'; }
  }
  else if (code <= 802) { icon = '⛅'; title = 'Partly Cloudy'; sub = 'Mix of sun and cloud.'; }
  else                  { icon = '☁️'; title = 'Overcast';       sub = 'Cloudy sky, no rain expected.'; }

  E.moodIcon.textContent  = icon;
  E.moodTitle.textContent = title;
  E.moodSub.textContent   = sub;
}

/* ════════════════════════════════════════════════════
   OUTFIT GUIDE
════════════════════════════════════════════════════ */
function renderClothing(wx) {
  const t    = wx.main.temp;
  const code = wx.weather[0].id;
  const rain = code >= 300 && code < 600;
  const snow = code >= 600 && code < 700;
  const items = [];

  if      (t < 0)   items.push({ e: '🧥', txt: 'Heavy winter coat + thermal underlayers' });
  else if (t < 8)   items.push({ e: '🧥', txt: 'Warm coat recommended' });
  else if (t < 15)  items.push({ e: '🧣', txt: 'Light jacket + scarf' });
  else if (t < 22)  items.push({ e: '👕', txt: 'Long sleeves or light sweater' });
  else if (t < 28)  items.push({ e: '👕', txt: 'Light, breathable clothing' });
  else              items.push({ e: '🩱', txt: 'Lightweight summer clothes' });

  if (rain) items.push({ e: '☂️', txt: 'Umbrella or rain jacket essential' });
  if (snow) items.push({ e: '🥾', txt: 'Waterproof boots recommended' });
  if (t > 28) items.push({ e: '🕶', txt: 'Sunglasses + SPF 30+ sunscreen' });
  if (wx.wind.speed > 8) items.push({ e: '🧣', txt: 'Windproof outer layer useful' });

  E.clothingList.innerHTML = '';
  items.slice(0, 3).forEach(item => {
    const div = document.createElement('div');
    div.className = 'clothing-item';
    div.innerHTML = `<span class="clothing-emoji">${item.e}</span><span>${item.txt}</span>`;
    E.clothingList.appendChild(div);
  });
}

/* ════════════════════════════════════════════════════
   HOURLY FORECAST (live API data)
════════════════════════════════════════════════════ */
function renderHourly(fc) {
  const sym = unitSym();
  E.hourlyTrack.innerHTML = '';
  fc.list.slice(0, 16).forEach((slot, i) => {
    const d = utcDate(slot.dt, fc.city.timezone);
    const h = d.getUTCHours(), m = d.getUTCMinutes().toString().padStart(2, '0');
    const ampm = h >= 12 ? 'PM' : 'AM';
    const h12  = (h % 12) || 12;
    const pop  = slot.pop ? `${Math.round(slot.pop * 100)}%` : '';

    const div = document.createElement('div');
    div.className = 'h-slot' + (i === 0 ? ' now' : '');
    div.innerHTML = `
      <span class="h-time">${i === 0 ? 'Now' : `${h12}:${m}\u202F${ampm}`}</span>
      <img class="h-icon" src="${ICON_URL(slot.weather[0].icon)}" alt="${slot.weather[0].description}" />
      <span class="h-temp">${Math.round(slot.main.temp)}${sym}</span>
      ${pop ? `<span class="h-pop">💧 ${pop}</span>` : ''}
    `;
    E.hourlyTrack.appendChild(div);
  });
}

/* ════════════════════════════════════════════════════
   7-DAY FORECAST (live API data)
════════════════════════════════════════════════════ */
function renderForecast(fc) {
  const sym = unitSym();
  E.forecastBody.innerHTML = '';

  const days = {};
  fc.list.forEach(slot => {
    const d   = utcDate(slot.dt, fc.city.timezone);
    const key = `${d.getUTCFullYear()}-${d.getUTCMonth()}-${d.getUTCDate()}`;
    if (!days[key]) days[key] = { date: d, slots: [] };
    days[key].slots.push(slot);
  });

  Object.keys(days).slice(0, 7).forEach((key, i) => {
    const day  = days[key];
    const temps = day.slots.map(s => s.main.temp);
    const hi   = Math.round(Math.max(...temps));
    const lo   = Math.round(Math.min(...temps));
    const mid  = day.slots[Math.floor(day.slots.length / 2)];
    const label = i === 0 ? 'Today'
      : day.date.toLocaleDateString('en-US', { weekday: 'short', timeZone: 'UTC' });

    const row = document.createElement('div');
    row.className = 'fc-row';
    row.innerHTML = `
      <span class="fc-day">${label}</span>
      <img class="fc-icon" src="${ICON_URL(mid.weather[0].icon)}" alt="${mid.weather[0].description}" />
      <span class="fc-cond">${mid.weather[0].description}</span>
      <div class="fc-temps">
        <span class="fc-hi">${hi}${sym}</span>
        <span class="fc-lo">${lo}${sym}</span>
      </div>
    `;
    E.forecastBody.appendChild(row);
  });
}

/* ════════════════════════════════════════════════════
   WEATHER SUITABILITY SCORES
   (renamed from "Outdoor Activity Score")
   All inputs come from live API data.
   Scores tell you how SUITABLE today's weather is for each activity.
════════════════════════════════════════════════════ */
function calcSuitabilityScores(wx) {
  const t    = wx.main.temp;
  const rh   = wx.main.humidity;
  const ws   = wx.wind.speed;
  const code = wx.weather[0].id;
  const bad  = code < 800;

  /* ── Running ── ideal: 8–18°C, low humidity, calm, no rain */
  let run = 85;
  if (t < 2 || t > 30) run -= 40;
  else if (t < 8 || t > 22) run -= 20;
  if (rh > 80) run -= 15;
  if (ws > 8)  run -= 15;
  if (bad)     run -= 35;

  /* ── Cycling ── ideal: 10–25°C, low wind, no rain */
  let cycle = 90;
  if (t < 5 || t > 35) cycle -= 45;
  else if (t < 10 || t > 28) cycle -= 25;
  if (ws > 10) cycle -= 25;
  if (bad)     cycle -= 40;

  /* ── Outdoor Travel ── penalised by storm/heavy rain/snow */
  let travel = 90;
  if      (code >= 200 && code < 300) travel -= 50;
  else if (code >= 500 && code < 600) travel -= 25;
  else if (code >= 600 && code < 700) travel -= 30;
  else if (code >= 700 && code < 800) travel -= 20;
  else if (code >= 300 && code < 400) travel -= 10;
  if (t < -5 || t > 38) travel -= 20;

  /* ── Photography ── golden light, partial clouds = dramatic sky */
  let photo = 70;
  if      (code === 800)              photo = 90;
  else if (code > 800 && code < 804)  photo = 88;
  else if (code === 804)              photo = 60;
  else if (code >= 500 && code < 600) photo = 48;
  else if (code >= 200 && code < 300) photo = 28;

  return {
    run:    clamp(run),
    cycle:  clamp(cycle),
    travel: clamp(travel),
    photo:  clamp(photo),
  };
}

function renderSuitabilityScores(wx) {
  const s = calcSuitabilityScores(wx);
  const items = [
    { icon: '🏃', label: 'Running / Jogging',  score: s.run    },
    { icon: '🚴', label: 'Cycling',             score: s.cycle  },
    { icon: '✈️', label: 'Outdoor Travel',      score: s.travel },
    { icon: '📷', label: 'Photography / Hikes', score: s.photo  },
  ];

  E.activityGrid.innerHTML = '';
  items.forEach(item => {
    const color = item.score >= 70 ? '#22c55e' : item.score >= 40 ? '#f59e0b' : '#ef4444';
    const div = document.createElement('div');
    div.className = 'act-item';
    div.innerHTML = `
      <span class="act-icon">${item.icon}</span>
      <div class="act-col">
        <span class="act-label">${item.label}</span>
        <div class="act-bar-wrap">
          <div class="act-bar" data-w="${item.score}" style="background:${color}"></div>
        </div>
      </div>
      <span class="act-score" style="color:${color}">${item.score}</span>
    `;
    E.activityGrid.appendChild(div);
  });

  // Animate bars after DOM paints
  requestAnimationFrame(() => {
    setTimeout(() => {
      document.querySelectorAll('.act-bar').forEach(b => { b.style.width = b.dataset.w + '%'; });
    }, 100);
  });
}

/* ════════════════════════════════════════════════════
   METRICS GRID (live API)
════════════════════════════════════════════════════ */
function renderMetrics(wx) {
  const spd = speedUnit();
  const uv  = approxUV(wx.coord.lat, wx.clouds.all);

  const tiles = [
    { icon: '💧', label: 'Humidity',   val: `${wx.main.humidity}%`,                        pct: wx.main.humidity,                             color: '#3b82f6' },
    { icon: '🌬', label: 'Wind Speed', val: `${Math.round(wx.wind.speed)} ${spd}`,          pct: Math.min((wx.wind.speed / 25) * 100, 100),    color: '#8b5cf6' },
    { icon: '🔵', label: 'Pressure',   val: `${wx.main.pressure} hPa`,                      pct: clamp(((wx.main.pressure - 950) / 100) * 100), color: '#06b6d4' },
    { icon: '☁️', label: 'Cloudiness', val: `${wx.clouds.all}%`,                            pct: wx.clouds.all,                                color: '#94a3b8' },
    { icon: '☀️', label: 'UV Index',   val: `${uv} — ${uvRisk(uv)}`,                       pct: Math.min((uv / 11) * 100, 100),               color: '#f59e0b' },
    { icon: '👁',  label: 'Visibility', val: wx.visibility ? `${(wx.visibility/1000).toFixed(1)} km` : 'N/A',
                                         pct: wx.visibility ? Math.min((wx.visibility / 10000) * 100, 100) : 0, color: '#22c55e' },
  ];

  E.metricsGrid.innerHTML = '';
  tiles.forEach(t => {
    const div = document.createElement('div');
    div.className = 'metric-tile';
    div.innerHTML = `
      <span class="metric-icon">${t.icon}</span>
      <span class="metric-lbl">${t.label}</span>
      <span class="metric-val">${t.val}</span>
      <div class="metric-bar-wrap">
        <div class="metric-bar" data-pct="${t.pct}" style="background:${t.color}"></div>
      </div>
    `;
    E.metricsGrid.appendChild(div);
  });
  setTimeout(() => {
    document.querySelectorAll('.metric-bar').forEach(b => { b.style.width = b.dataset.pct + '%'; });
  }, 300);
}

/* ════════════════════════════════════════════════════
   WIND PANEL (live API)
════════════════════════════════════════════════════ */
function renderWindPanel(wx) {
  const spd = speedUnit();
  const deg = wx.wind.deg || 0;
  const sp  = wx.wind.speed;

  E.windDirLabel.textContent = degToCompass(deg);
  E.wsSpeed.textContent      = `${Math.round(sp * 10) / 10} ${spd}`;
  E.wsGusts.textContent      = wx.wind.gust ? `${Math.round(wx.wind.gust * 10) / 10} ${spd}` : 'N/A';
  E.wsDir.textContent        = `${deg}°`;
  E.wsBeaufort.textContent   = beaufort(sp);

  setTimeout(() => {
    E.compassNeedle.style.transform = `translate(-50%, -100%) rotate(${deg}deg)`;
  }, 350);
}

/* ════════════════════════════════════════════════════
   SUN PANEL (live API)
════════════════════════════════════════════════════ */
function renderSunPanel(wx) {
  const tz = wx.timezone;
  const sr = wx.sys.sunrise;
  const ss = wx.sys.sunset;
  const now = Date.now() / 1000;

  E.sunRise.textContent   = fmtTime(sr, tz);
  E.sunSet.textContent    = fmtTime(ss, tz);
  E.sunGolden.textContent = fmtTime(ss - 3600, tz);

  const diff = ss - sr;
  E.sunLen.textContent = `${Math.floor(diff / 3600)}h ${Math.floor((diff % 3600) / 60)}m`;

  // Animate sun orb position on arc
  const frac = Math.max(0, Math.min(1, (now - sr) / (ss - sr)));
  const ang  = Math.PI + frac * Math.PI; // left semicircle
  const cx = 100, cy = 100, r = 80;
  setTimeout(() => {
    E.sunOrb.setAttribute('cx', (cx + r * Math.cos(ang)).toFixed(1));
    E.sunOrb.setAttribute('cy', (cy + r * Math.sin(ang)).toFixed(1));
  }, 500);
}

/* ════════════════════════════════════════════════════
   SMART SUGGESTIONS (calculated from live data)
════════════════════════════════════════════════════ */
function renderEnergySuggestions(wx) {
  const t    = wx.main.temp;
  const rh   = wx.main.humidity;
  const code = wx.weather[0].id;
  const tips = [];

  // AC / Heating / Ventilation
  if      (t > 30) tips.push({ icon: '❄️', title: 'Run Air Conditioning', sub: `${Math.round(t)}° is hot. Set AC to 24–26°C for efficiency.` });
  else if (t < 8)  tips.push({ icon: '🔥', title: 'Use Heating',          sub: `${Math.round(t)}° is cold. Central heating or heater recommended.` });
  else             tips.push({ icon: '🌿', title: 'Natural Ventilation',   sub: 'Mild conditions — open windows, skip AC & heating.' });

  // Hydration
  if (t > 26 || rh > 75) tips.push({ icon: '💧', title: 'Stay Hydrated!', sub: `Heat + humidity elevated. Drink 2.5–3L water today.` });
  else                    tips.push({ icon: '💧', title: 'Stay Hydrated',  sub: 'Aim for 1.5–2L of water throughout the day.' });

  // Activity / Safety
  if (code === 800 && t >= 15 && t <= 26)  tips.push({ icon: '⚡', title: 'Peak Activity Window', sub: 'Ideal weather for outdoor exercise right now.' });
  else if (code >= 200 && code < 300)      tips.push({ icon: '🏠', title: 'Stay Indoors',         sub: 'Active thunderstorm — avoid outdoors.' });
  else if (t > 33)                         tips.push({ icon: '🕐', title: 'Exercise Early/Late',  sub: 'Too hot now — go before 9AM or after 6PM.' });

  E.energyList.innerHTML = '';
  tips.slice(0, 3).forEach(s => {
    const div = document.createElement('div');
    div.className = 'energy-item';
    div.innerHTML = `
      <span class="energy-icon">${s.icon}</span>
      <div class="energy-text">
        <span class="energy-title">${s.title}</span>
        <span class="energy-sub">${s.sub}</span>
      </div>
    `;
    E.energyList.appendChild(div);
  });
}

/* ════════════════════════════════════════════════════
   MAP (full-width)
════════════════════════════════════════════════════ */
function renderMap(lat, lon) {
  E.mapIframe.src =
    `https://www.openstreetmap.org/export/embed.html?bbox=${lon-1.2},${lat-1.2},${lon+1.2},${lat+1.2}&layer=mapnik&marker=${lat},${lon}`;
}

/* ════════════════════════════════════════════════════
   WEATHER CANVAS ANIMATIONS
════════════════════════════════════════════════════ */
let wxAnimFrame = null;
const particles = [];

function triggerWeatherCanvas(code, icon) {
  const canvas = E.wxCanvas;
  canvas.width  = window.innerWidth;
  canvas.height = window.innerHeight;
  particles.length = 0;
  if (wxAnimFrame) { cancelAnimationFrame(wxAnimFrame); wxAnimFrame = null; }

  const night = icon && icon.endsWith('n');

  if      (code >= 200 && code < 300) { spawnRain(canvas, 90, true);  spawnLightning(canvas, 4); }
  else if (code >= 300 && code < 400) { spawnRain(canvas, 30); }
  else if (code >= 500 && code < 600) { spawnRain(canvas, code >= 502 ? 80 : 50); }
  else if (code >= 600 && code < 700) { spawnSnow(canvas, 55); }
  else if (code >= 700 && code < 800) { spawnClouds(canvas, 4, true); }
  else if (code === 800 && night)     { spawnStars(canvas, 90); }
  else if (code > 800) {
    spawnClouds(canvas, 5);
    if (night) spawnStars(canvas, 40);
  }

  animateCanvas(canvas);
  window.addEventListener('resize', () => { canvas.width = window.innerWidth; canvas.height = window.innerHeight; }, { passive: true });
}

function spawnRain(canvas, n = 60, heavy = false) {
  for (let i = 0; i < n; i++) {
    particles.push({ type: 'rain',
      x: Math.random() * canvas.width, y: Math.random() * canvas.height,
      vy: heavy ? 12 + Math.random() * 8 : 7 + Math.random() * 7,
      vx: 2 + Math.random(), len: heavy ? 14 + Math.random() * 10 : 8 + Math.random() * 8,
      alpha: 0.3 + Math.random() * 0.45 });
  }
}
function spawnLightning(canvas, n = 3) {
  for (let i = 0; i < n; i++) {
    particles.push({ type: 'lightning',
      x: 0.2 + Math.random() * 0.6,
      delay: i * 100 + Math.random() * 300,
      timer: 0, dur: 80 + Math.random() * 60,
      interval: 200 + Math.random() * 350 });
  }
}
function spawnSnow(canvas, n = 55) {
  for (let i = 0; i < n; i++) {
    const r = 2 + Math.random() * 3.5;
    particles.push({ type: 'snow',
      x: Math.random() * canvas.width, y: Math.random() * canvas.height,
      r, vy: 0.5 + Math.random() * 1.2, vx: (Math.random() - 0.5) * 0.5,
      alpha: 0.5 + Math.random() * 0.5, ph: Math.random() * Math.PI * 2 });
  }
}
function spawnStars(canvas, n = 80) {
  for (let i = 0; i < n; i++) {
    particles.push({ type: 'star',
      x: Math.random() * canvas.width, y: Math.random() * canvas.height * 0.75,
      r: 0.5 + Math.random() * 1.5,
      alpha: 0.2 + Math.random() * 0.8,
      spd: 0.008 + Math.random() * 0.014,
      ph: Math.random() * Math.PI * 2 });
  }
}
function spawnClouds(canvas, n = 5, fog = false) {
  for (let i = 0; i < n; i++) {
    particles.push({ type: 'cloud',
      x: -300 + Math.random() * canvas.width,
      y: Math.random() * canvas.height * 0.5,
      w: 200 + Math.random() * 320, h: 80 + Math.random() * 100,
      vx: fog ? 0.12 + Math.random() * 0.2 : 0.25 + Math.random() * 0.3,
      alpha: fog ? 0.05 + Math.random() * 0.05 : 0.08 + Math.random() * 0.08 });
  }
}

function animateCanvas(canvas) {
  const ctx = canvas.getContext('2d');
  function frame() {
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    particles.forEach(p => {
      if (p.type === 'rain') {
        ctx.save();
        ctx.strokeStyle = `rgba(147,197,253,${p.alpha})`;
        ctx.lineWidth = 1.5;
        ctx.beginPath(); ctx.moveTo(p.x, p.y); ctx.lineTo(p.x - p.vx * 2, p.y - p.len);
        ctx.stroke(); ctx.restore();
        p.x += p.vx; p.y += p.vy;
        if (p.y > canvas.height || p.x > canvas.width) { p.x = Math.random() * canvas.width; p.y = -20; }
      } else if (p.type === 'snow') {
        p.ph += 0.014; p.x += Math.sin(p.ph) * 0.4 + p.vx; p.y += p.vy;
        ctx.save(); ctx.beginPath(); ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2);
        ctx.fillStyle = `rgba(255,255,255,${p.alpha})`; ctx.fill(); ctx.restore();
        if (p.y > canvas.height) { p.y = -10; p.x = Math.random() * canvas.width; }
      } else if (p.type === 'star') {
        p.ph += p.spd;
        const a = p.alpha * (0.5 + 0.5 * Math.sin(p.ph));
        ctx.save(); ctx.beginPath(); ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2);
        ctx.fillStyle = `rgba(255,255,255,${a})`; ctx.fill(); ctx.restore();
      } else if (p.type === 'cloud') {
        ctx.save();
        const g = ctx.createRadialGradient(p.x+p.w/2, p.y+p.h/2, 0, p.x+p.w/2, p.y+p.h/2, p.w/1.5);
        g.addColorStop(0, `rgba(200,210,230,${p.alpha*1.4})`);
        g.addColorStop(1, 'rgba(200,210,230,0)');
        ctx.fillStyle = g;
        ctx.beginPath(); ctx.ellipse(p.x+p.w/2, p.y+p.h/2, p.w/2, p.h/2, 0, 0, Math.PI*2);
        ctx.fill(); ctx.restore();
        p.x += p.vx;
        if (p.x > canvas.width + 400) p.x = -400;
      } else if (p.type === 'lightning') {
        p.timer++;
        const rel = (p.timer - p.delay) % p.interval;
        if (p.timer > p.delay && rel < p.dur) {
          const fa = rel < 5 ? rel/5 : rel > p.dur-5 ? (p.dur-rel)/5 : 1;
          ctx.save();
          ctx.strokeStyle = `rgba(255,255,200,${fa * 0.55})`;
          ctx.lineWidth = 2 + Math.random() * 2;
          ctx.shadowColor = 'rgba(255,255,200,0.9)'; ctx.shadowBlur = 18;
          const lx = p.x * canvas.width;
          ctx.beginPath(); ctx.moveTo(lx, 0);
          let cy2 = 0;
          while (cy2 < canvas.height * 0.6) {
            cy2 += 30 + Math.random() * 40;
            ctx.lineTo(lx + (Math.random()-0.5)*40, cy2);
          }
          ctx.stroke(); ctx.restore();
        }
      }
    });
    wxAnimFrame = requestAnimationFrame(frame);
  }
  frame();
}

/* ════════════════════════════════════════════════════
   SMART WEATHER ALERTS
════════════════════════════════════════════════════ */
function smartAlerts(wx) {
  const t    = wx.main.temp;
  const ws   = wx.wind.speed;
  const code = wx.weather[0].id;
  if (code >= 200 && code < 300) toast('⚡ Thunderstorm active — stay safe', 'warn');
  else if (code >= 502 && code < 512) toast('🌧 Heavy rain in this area', 'warn');
  if (t > 37) toast('🌡 Extreme heat — stay hydrated & cool', 'warn');
  if (ws > 14) toast('💨 Strong wind warning', 'warn');
}

/* ════════════════════════════════════════════════════
   LIVE CLOCK
════════════════════════════════════════════════════ */
function startClock(tz) {
  if (clockID) clearInterval(clockID);
  function tick() {
    const now = new Date();
    const ms  = now.getTime() + now.getTimezoneOffset() * 60000 + tz * 1000;
    E.liveClock.textContent = new Date(ms).toLocaleTimeString('en-US', {
      hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: true
    }) + ' local';
  }
  tick();
  clockID = setInterval(tick, 1000);
}

/* ════════════════════════════════════════════════════
   THEME & UNIT
════════════════════════════════════════════════════ */
function applyTheme(t, save = true) {
  theme = t;
  E.html.setAttribute('data-theme', t);
  E.themeIcon.textContent = t === 'dark' ? '🌙' : '☀️';
  if (save) localStorage.setItem(LS.THEME, t);
}
function applyUnit(u) {
  unit = u;
  E.btnC.classList.toggle('active', u === 'metric');
  E.btnF.classList.toggle('active', u === 'imperial');
  localStorage.setItem(LS.UNIT, u);
}
function switchUnit(u) {
  applyUnit(u);
  if (lastCity) doSearch(lastCity);
  else if (lastLat !== null) {
    // Use coords directly
    (async () => {
      try {
        const wx = await fetchCurrentWeather(lastLat, lastLon);
        const fc = await fetchForecast(lastLat, lastLon);
        renderAll(wx, fc, {
          name: wx.name, country: wx.sys.country, lat: lastLat, lon: lastLon
        });
      } catch (err) { handleError(err, 'unit-switch'); }
    })();
  }
}

/* ════════════════════════════════════════════════════
   RECENT CITIES
════════════════════════════════════════════════════ */
function getRecents() {
  try { return JSON.parse(localStorage.getItem(LS.RECENT)) || []; } catch { return []; }
}
function addRecent(city) {
  let r = getRecents().filter(c => c.toLowerCase() !== city.toLowerCase());
  r.unshift(city);
  localStorage.setItem(LS.RECENT, JSON.stringify(r.slice(0, 5)));
  renderRecentChips();
}
function removeRecent(city) {
  localStorage.setItem(LS.RECENT, JSON.stringify(getRecents().filter(c => c !== city)));
  renderRecentChips();
}
function renderRecentChips() {
  const r = getRecents();
  E.recentSec.classList.toggle('hidden', r.length === 0);
  E.recentChips.innerHTML = '';
  r.forEach(city => {
    const chip = document.createElement('div');
    chip.className = 'r-chip';
    chip.innerHTML = `<span class="r-city">${city}</span><button class="r-chip-rm" title="Remove">✕</button>`;
    chip.querySelector('.r-city').addEventListener('click', () => doSearch(city));
    chip.querySelector('.r-chip-rm').addEventListener('click', e => { e.stopPropagation(); removeRecent(city); });
    E.recentChips.appendChild(chip);
  });
}

/* ════════════════════════════════════════════════════
   TOASTS
════════════════════════════════════════════════════ */
function toast(msg, type = 'info') {
  const icons = { success: '✓', error: '✕', warn: '⚠', info: 'ℹ' };
  const div = document.createElement('div');
  div.className = `toast toast-${type}`;
  div.innerHTML = `<span class="toast-ico">${icons[type] || 'ℹ'}</span><span>${msg}</span>`;
  E.toasts.appendChild(div);
  setTimeout(() => {
    div.classList.add('fade-out');
    div.addEventListener('animationend', () => div.remove(), { once: true });
  }, 4500);
}

/* ════════════════════════════════════════════════════
   ERROR HANDLING — clear, user-friendly messages + hints
════════════════════════════════════════════════════ */
function handleError(err, ctx = '') {
  console.error('[AtmosIQ]', ctx, err);
  let msg  = 'Could not load weather data.';
  let hint = 'Press ↺ Retry or search a different city.';

  if (err.message.includes('401')) {
    msg  = 'Invalid API Key.';
    hint = 'Open script.js and replace API_KEY on line 13 with your OpenWeatherMap key.';
  } else if (err.message.includes('Failed to fetch') || err.message.includes('NetworkError')) {
    msg  = 'Network connection failed.';
    hint = 'Check your internet connection, then press ↺ Retry.';
  } else if (err.message.includes('404')) {
    msg  = 'Location not found (404).';
    hint = 'Try a different city name.';
  }

  showError(msg, hint);
  toast(msg, 'error');
}

function showError(msg, hint = '') {
  E.errText.textContent = msg;
  E.errHint.textContent = hint;
  E.errBanner.classList.remove('hidden');
  // Keep splash visible if dashboard never loaded
  if (E.dashboard.classList.contains('hidden')) {
    E.splash.classList.remove('hidden');
  }
}
function clearError() { E.errBanner.classList.add('hidden'); }

/* ════════════════════════════════════════════════════
   UI STATE
════════════════════════════════════════════════════ */
function showSplash(msg) {
  E.splash.classList.remove('hidden');
  E.dashboard.classList.add('hidden');
  if (msg) setSplashSub(msg);
}
function setSplashSub(msg) { if (E.splashSub) E.splashSub.textContent = msg; }
function showDashboard() {
  E.splash.classList.add('hidden');
  E.dashboard.classList.remove('hidden');
  clearError();
}

/* ════════════════════════════════════════════════════
   UTILITY HELPERS
════════════════════════════════════════════════════ */
const unitSym   = () => unit === 'metric' ? '°C' : '°F';
const speedUnit = () => unit === 'metric' ? 'm/s' : 'mph';
const clamp     = v  => Math.max(0, Math.min(100, Math.round(v)));

function utcDate(unix, tzSec) { return new Date((unix + tzSec) * 1000); }

function fmtTime(unix, tz) {
  const d = new Date((unix + tz) * 1000);
  const h = d.getUTCHours(), m = d.getUTCMinutes().toString().padStart(2, '0');
  return `${(h % 12) || 12}:${m} ${h >= 12 ? 'PM' : 'AM'}`;
}

function degToCompass(deg) {
  const dirs = ['N','NNE','NE','ENE','E','ESE','SE','SSE','S','SSW','SW','WSW','W','WNW','NW','NNW'];
  return dirs[Math.round(deg / 22.5) % 16];
}

function beaufort(mps) {
  const B = [[0.3,'Calm'],[1.5,'Light Air'],[3.3,'Light Breeze'],[5.4,'Gentle'],[7.9,'Moderate'],
             [10.7,'Fresh'],[13.8,'Strong'],[17.1,'Near Gale'],[20.7,'Gale'],
             [24.4,'Strong Gale'],[28.4,'Storm'],[32.6,'Violent'],[Infinity,'Hurricane']];
  for (const [lim, lbl] of B) if (mps <= lim) return lbl;
  return 'Hurricane';
}

function uvRisk(uv) {
  if (uv <= 2) return 'Low';
  if (uv <= 5) return 'Moderate';
  if (uv <= 7) return 'High';
  if (uv <= 10) return 'Very High';
  return 'Extreme';
}

function approxUV(lat, clouds) {
  const absLat = Math.abs(lat);
  const base   = absLat < 23.5 ? 10 : absLat < 45 ? 8 : 5;
  const month  = new Date().getMonth();
  const peak   = lat >= 0 ? [5,6,7] : [11,0,1];
  const s      = peak.includes(month) ? base : Math.max(1, base - 3);
  return Math.max(1, Math.round(s * (1 - clouds / 150)));
}

function getFlagEmoji(code) {
  if (!code) return '';
  return [...code.toUpperCase()].map(c => String.fromCodePoint(0x1F1E6 - 65 + c.charCodeAt(0))).join('');
}

/* ── START ── */
init();
