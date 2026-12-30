(function () {
  'use strict';

  // ------------ CONFIG ------------
  const apiKey = '14eae742e9a0756609a6a79ba9b21d79';
  const geoCacheKey = 'geoCache_v1';
  const unitKey = 'unit';
  const langKey = 'lang';
  const themeKey = 'theme';
  const modeKey = 'mode';
  const apiBase = 'https://api.openweathermap.org';
  const UI = { CELSIUS: 'metric', FAHRENHEIT: 'imperial' };
  const DAILY_FORECAST_DAYS = 10;

  const supportedLangs = [
    { code: 'en', name: 'English' },
    { code: 'fr', name: 'Français' },
    { code: 'es', name: 'Español' },
    { code: 'de', name: 'Deutsch' },
    { code: 'it', name: 'Italiano' },
    { code: 'ru', name: 'Русский' },
    { code: 'zh_cn', name: '中文' },
    { code: 'ar', name: 'العربية' },
    { code: 'ja', name: '日本語' },
    { code: 'pt', name: 'Português' },
    { code: 'tr', name: 'Türkçe' },
    { code: 'nl', name: 'Nederlands' },
    { code: 'hi', name: 'हिन्दी' },
    { code: 'id', name: 'Bahasa Indonesia' },
    { code: 'pl', name: 'Polski' },
    { code: 'el', name: 'Ελληνικά' },
    { code: 'he', name: 'עברית' },
    { code: 'th', name: 'ไทย' },
    { code: 'vi', name: 'Tiếng Việt' },
    { code: 'kr', name: '한국어' },
    { code: 'se', name: 'Svenska' }
  ];

  // ------------ STATE ------------
  let displayUnit = localStorage.getItem(unitKey) || UI.CELSIUS;
  let lang = localStorage.getItem(langKey) || 'en';
  let theme = localStorage.getItem(themeKey) || 'theme-default';
  let mode = localStorage.getItem(modeKey) || 'light';
  let currentLat = null;
  let currentLon = null;
  let geoCache = JSON.parse(localStorage.getItem(geoCacheKey) || '{}');
  let serverData = null;
  let hourlyChart = null;
  let dailyChart = null;

  // ------------ DOM ELEMENTS ------------
  const $ = window.jQuery;
  const el = {
    cityInput: $("#city"),
    langInput: $("#language"),
    themeSelect: $("#theme-picker"),
    goBtn: $("#goBtn"),
    locBtn: $("#locBtn"),
    tempToggleBtn: $("#tempToggleBtn"),
    modeToggleBtn: $("#modeToggleBtn"),
    weatherInfo: $("#weather-info"),
    hourlyForecast: $("#hourly-forecast"),
    weeklyForecast: $("#weekly-forecast"),
    speechBtn: $("#speechBtn") // speech recognition
  };

  // ------------ UTILITIES ------------
  function cToF(c) { return (c * 9 / 5 + 32); }
  function mpsToMph(ms) { return (ms * 2.2369362920544); }
  function fmtTemp(val) { if (!val && val !== 0) return 'N/A'; return displayUnit === UI.CELSIUS ? `${Math.round(val)}°C` : `${Math.round(cToF(val))}°F`; }
  function fmtWind(val) { if (!val && val !== 0) return 'N/A'; return displayUnit === UI.CELSIUS ? `${val.toFixed(1)} m/s` : `${mpsToMph(val).toFixed(1)} mph`; }
  function fmtPrecipitationProbability(value) {
    return Number.isFinite(value) ? `${Math.round(value * 100)}%` : 'N/A';
  }
  function getPrecipitationValue(value) {
    if (Number.isFinite(value)) return { amount: value, unit: 'mm' };
    if (Number.isFinite(value?.['1h'])) return { amount: value['1h'], unit: 'mm/h' };
    return null;
  }
  function formatPrecipitation(record) {
    const precipitation = getPrecipitationValue(record.precipitation);
    if (precipitation) return `Precipitation: ${precipitation.amount.toFixed(1)} ${precipitation.unit}`;

    const rain = getPrecipitationValue(record.rain);
    const snow = getPrecipitationValue(record.snow);
    const details = [];
    if (rain) details.push(`Rain: ${rain.amount.toFixed(1)} ${rain.unit}`);
    if (snow) details.push(`Snow: ${snow.amount.toFixed(1)} ${snow.unit}`);
    return details.length ? details.join(' / ') : null;
  }
  function fmtTime(ts) { return new Date(ts * 1000).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }); }
  function getIconUrl(icon) { return `https://openweathermap.org/img/wn/${icon}@2x.png`; }
  async function fetchJSON(url, timeoutMs = 10000) {
    const controller = timeoutMs > 0 ? new AbortController() : null;
    const timeoutId = controller
      ? setTimeout(() => controller.abort(), timeoutMs)
      : null;

    try {
      const res = await fetch(url, controller ? { signal: controller.signal } : {});
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      return await res.json();
    } catch (error) {
      if (controller && error.name === 'AbortError') {
        throw new Error(`Request timed out after ${timeoutMs / 1000} seconds`);
      }
      throw error;
    } finally {
      if (timeoutId) clearTimeout(timeoutId);
    }
  }
  function saveGeoCache() { try { localStorage.setItem(geoCacheKey, JSON.stringify(geoCache)); } catch (e) { } }

  // ------------ AQI LABELS ------------
  function getAQILabel(aqi) {
    switch (aqi) {
      case 1: return { label: "Good", color: "aqi-good" };
      case 2: return { label: "Fair", color: "aqi-fair" };
      case 3: return { label: "Moderate", color: "aqi-moderate" };
      case 4: return { label: "Poor", color: "aqi-poor" };
      case 5: return { label: "Very Poor", color: "aqi-very-poor" };
      default: return { label: "Unknown", color: "aqi-unknown" };
    }
  }

  // ------------ THEME & MODE ------------
  function applyTheme(themeName) {
    document.body.classList.remove('theme-default','theme-blue','theme-green','theme-sunny');
    document.body.classList.add(themeName);
    localStorage.setItem(themeKey, themeName);
  }
  applyTheme(theme);
  el.themeSelect.on('change', () => { theme = el.themeSelect.val(); applyTheme(theme); });

  function applyMode(modeName) {
    document.body.classList.remove('light-mode','dark-mode');
    document.body.classList.add(modeName+'-mode');
    localStorage.setItem(modeKey, modeName);
  }
  applyMode(mode);
  el.modeToggleBtn.on('click', () => { mode = mode === 'light' ? 'dark' : 'light'; applyMode(mode); });

  // ------------ LANGUAGE PICKER ------------
  el.langInput.empty();
  supportedLangs.forEach(({ code, name }) => {
    el.langInput.append($('<option>', { value: code, text: name }));
  });
  function applyLanguage() { el.langInput.val(lang); localStorage.setItem(langKey, lang); }
  applyLanguage();
  el.langInput.on('change', () => { lang = el.langInput.val(); applyLanguage(); if(currentLat && currentLon) updateWeather(currentLat, currentLon); });

  // ------------ CITY AUTOCOMPLETE ------------
  el.cityInput.autocomplete({
    source: async (request, response) => {
      try {
        const data = await fetchJSON(`${apiBase}/geo/1.0/direct?q=${encodeURIComponent(request.term)}&limit=5&appid=${apiKey}&lang=${lang}`);
        response(data.map(c => `${c.name}${c.state? ', '+c.state: ''}, ${c.country}`));
      } catch { response([]); }
    },
    minLength: 2,
    select: async (_, ui) => {
      const cityName = ui.item.value;
      const cached = geoCache[cityName];
      if (cached) return updateWeather(cached.lat, cached.lon);

      try {
        const data = await fetchJSON(`${apiBase}/geo/1.0/direct?q=${encodeURIComponent(cityName)}&limit=1&appid=${apiKey}&lang=${lang}`);
        if (data.length) {
          const { lat, lon } = data[0];
          geoCache[cityName] = { lat, lon };
          saveGeoCache();
          updateWeather(lat, lon);
        }
      } catch { }
    }
  });

  // ------------ WEATHER FETCH ------------
  function oneCallURL(
    endpoint,
    lat,
    lon,
    count,
    start,
    includeLang = true,
    appidLast = false
  ) {
    const params = new URLSearchParams({
      lat: String(lat),
      lon: String(lon),
      units: 'metric'
    });
    if (!appidLast) params.set('appid', apiKey);
    if (includeLang) params.set('lang', lang);
    if (count) params.set('cnt', String(count));
    if (start) params.set('start', String(start));
    if (appidLast) params.set('appid', apiKey);
    return `${apiBase}/data/4.0/onecall/${endpoint}?${params}`;
  }

  async function fetchTimeline(url, count, timeoutMs = 10000) {
    const records = [];
    let nextURL = url;

    while (nextURL && records.length < count) {
        const page = await fetchJSON(nextURL, timeoutMs);
        records.push(...page.data);

        if (page.next) {
            const next = new URL(page.next, url);
            next.protocol = 'https:';
            nextURL = next.toString();
        } else {
            nextURL = null;
        }
    }

    return records.slice(0, count);
}

  function isRetryableWeatherError(error) {
    return /HTTP (408|429|5\d\d)|Request timed out/.test(error.message || '');
  }

  async function fetchTimelineWithRetry(url, count, attempts = 2, timeoutMs = 10000) {
    let lastError;

    for (let attempt = 1; attempt <= attempts; attempt++) {
      try {
        return await fetchTimeline(url, count, timeoutMs);
      } catch (error) {
        lastError = error;
        if (attempt === attempts || !isRetryableWeatherError(error)) throw error;
        await new Promise(resolve => setTimeout(resolve, attempt * 500));
      }
    }

    throw lastError;
  }

  async function fetchWeather(lat, lon, onCurrent, onAQI) {
    const now = new Date();
    const startOfUtcDay = Math.floor(
      Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()) / 1000
    );
    const currentURL = oneCallURL('current', lat, lon);
    const hourlyURL = oneCallURL('timeline/1h', lat, lon);
    const dailyURL = oneCallURL(
      'timeline/1day',
      lat,
      lon,
      DAILY_FORECAST_DAYS,
      startOfUtcDay,
      false,
      true
    );
    const aqiURL = `${apiBase}/data/2.5/air_pollution?lat=${lat}&lon=${lon}&appid=${apiKey}`;

    const currentPromise = fetchJSON(currentURL);
    const hourlyPromise = fetchTimeline(hourlyURL, 25);
    const dailyPromise = fetchTimelineWithRetry(
      dailyURL,
      DAILY_FORECAST_DAYS,
      2,
      0
    );
    const aqiPromise = fetchJSON(aqiURL);

    if (onAQI) {
      aqiPromise
        .then(aqi => onAQI(aqi))
        .catch(error => {
          console.error('Could not load air quality immediately:', error);
        });
    }

    const currentResponse = await currentPromise;
    const current = currentResponse.data[0];
    if (!current) throw new Error('One Call API 4.0 returned no current weather data');
    if (onCurrent) onCurrent(current);

    const [hourlyResult, dailyResult, aqiResult] = await Promise.allSettled([
      hourlyPromise,
      dailyPromise,
      aqiPromise
    ]);

    const hourly = hourlyResult.status === 'fulfilled' ? hourlyResult.value : [];
    const daily = dailyResult.status === 'fulfilled' ? dailyResult.value : [];
    const aqi = aqiResult.status === 'fulfilled' ? aqiResult.value : null;
    const errors = [
      ['Hourly forecast', hourlyResult],
      ['Daily forecast', dailyResult],
      ['Air quality', aqiResult]
    ].filter(([, result]) => result.status === 'rejected')
      .map(([label, result]) => `${label}: ${result.reason.message}`);

    if (dailyResult.status === 'fulfilled' && !daily.length) {
      errors.push('Daily forecast: One Call API 4.0 returned no daily records');
    }

    const alertIds = [...new Set(current.alerts || [])];
    const alerts = await Promise.all(alertIds.map(async id => {
      const alertURL = `${apiBase}/data/4.0/onecall/alert/${encodeURIComponent(id)}?appid=${apiKey}`;
      try {
        const alertResponse = await fetchJSON(alertURL);
        return alertResponse.data?.[0] || alertResponse;
      } catch (error) {
        console.error(`Could not load weather alert ${id}:`, error);
        return null;
      }
    }));

    const weather = { current, hourly, daily, alerts: alerts.filter(Boolean) };
    return { weather, aqi, errors };
  }

  // ------------ RENDER MAIN WEATHER ------------
  function renderMain(current, aqi) {
    const aqiValue = aqi?.list?.[0]?.main?.aqi;
    const aqiInfo = getAQILabel(aqiValue);

    el.weatherInfo.html(`
      <div class="card p-3 mb-3">
        <div class="d-flex align-items-center gap-3">
          <img src="${getIconUrl(current.weather[0].icon)}" alt="">
          <h5>${current.weather[0].description}</h5>
        </div>
        <p>Temperature: ${fmtTemp(current.temp)}</p>
        <p>Feels like: ${fmtTemp(current.feels_like)}</p>
        <p>Wind: ${fmtWind(current.wind_speed)}</p>
        <p>Humidity: ${current.humidity}%</p>
        <p>Pressure: ${current.pressure} hPa</p>
        <p>Visibility: ${current.visibility ? (current.visibility/1000).toFixed(1)+' km' : 'N/A'}</p>
        <p>UV Index: ${current.uvi?.toFixed(1) || 'N/A'}</p>
        <p>Dew point: ${fmtTemp(current.dew_point)}</p>
        <p>Current precipitation: ${formatPrecipitation(current) || 'None'}</p>
        <p>Air Quality:
          <span class="aqi-badge ${aqiInfo.color}">${aqiInfo.label} (${aqiValue ?? "N/A"})</span>
        </p>
        <p>Sunrise: ${fmtTime(current.sunrise)} | Sunset: ${fmtTime(current.sunset)}</p>
      </div>
    `);
  }

  // ------------ FORECASTS & CHARTS ------------
  function createForecastCard({ title, icon, temp, extra }) {
    const card = document.createElement('div');
    card.className = 'forecast-card';
    if (title) card.innerHTML += `<div>${title}</div>`;
    if (icon) card.innerHTML += `<img src="${getIconUrl(icon)}">`;
    if (temp) card.innerHTML += `<div>${temp}</div>`;
    if (extra) card.innerHTML += `<small>${extra}</small>`;
    return card;
  }

  async function renderForecasts(weather) {
    const hourlyNext24 = weather.hourly.slice(1, 25);
    const dailyNext10 = weather.daily.slice(0, DAILY_FORECAST_DAYS);

    el.hourlyForecast.empty();
    if (hourlyNext24.length) {
      hourlyNext24.forEach(h =>
        el.hourlyForecast.append(createForecastCard({
        title: new Date(h.dt * 1000).toLocaleTimeString([], { hour: '2-digit' }),
        icon: h.weather[0].icon,
        temp: fmtTemp(h.temp),
        extra: `Precipitation chance: ${fmtPrecipitationProbability(h.pop)}<br>${formatPrecipitation(h) || (h.pop === 0 ? 'Amount: 0 mm' : 'Amount: N/A')}`
        }))
      );
    } else {
      el.hourlyForecast.text('Hourly forecast unavailable.');
    }

    el.weeklyForecast.empty();
    if (dailyNext10.length) {
      dailyNext10.forEach(d =>
        el.weeklyForecast.append(createForecastCard({
        title: new Date(d.dt * 1000).toLocaleDateString([], { weekday: 'short' }),
        icon: d.weather[0].icon,
        temp: fmtTemp(d.temp.day),
        extra: `Min: ${fmtTemp(d.temp.min)} / Max: ${fmtTemp(d.temp.max)}<br>Precipitation chance: ${fmtPrecipitationProbability(d.pop)}<br>${formatPrecipitation(d) || (d.pop === 0 ? 'Amount: 0 mm' : 'Amount: N/A')}`
        }))
      );
    } else {
      el.weeklyForecast.text('Daily forecast unavailable.');
    }

    await loadChartJS();

    const hourlyLabels = hourlyNext24.map(h => new Date(h.dt * 1000).getHours());
    const hourlyTemps = hourlyNext24.map(h => displayUnit === UI.CELSIUS ? h.temp : cToF(h.temp));
    const hourlyFeelsLikeTemps = hourlyNext24.map(h =>
      displayUnit === UI.CELSIUS ? h.feels_like : cToF(h.feels_like)
    );
    const hourlyDewPointTemps = hourlyNext24.map(h =>
      displayUnit === UI.CELSIUS ? h.dew_point : cToF(h.dew_point)
    );
    const dailyLabels = dailyNext10.map(d => new Date(d.dt * 1000).toLocaleDateString([], { weekday: 'short' }));
    const dailyMinTemps = dailyNext10.map(d => displayUnit === UI.CELSIUS ? d.temp.min : cToF(d.temp.min));
    const dailyDayTemps = dailyNext10.map(d => displayUnit === UI.CELSIUS ? d.temp.day : cToF(d.temp.day));
    const dailyMaxTemps = dailyNext10.map(d => displayUnit === UI.CELSIUS ? d.temp.max : cToF(d.temp.max));

    if (hourlyChart) hourlyChart.destroy();
    hourlyChart = hourlyTemps.length ? new Chart(document.getElementById('hourlyChart').getContext('2d'), {
      type: 'line',
      data: {
        labels: hourlyLabels,
        datasets: [
          { label: 'Temperature', data: hourlyTemps, borderColor: '#ff7043', backgroundColor: 'rgba(255,112,67,0.1)', tension: 0.2 },
          { label: 'Feels Like', data: hourlyFeelsLikeTemps, borderColor: '#36A2EB', backgroundColor: 'rgba(54,162,235,0.1)', tension: 0.2 },
          { label: 'Dew Point', data: hourlyDewPointTemps, borderColor: '#9C27B0', backgroundColor: 'rgba(156,39,176,0.1)', tension: 0.2 }
        ]
      },
      options: { responsive: true, plugins: { legend: { display: true } } }
    }) : null;

    if (dailyChart) dailyChart.destroy();
    dailyChart = dailyDayTemps.length ? new Chart(document.getElementById('dailyChart').getContext('2d'), {
      type: 'line',
      data: {
        labels: dailyLabels,
        datasets: [
          { label: 'Min', data: dailyMinTemps, borderColor: '#36A2EB', backgroundColor: 'rgba(54,162,235,0.1)', tension: 0.2 },
          { label: 'Day', data: dailyDayTemps, borderColor: '#ff7043', backgroundColor: 'rgba(255,112,67,0.1)', tension: 0.2 },
          { label: 'Max', data: dailyMaxTemps, borderColor: '#ffca28', backgroundColor: 'rgba(255,202,40,0.1)', tension: 0.2 }
        ]
      },
      options: { responsive: true, plugins: { legend: { display: true } } }
    }) : null;
  }

  async function loadChartJS() {
    if (window.Chart) return;
    return new Promise((res, rej) => {
      const s = document.createElement('script');
      s.src = "https://cdn.jsdelivr.net/npm/chart.js";
      s.onload = res;
      s.onerror = rej;
      document.body.appendChild(s);
    });
  }

  // ------------ WEATHER ALERTS ------------
  function escapeHTML(value) {
    return String(value).replace(/[&<>"']/g, char => ({
      '&': '&amp;',
      '<': '&lt;',
      '>': '&gt;',
      '"': '&quot;',
      "'": '&#39;'
    })[char]);
  }

  function getAlertDescription(alert) {
    if (!Array.isArray(alert.description)) return alert.description || '';

    const localized = alert.description.find(item =>
      item.language?.toLowerCase().startsWith(lang.toLowerCase())
    );
    const english = alert.description.find(item =>
      item.language?.toLowerCase().startsWith('en')
    );
    return (localized || english || alert.description[0])?.description || '';
  }

  function renderAlerts(alerts) {
    if (!alerts || !alerts.length) return;
    el.weatherInfo.prepend(
      `<div id="weather-alerts">
        <h5>Weather Alerts</h5>
        ${alerts.map(alert => `
          <div class="alert alert-warning mb-2">
            <strong>${escapeHTML(alert.event || 'Weather alert')}</strong><br>
            <small>${new Date(alert.start * 1000).toLocaleString()} - ${new Date(alert.end * 1000).toLocaleString()}</small><br>
            <span>${escapeHTML(getAlertDescription(alert)).replace(/\n/g, '<br>')}</span>
            ${alert.sender_name ? `<div><em>Source: ${escapeHTML(alert.sender_name)}</em></div>` : ''}
          </div>`).join('')}
      </div>`
    );
  }

  // ------------ UPDATE WEATHER ------------
  async function updateWeather(lat, lon) {
    currentLat = lat;
    currentLon = lon;
    try {
      let currentWeather = null;
      let latestAQI = null;

      serverData = await fetchWeather(
        lat,
        lon,
        current => {
          currentWeather = current;
          renderMain(current, latestAQI);
        },
        aqi => {
          latestAQI = aqi;
          if (currentWeather) renderMain(currentWeather, latestAQI);
        }
      );
      renderMain(serverData.weather.current, serverData.aqi);
      if (serverData.weather.alerts && serverData.weather.alerts.length) renderAlerts(serverData.weather.alerts);
      await renderForecasts(serverData.weather);
      if (serverData.errors.length) {
        el.weatherInfo.prepend(
          `<div class="alert alert-warning" role="status">${serverData.errors.map(escapeHTML).join('<br>')}</div>`
        );
      }
    } catch (e) {
      console.error(e);
      el.weatherInfo.html(`<div class="alert alert-danger" role="alert">Unable to load weather: ${escapeHTML(e.message)}</div>`);
    }
  }

  // ------------ EVENT LISTENERS ------------
  el.goBtn.on('click', async () => {
    const city = el.cityInput.val();
    if (!city) return alert("Enter a city");

    const cached = geoCache[city];
    if (cached) return updateWeather(cached.lat, cached.lon);

    try {
      const data = await fetchJSON(`${apiBase}/geo/1.0/direct?q=${encodeURIComponent(city)}&limit=1&appid=${apiKey}&lang=${lang}`);
      if (data.length) {
        const { lat, lon } = data[0];
        geoCache[city] = { lat, lon };
        saveGeoCache();
        updateWeather(lat, lon);
      } else alert("City not found");
    } catch (e) { console.error(e); }
  });

  el.locBtn.on('click', () => {
    if (!navigator.geolocation) return alert("Geolocation not supported");
    navigator.geolocation.getCurrentPosition(
      pos => updateWeather(pos.coords.latitude, pos.coords.longitude),
      () => alert("Cannot get location")
    );
  });

  el.tempToggleBtn.on('click', () => {
    displayUnit = displayUnit === UI.CELSIUS ? UI.FAHRENHEIT : UI.CELSIUS;
    localStorage.setItem(unitKey, displayUnit);
    if (currentLat && currentLon) updateWeather(currentLat, currentLon);
  });

  // ------------ SPEECH RECOGNITION ------------
  (function initUnifiedSpeechRecognition() {
    if (!el.speechBtn.length) return;

    const SpeechRecognition = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!SpeechRecognition) {
      el.speechBtn.on("click", () => alert("Speech recognition not supported."));
      return;
    }

    const recognition = new SpeechRecognition();
    recognition.interimResults = false;
    recognition.maxAlternatives = 1;
    recognition.continuous = false;

    const speechLangMap = {
      en: "en-US", fr: "fr-FR", es: "es-ES", de: "de-DE", it: "it-IT",
      ru: "ru-RU", zh_cn: "zh-CN", ar: "ar-SA", ja: "ja-JP", pt: "pt-PT",
      tr: "tr-TR", nl: "nl-NL", hi: "hi-IN", id: "id-ID", pl: "pl-PL",
      el: "el-GR", he: "he-IL", th: "th-TH", vi: "vi-VN", kr: "ko-KR",
      se: "sv-SE"
    };
    function updateRecognitionLang() { recognition.lang = speechLangMap[lang] || "en-US"; }
    updateRecognitionLang();
    el.langInput.on("change", () => { lang = el.langInput.val(); updateRecognitionLang(); });

    el.speechBtn.on("click", () => {
      try { el.speechBtn.text("🎧 Listening..."); el.speechBtn.prop("disabled", true); recognition.start(); }
      catch (err) { console.error(err); resetSpeechBtn(); }
    });

    recognition.onresult = (event) => {
      const spokenText = event.results[0][0].transcript.trim();
      if (spokenText) { el.cityInput.val(spokenText); el.goBtn.click(); }
    };

    recognition.onerror = (event) => { alert("Speech error: " + event.error); resetSpeechBtn(); }
    recognition.onend = resetSpeechBtn;
    function resetSpeechBtn() { el.speechBtn.text("🎤 Speak"); el.speechBtn.prop("disabled", false); }
  })();

  // ------------ INIT ------------
  window.WeatherApp = { updateWeather };
  function fetchWeatherData() { if(currentLat && currentLon) updateWeather(currentLat, currentLon); }
  setInterval(fetchWeatherData, 600000);
  })();