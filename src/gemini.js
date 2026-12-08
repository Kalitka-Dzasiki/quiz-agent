/*
 * Small Gemini API client for the browser.
 *  - JSON responses (responseMimeType: application/json)
 *  - automatic fallback to another model on overload (500/503), rate limit (429),
 *    unknown model (404) or timeout
 *  - per-model cooldown: each model has its own free-tier limit
 */
(function (root) {
  'use strict';

  const ENDPOINT = 'https://generativelanguage.googleapis.com/v1beta/models/';
  const MODELS = ['gemini-3.1-flash-lite', 'gemini-flash-lite-latest', 'gemini-3.6-flash', 'gemini-flash-latest', 'gemini-3.8-flash'];
  const TIMEOUT_MS = 30000;
  const blockedUntil = {};  // model -> timestamp
  let current = 0;
  let log = () => {};

  const sleep = ms => new Promise(r => setTimeout(r, ms));

  function pickModel() {
    for (let k = 0; k < MODELS.length; k++) {
      const i = (current + k) % MODELS.length;
      if (!(blockedUntil[MODELS[i]] > Date.now())) { current = i; return MODELS[i]; }
    }
    return null;
  }
  function next() { current = (current + 1) % MODELS.length; }

  /** Ask Gemini and return the parsed JSON object. */
  async function generateJSON(apiKey, prompt, { temperature = 0.7, signal } = {}) {
    if (!apiKey) throw new Error('No Gemini API key. Add it in Settings.');
    let thinking = true;
    for (let attempt = 0; attempt < 25; attempt++) {
      const model = pickModel();
      if (!model) {
        const wait = Math.min(...Object.values(blockedUntil)) - Date.now();
        if (wait > 10 * 60 * 1000) throw new Error('Daily free Gemini quota is used up for all models. Try again tomorrow.');
        log(`All models are rate-limited, waiting ${Math.ceil(wait / 1000)} s…`);
        await sleep(wait + 500);
        continue;
      }
      const config = { responseMimeType: 'application/json', temperature };
      if (thinking) config.thinkingConfig = { thinkingLevel: 'low' };

      const ctrl = new AbortController();
      const stop = () => ctrl.abort();
      if (signal) signal.addEventListener('abort', stop, { once: true });
      const timer = setTimeout(stop, TIMEOUT_MS);
      let res;
      try {
        res = await fetch(`${ENDPOINT}${model}:generateContent?key=${encodeURIComponent(apiKey)}`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ contents: [{ parts: [{ text: prompt }] }], generationConfig: config }),
          signal: ctrl.signal,
        });
      } catch (e) {
        if (signal && signal.aborted) throw new Error('Cancelled');
        log(`${model} did not answer in ${TIMEOUT_MS / 1000} s, trying another model`);
        next();
        continue;
      } finally {
        clearTimeout(timer);
        if (signal) signal.removeEventListener('abort', stop);
      }

      if (res.status === 429) {
        const text = await res.text();
        const daily = /PerDay|per day/i.test(text);
        const retry = Number((text.match(/"retryDelay":\s*"(\d+)/) || [])[1] || 60);
        blockedUntil[model] = Date.now() + (daily ? 24 * 3600e3 : (retry + 2) * 1000);
        log(`${model}: rate limit${daily ? ' (daily)' : ''}, switching model`);
        next();
        continue;
      }
      if (res.status === 500 || res.status === 503) { log(`${model} is overloaded, switching model`); next(); await sleep(1000); continue; }
      if (res.status === 404) { blockedUntil[model] = Date.now() + 24 * 3600e3; next(); continue; }
      if (res.status === 400 || res.status === 403) {
        const text = await res.text();
        if (/API key/i.test(text)) throw new Error('The API key is not valid. Check it in Settings.');
        if (res.status === 400 && thinking && /thinking/i.test(text)) { thinking = false; continue; }
        throw new Error(`Gemini ${res.status}: ${text.slice(0, 200)}`);
      }
      if (!res.ok) throw new Error(`Gemini ${res.status}: ${(await res.text()).slice(0, 200)}`);

      const data = await res.json();
      const text = ((data.candidates || [])[0]?.content?.parts || []).map(p => p.text || '').join('');
      try {
        return JSON.parse(text);
      } catch (e) {
        log(`${model} returned invalid JSON, retrying`);
        next();
      }
    }
    throw new Error('Gemini did not return a usable answer. Try again later.');
  }

  root.Gemini = { generateJSON, MODELS, setLogger: fn => { log = fn || (() => {}); } };
})(typeof window !== 'undefined' ? window : globalThis);
