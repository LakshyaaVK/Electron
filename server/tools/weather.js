const axios = require('axios');

/**
 * Uses wttr.in when OpenWeather key is absent — no signup required.
 */
async function getWeatherOpenWeather(city) {
  const key = process.env.OPENWEATHER_API_KEY?.trim();
  if (!key) return null;
  const url = 'https://api.openweathermap.org/data/2.5/weather';
  const { data } = await axios.get(url, {
    params: { q: city, appid: key, units: 'metric' },
    timeout: 12000,
  });
  return {
    success: true,
    source: 'openweather',
    city: data.name || city,
    temp_C: Math.round(data.main?.temp ?? 0),
    feelsLike_C: Math.round(data.main?.feels_like ?? 0),
    description: data.weather?.[0]?.description || '',
    humidity: data.main?.humidity,
    wind_mps: data.wind?.speed,
  };
}

async function getWeatherWttr(city) {
  const c = (city || '').trim();
  const url = `https://wttr.in/${encodeURIComponent(c)}?format=j1`;
  const { data } = await axios.get(url, {
    timeout: 18000,
    headers: { 'User-Agent': 'Mozilla/5.0 (compatible; VoiceAgent/1.0)' },
    validateStatus: (s) => s === 200,
  });
  const cur = data?.current_condition?.[0];
  if (!cur) {
    return { success: false, message: `Could not load weather for "${c}".` };
  }
  const area = data?.nearest_area?.[0];
  const name = area?.areaName?.[0]?.value || c;
  return {
    success: true,
    source: 'wttr.in',
    city: name,
    temp_C: cur.temp_C,
    feelsLike_C: cur.FeelsLikeC,
    description: cur.weatherDesc?.[0]?.value || '',
    humidity: cur.humidity,
    wind_kmph: cur.windspeedKmph,
    observation_time: cur.observation_time,
  };
}

/**
 * @param {{ city?: string }} params
 */
async function getWeather(params) {
  const city = (params?.city || '').trim();
  if (!city) return { success: false, message: 'city is required' };

  try {
    if (process.env.OPENWEATHER_API_KEY?.trim()) {
      const ow = await getWeatherOpenWeather(city);
      if (ow) return ow;
    }
    return await getWeatherWttr(city);
  } catch (e) {
    const primary = String(e.message || e);
    try {
      return await getWeatherWttr(city);
    } catch {
      return { success: false, message: primary };
    }
  }
}

module.exports = { getWeather };
