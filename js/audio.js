'use strict';
// All sound is synthesized. Without Web Audio every call does nothing.
const CatAudio = (() => {
  // each note: [start Hz, end Hz, delay s, length s, wave, volume]
  const SFX = {
    click: [[660, 880, 0, .06, 'triangle', .2]],
    lane: [[320, 520, 0, .08, 'sine', .18]],
    jump: [[260, 700, 0, .18, 'square', .08]],
    land: [[140, 60, 0, .09, 'sine', .3]],
    coin: [[988, 988, 0, .06, 'square', .07], [1319, 1319, .06, .12, 'square', .07]],
    shield: [[330, 990, 0, .3, 'triangle', .22]],
    break: [[900, 80, 0, .3, 'sawtooth', .16], [1500, 300, 0, .15, 'square', .08]],
    magnet: [[200, 600, 0, .15, 'sawtooth', .09], [200, 600, .15, .15, 'sawtooth', .09]],
    crash: [[180, 40, 0, .35, 'sawtooth', .3], [90, 30, 0, .4, 'square', .2]],
    goal: [523, 659, 784, 1047].map((f, i) => [f, f, i * .12, .22, 'triangle', .22]),
    over: [392, 330, 262, 196].map((f, i) => [f, f, i * .18, .24, 'triangle', .2])
  };
  const MELODY = [523, 0, 659, 784, 0, 659, 587, 0, 440, 0, 523, 659, 0, 587, 494, 0];
  const BASS = [131, 131, 175, 175, 110, 110, 196, 196];
  const STEP = 0.16;
  const AC = window.AudioContext || window.webkitAudioContext;
  let ac = null, voices = 0, timer = null, step = 0, next = 0, wanted = false;
  let prefs = CatStore.load(), adPlaying = false;
  const last = {};

  function tone([from, to, delay, length, type, volume], at = ac.currentTime) {
    if (voices >= 14) return; // cap overlapping sounds
    const osc = ac.createOscillator(), gain = ac.createGain(), start = at + delay;
    osc.type = type;
    osc.frequency.setValueAtTime(from, start);
    osc.frequency.exponentialRampToValueAtTime(to, start + length);
    gain.gain.setValueAtTime(volume, start);
    gain.gain.exponentialRampToValueAtTime(.001, start + length);
    osc.connect(gain).connect(ac.destination);
    voices++;
    osc.onended = () => { voices--; osc.disconnect(); gain.disconnect(); };
    osc.start(start);
    osc.stop(start + length);
  }
  function schedule() {
    if (ac.state !== 'running') return;
    next = Math.max(next, ac.currentTime);
    while (next < ac.currentTime + 0.3) {
      const m = MELODY[step % MELODY.length];
      if (m) tone([m, m, 0, STEP * .9, 'triangle', .07], next);
      if (step % 2 === 0) { const f = BASS[(step / 2) % BASS.length]; tone([f, f, 0, STEP * 1.6, 'sine', .12], next); }
      step++;
      next += STEP;
    }
  }
  function sync() {
    const on = !!ac && !adPlaying && wanted && prefs.music && !document.hidden;
    if (on && !timer) timer = setInterval(schedule, 100);
    else if (!on && timer) { clearInterval(timer); timer = null; }
  }
  // Browsers allow sound only after the player has touched or pressed something
  function unlock() {
    if (!AC) return;
    try {
      ac = ac || new AC();
      if (ac.state === 'suspended' && !adPlaying) ac.resume();
    } catch (e) { ac = null; }
    sync();
  }
  for (const type of ['pointerdown', 'pointerup', 'keydown']) addEventListener(type, unlock, true);
  addEventListener('click', e => { if (e.target.closest?.('button, a')) api.play('click'); });
  document.addEventListener('visibilitychange', sync);

  const api = {
    play(name) {
      if (!ac || adPlaying || ac.state !== 'running' || !prefs.sound || !SFX[name]) return; // no queued-up sounds
      if (ac.currentTime - (last[name] ?? -1) < 0.05) return;
      last[name] = ac.currentTime;
      SFX[name].forEach(note => tone(note));
    },
    setAd(on) { // silence everything while an ad plays
      adPlaying = on;
      if (ac) (on ? ac.suspend() : ac.resume()).catch(() => {});
      sync();
    },
    music(on) { if (on !== wanted) { wanted = on; sync(); } },
    refresh() { prefs = CatStore.load(); sync(); },
    status: () => ({ available: !!AC, state: ac ? ac.state : 'locked', music: !!timer })
  };
  addEventListener('pageshow', () => api.refresh());
  return api;
})();
