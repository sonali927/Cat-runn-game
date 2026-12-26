'use strict';
// Every Poki SDK call goes through here. Without the SDK the game simply carries on.
const Poki = (() => {
  let ready = false, ad = false, wanted = false, sent = false, loaded = false;
  const log = text => console.log(`[Poki] ${text}`); // lets testers follow each ad request
  const safe = fn => { try { return fn(); } catch (e) { console.warn('Poki SDK:', e); } };

  // Sends gameplayStart/Stop only when the state really changes, never during an ad
  function flush() {
    if (!ready || ad || wanted === sent) return;
    sent = wanted;
    safe(() => (sent ? PokiSDK.gameplayStart() : PokiSDK.gameplayStop()));
  }
  function sendLoaded() {
    if (!ready || !loaded) return;
    try { if (sessionStorage.getItem('catRunn_loaded')) return; sessionStorage.setItem('catRunn_loaded', '1'); } catch (e) { /* storage blocked */ }
    safe(() => PokiSDK.gameLoadingFinished());
  }
  function init() {
    if (ready || !window.PokiSDK) return;
    const done = text => { ready = true; log(text); sendLoaded(); flush(); };
    safe(() => PokiSDK.init().then(() => done('SDK initialised'))
      .catch(() => done('SDK init failed, continuing'))); // Poki: continue either way
  }
  const script = document.getElementById('poki-sdk');
  if (window.PokiSDK) init();
  else script?.addEventListener('load', init);

  // Carry Poki's own URL parameters from one page of the game to the other
  function url(page, query = '') {
    const params = new URLSearchParams(location.search);
    params.delete('mode'); params.delete('resume');
    for (const [k, v] of new URLSearchParams(query)) params.set(k, v);
    const text = params.toString();
    return text ? `${page}?${text}` : page;
  }
  // wait for the whole page: some menu links come after this script in game.html
  document.addEventListener('DOMContentLoaded', () => {
    for (const a of document.querySelectorAll('a[href="index.html"]')) a.href = url('index.html');
  });

  // Resolves when the game may continue, whether or not an ad was shown
  function commercialBreak() {
    if (ad) return new Promise(() => {}); // one break at a time: ignore repeat presses
    // Ask even if init() is still pending: the SDK decides, so no request is dropped silently
    if (typeof window.PokiSDK?.commercialBreak !== 'function') {
      log('commercialBreak skipped: SDK script not loaded (blocked or offline)');
      return Promise.resolve();
    }
    log(`commercialBreak requested${ready ? '' : ' before init finished'}`);
    wanted = false;
    flush();
    ad = true;
    return new Promise(resolve => {
      let finished = false, started = false;
      const release = () => { ad = false; CatAudio.setAd(false); };
      const finish = () => {
        if (finished) return;
        finished = true;
        log(started ? 'break finished: an ad was shown' : 'break finished: no ad was shown');
        release();
        resolve();
      };
      // guards only against an SDK that never answers when no ad has begun
      setTimeout(() => { if (!started) finish(); }, 8000);
      const onStart = () => {
        started = true;
        log('ad started');
        if (finished) { ad = true; dispatchEvent(new Event('poki-late-ad')); } // pause again
        CatAudio.setAd(true);
      };
      const settled = () => (finished ? release() : finish());
      const failed = error => { console.warn('[Poki] commercialBreak failed:', error); settled(); };
      try {
        PokiSDK.commercialBreak(onStart).then(settled, failed);
      } catch (e) { failed(e); }
    });
  }

  // While an ad is up, the game ignores keys, taps and clicks
  for (const type of ['keydown', 'keyup', 'pointerdown', 'pointerup', 'click']) {
    addEventListener(type, e => {
      const ours = type.startsWith('key') || e.target.closest?.('canvas, .screen, .panel, #pause, .gear');
      if (ad && ours) { e.preventDefault(); e.stopImmediatePropagation(); }
    }, true);
  }
  // Keep arrows, space and the wheel from scrolling the Poki page
  addEventListener('keydown', e => {
    if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', ' '].includes(e.key) && !e.target.closest?.('button, a')) e.preventDefault();
  });
  addEventListener('wheel', e => {
    const box = e.target.closest?.('.panel');
    const scrolls = el => el && el.scrollHeight > el.clientHeight;
    if (!scrolls(box) && !scrolls(document.documentElement)) e.preventDefault();
  }, { passive: false });

  return {
    url,
    commercialBreak,
    gameplay(on) { if (!ad) { wanted = on; flush(); } },
    busy: () => ad,
    // Call once the listed images have finished (or failed) loading
    preload(files) {
      return Promise.all(files.map(src => new Promise(done => {
        const image = new Image();
        image.onload = image.onerror = done;
        image.src = src;
      }))).then(() => { loaded = true; sendLoaded(); });
    }
  };
})();
