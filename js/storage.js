'use strict';
// Everything saved lives under one namespaced key.
const CatStore = (() => {
  const KEY = 'catRunn_v1';
  const num = v => (Number.isFinite(v) && v >= 0 ? v : 0);
  const defaults = () => ({ mode: 'easy', sound: true, music: true, last: null, paused: null, total: 0,
    best: { easy: { score: 0, coins: 0 }, difficult: { score: 0, coins: 0 }, hard: { score: 0, coins: 0 } } });

  function validSession(s) {
    return !!(s && MODES[s.mode] && s.run && ['playing'].includes(s.run.state) && Number.isFinite(s.run.coins) && Number.isFinite(s.run.points) &&
      s.body && s.player && s.world && ['obstacles', 'coins', 'powers'].every(k => Array.isArray(s.world[k])));
  }
  function load() {
    const data = defaults();
    try {
      const saved = JSON.parse(localStorage.getItem(KEY)) || {};
      if (MODES[saved.mode]) data.mode = saved.mode;
      for (const k of ['sound', 'music']) if (typeof saved[k] === 'boolean') data[k] = saved[k];
      for (const m in data.best) for (const k of ['score', 'coins']) data.best[m][k] = num(saved.best?.[m]?.[k]);
      if (saved.last && MODES[saved.last.mode]) data.last = { mode: saved.last.mode, score: num(saved.last.score), coins: num(saved.last.coins) };
      data.total = num(saved.total);
      if (validSession(saved.paused)) data.paused = saved.paused;
    } catch (e) { /* damaged or blocked storage: start from defaults */ }
    return data;
  }
  function write(data) {
    try { localStorage.setItem(KEY, JSON.stringify(data)); return true; } catch (e) { return false; }
  }
  function update(change) { const data = load(); change(data); return write(data); }
  // Safe to call more than once for a run: bests only rise and "last" is replaced
  function record(mode, score, coins, newCoins = 0) {
    update(d => {
      d.total += newCoins; // only coins not already counted for this run
      d.best[mode] = { score: Math.max(d.best[mode].score, score), coins: Math.max(d.best[mode].coins, coins) };
      d.last = { mode, score, coins };
    });
  }
  // Reset records and any paused run; keep the player's settings
  const reset = () => update(d => { const f = defaults(); d.best = f.best; d.total = 0; d.last = null; d.paused = null; });
  return { load, update, record, reset };
})();
