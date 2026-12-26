'use strict';
// Every image a run needs; gameLoadingFinished() waits for these.
(() => {
  const list = (folder, names) => names.map(n => `assets/${folder}/${n}.webp`);
  const count = n => Array.from({ length: n }, (_, i) => i + 1);
  Poki.preload([
    ...list('background', ['street']), ...list('collectibles', ['coin']), ...list('obstacles', ['cone', 'barricade']),
    ...list('powerups', ['shield', 'magnet']), ...list('character', ['mascot']),
    ...list('character/run', count(3).map(n => `run_0${n}`)),
    ...list('character/backfall', count(7).map(n => `backfall_${n}`)),
    ...list('character/turn', ['left', 'right'].flatMap(s => count(3).flatMap(l => count(3).map(r => `${s}_${l}_${r}`))))
  ]);
})();
