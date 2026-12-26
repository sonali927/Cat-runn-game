'use strict';
(() => {
  const $ = id => document.getElementById(id);
  let armed = false;
  const go = query => setTimeout(() => { location.href = Poki.url('game.html', query); }, 90); // let the click be heard
  function render() {
    const d = CatStore.load();
    const about = { easy: 'Relaxed pace, wide gaps', difficult: 'Quicker, tighter patterns', hard: 'Fast and demanding' };
    const option = (key, m, card) => {
      const b = document.createElement('button');
      b.className = card ? 'btn card' : 'btn';
      b.setAttribute('role', 'radio');
      b.setAttribute('aria-checked', key === d.mode);
      b.dataset.mode = key;
      const stars = `<i class="stars" aria-hidden="true">${'★'.repeat(Object.keys(MODES).indexOf(key) + 1)}</i>`;
      b.innerHTML = stars + (card ? `${m.name}<small>${about[key]}</small><small>Goal ${m.goal} coins · Best ${d.best[key].score}</small>` : m.name);
      b.onclick = () => { CatStore.update(s => { s.mode = key; }); render(); };
      return b;
    };
    document.querySelector('.row.modes').replaceChildren(...Object.entries(MODES).map(([k, m]) => option(k, m)));
    $('cards').replaceChildren(...Object.entries(MODES).map(([k, m]) => option(k, m, true)));
    $('best').textContent = d.best[d.mode].score;
    $('total').textContent = d.total;
    $('last').textContent = `${d.paused ? 'Play Now starts a new run. ' : ''}${d.last ? `Last run (${MODES[d.last.mode].name}): score ${d.last.score}, coins ${d.last.coins}` : 'No runs yet'}`;
    $('resume').hidden = !d.paused;
    for (const k of ['sound', 'music']) {
      $(k).textContent = `${k === 'sound' ? 'Sound' : 'Music'}: ${d[k] ? 'On' : 'Off'}`;
      $(k).setAttribute('aria-pressed', d[k]);
    }
    armed = false;
    $('reset').textContent = 'Reset scores';
  }
  $('start').onclick = $('playLevel').onclick = () => {
    const old = CatStore.load().paused;
    if (old) { // keep the records earned by the run being replaced
      const { coins, points, banked = 0 } = old.run;
      CatStore.record(old.mode, Math.floor(points), coins, coins - banked);
    }
    CatStore.update(d => { d.paused = null; }); Poki.commercialBreak().then(() => go(`mode=${CatStore.load().mode}`)); };
  $('resume').onclick = () => go('resume=1');
  for (const k of ['sound', 'music']) $(k).onclick = () => { CatStore.update(d => { d[k] = !d[k]; }); CatAudio.refresh(); render(); };
  $('export').onclick = () => {
    const { best, last } = CatStore.load();
    const link = document.createElement('a');
    link.href = URL.createObjectURL(new Blob([JSON.stringify({ game: 'CAT RUNN', best, last }, null, 2)], { type: 'application/json' }));
    link.download = 'cat-runn-scores.json';
    link.click();
    setTimeout(() => URL.revokeObjectURL(link.href), 1000);
  };
  $('reset').onclick = () => { // second press confirms
    if (!armed) { armed = true; $('reset').textContent = 'Press again to erase'; return; }
    CatStore.reset();
    render();
  };
  // Screens follow the address hash, so the phone's Back button works
  CatAudio.music(true);
  function show() {
    const name = ['levels', 'settings'].includes(location.hash.slice(1)) ? location.hash.slice(1) : 'home';
    for (const screen of document.querySelectorAll('.screen')) screen.hidden = screen.id !== name;
    document.querySelector('.gear').hidden = name !== 'home';
    render();
  }
  addEventListener('hashchange', show);
  addEventListener('pageshow', show); // also refreshes after the Back button
})();
