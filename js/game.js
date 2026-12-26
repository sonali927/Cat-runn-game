'use strict';
(() => {
  const CONFIG = {
    background: 'assets/background/street.webp',
    art: { w: 1672, h: 941, cx: 834, horizon: 446, ground: 800 }, // measured from street.webp
    laneRate: 7,        // lane changes per second
    camera: 8,
    laneSpacing: 0.78,  // lane centre to lane centre; leaves a shoulder beside each yellow line
    laneLean: 0.07      // radians; how far the cat angles toward the horizon in side lanes
  };
  const canvas = document.getElementById('game');
  const ctx = canvas.getContext('2d');
  const cat = new CatAnimator();
  const bg = new Image();
  let bgStatus = 'loading';
  bg.onload = () => { bgStatus = 'loaded'; };
  bg.onerror = () => { bgStatus = 'fallback'; };
  bg.src = CONFIG.background;

  const world = new World();
  const JUMP = 3.3, GRAVITY = 9.5, BUFFER = 0.15;
  const query = new URLSearchParams(location.search);
  const stored = CatStore.load();
  const session = query.has('resume') ? stored.paused : null;
  const modeKey = session?.mode || (MODES[query.get('mode')] ? query.get('mode') : stored.mode);
  const mode = MODES[modeKey];
  let paused = false, shake = 0, confettiAt = 0;
  const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const $ = id => document.getElementById(id);
  world.cfg = { ...mode };
  const fresh = () => ({ state: 'playing', coins: 0, points: 0, combo: 0, comboLeft: 0, shield: 0, magnet: 0, endless: false, speed: mode.speed, overFor: 0, moved: 0, banked: 0 });
  const run = fresh();
  let best = stored.best[modeKey].score;
  const goalBox = document.getElementById('goal');
  const body = { h: 0, vy: 0, buffer: 0 };
  const view = { px: (l, z) => px(l, z), py: z => py(z), scale: z => scale(z), get laneW() { return laneW; }, get width() { return W; } };
  const score = () => Math.floor(run.points);
  const multiplier = () => mode.multiplier * (1 + Math.min(SCORE.maxComboBonus, Math.floor(run.combo / SCORE.comboStep)));
  const say = (text, color) => world.burst({ lane: player.x, h: body.h + 0.2 }, text, color);

  function jump() {
    if (run.state !== 'playing') return restart();
    body.buffer = BUFFER; // pressed just before landing still counts
  }
  function releaseJump() { if (body.vy > 1.5) body.vy = 1.5; } // short press, short hop
  function restart() {
    if (run.state === 'over' && run.overFor < FALL_DURATION) return;
    goalBox.hidden = true;
    $('over').hidden = true;
    confettiAt = 0;
    shake = 0;
    paused = false;
    world.cfg = { ...mode };
    world.reset();
    cat.reset();
    Object.assign(run, fresh());
    Object.assign(body, { h: 0, vy: 0, buffer: 0 });
    Object.assign(player, { target: 0, from: 0, x: 0, t: 1, queued: 0 });
  }

  function updateBody(dt) {
    if (body.buffer > 0 && body.h === 0) { body.vy = JUMP; CatAudio.play('jump'); body.buffer = 0; }
    body.buffer -= dt;
    if (body.h > 0 || body.vy > 0) {
      body.vy -= GRAVITY * dt;
      body.h = Math.max(0, body.h + body.vy * dt);
      if (body.h === 0) { body.vy = 0; CatAudio.play('land'); }
    }
  }

  // Records the run and removes any paused copy of it
  function finish() {
    best = Math.max(best, score());
    CatStore.record(modeKey, score(), run.coins, run.coins - (run.banked || 0));
    run.banked = run.coins;
    CatStore.update(d => { d.paused = null; });
    // so that reloading a resumed run's page keeps its mode, not the menu's
    try { history.replaceState(null, '', Poki.url(location.pathname, `mode=${modeKey}`)); } catch (e) { /* not allowed here */ }
  }
  const results = () => `<span class="badge">${mode.name} mode</span><span class="tiles">` +
    [['Score', score()], ['Coins', run.coins], ['Best', best]].map(([k, v]) => `<span class="tile">${k}<b>${v}</b></span>`).join('') + '</span>';
  function showOver() {
    CatAudio.play('over');
    $('final').innerHTML = results();
    $('over').hidden = false;
    $('again').focus();
  }
  function saveSession() {
    if (run.state !== 'playing') return;
    const { obstacles, coins, powers, next, powerIn, cfg } = world;
    CatStore.update(d => { d.paused = { mode: modeKey, run, body, player, distance, world: { obstacles, coins, powers, next, powerIn, cfg } }; });
  }
  // gameplayStart waits for the player's first input on this page
  let engaged = false;
  const syncPoki = () => Poki.gameplay(engaged && !paused && run.state === 'playing' && !document.hidden);
  for (const type of ['keydown', 'pointerdown']) addEventListener(type, e => {
    if (type === 'keydown' || e.target.closest('canvas, .panel')) engaged = true;
  }, true);
  // A break first, then carry on: only used when heading back into gameplay
  const afterBreak = next => Poki.commercialBreak().then(() => {
    next();
    if (document.hidden) setPaused(true); // the player left during the break
    syncPoki();
  });
  const resume = () => {
    if (paused && run.state === 'playing') afterBreak(() => { if (!document.hidden) setPaused(false); });
  };
  const togglePause = () => (paused ? resume() : setPaused(true));

  function setPaused(on) {
    if (run.state !== 'playing' || on === paused) return;
    paused = on;
    startX = null;
    body.buffer = 0;
    $('paused').hidden = !on;
    if (on) { saveSession(); $('unpause').focus(); }
    else { CatStore.update(d => { d.paused = null; }); $('pause').blur(); document.activeElement?.blur(); }
    syncPoki();
  }
  // react as soon as the finger lands; detail 0 is a keyboard press of the button
  $('pause').onpointerdown = e => { e.preventDefault(); togglePause(); };
  $('pause').onclick = e => { if (e.detail === 0) togglePause(); };
  // an ad that begins late must not cover a running game
  addEventListener('poki-late-ad', () => setPaused(true));
  $('unpause').onclick = resume;
  $('again').onclick = () => afterBreak(restart);
  $('end').onclick = () => { // ends on request, without the crash animation
    finish();
    run.state = 'over'; run.overFor = FALL_DURATION; paused = false;
    $('paused').hidden = true;
    showOver();
  };
  addEventListener('pagehide', () => { saveSession(); Poki.gameplay(false); });

  function crash(hit) {
      run.state = 'over';
      CatAudio.play('crash');
      shake = 0.35;
      finish();
      cat.startFall();
      world.sparks = [];
      if (hit) hit.z = 0.6; // keep the obstacle behind the falling cat
      Object.assign(body, { vy: 0, buffer: 0 });
      player.queued = 0;
      startX = null;
  }

  function completeGoal() {
    CatAudio.play('goal');
    confettiAt = performance.now();
    run.state = 'goal';
    finish();
    startX = null;
    document.getElementById('summary').innerHTML = results();
    goalBox.hidden = false;
    document.getElementById('continue').focus();
  }
  document.getElementById('continue').onclick = () => afterBreak(() => {
    goalBox.hidden = true;
    run.endless = true; run.state = 'playing';
    world.obstacles = world.obstacles.filter(o => o.z > 20); // a safe restart
  });
  document.getElementById('replay').onclick = () => afterBreak(restart);

  // Shield bubble and magnet rings around the cat
  function drawAuras() {
    const x = px(player.x, 0), y = ground - body.h * laneW - laneW * 0.28;
    ctx.lineWidth = 3;
    if (run.shield > 0) {
      ctx.strokeStyle = POWER.shield.color; ctx.fillStyle = 'rgba(79,195,255,.18)';
      ctx.beginPath(); ctx.ellipse(x, y, laneW * 0.27, laneW * 0.34, 0, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
    }
    if (run.magnet > 0) {
      ctx.strokeStyle = POWER.magnet.color;
      for (let i = 0; i < 2; i++) {
        const p = 1 - ((distance / 6 + i / 2) % 1);
        ctx.globalAlpha = 1 - p;
        ctx.beginPath(); ctx.ellipse(x, y, laneW * 0.5 * p + 4, laneW * 0.25 * p + 2, 0, 0, Math.PI * 2); ctx.stroke();
      }
      ctx.globalAlpha = 1;
    }
  }

  function drawHud() {
    const f = Math.max(12, Math.round(Math.min(H * 0.031, W * 0.04))); // readable, not oversized on tall phones
    ctx.textBaseline = 'middle';
    ctx.font = `bold ${f}px "Trebuchet MS", sans-serif`;
    // two columns on narrow stages, so the HUD stays short and inside the edges
    const columns = W < 520 || H < 500 ? 2 : 1, gap = 6, margin = 8;
    const upright = matchMedia('(pointer: coarse) and (orientation: portrait)').matches;
    const top = upright ? 94 : margin; // below the pill (24 to 86 px from the top)
    const right = upright ? margin : Math.max(margin, 72 - (canvas.clientWidth - W) / 2); // left of the pause button
    const w = Math.min(f * 10, (W - margin - right - gap * (columns - 1)) / columns);
    let count = 0;
    const pill = (text, fill = 0, color = '') => {
      const x = W - right - w - (count % columns) * (w + gap);
      const y = top + Math.floor(count / columns) * f * 1.75;
      count++;
      ctx.fillStyle = 'rgba(19,34,74,.85)';
      ctx.beginPath();
      if (ctx.roundRect) ctx.roundRect(x, y, w, f * 1.55, f * 0.5); else ctx.rect(x, y, w, f * 1.55);
      ctx.fill();
      if (fill) { ctx.fillStyle = color; ctx.fillRect(x + f * 0.4, y + f * 1.3, (w - f * 0.8) * fill, f * 0.16); }
      ctx.fillStyle = '#fff';
      ctx.textAlign = 'center';
      ctx.fillText(text, x + w / 2, y + f * 0.76, w - 12); // squeezes rather than overflows
    };
    pill(run.endless ? `Coins ${run.coins}` : `Coins ${run.coins} / ${mode.goal}`);
    pill(`Score ${score()}`);
    pill(`Best ${Math.max(best, score())}`);
    pill(`${run.endless ? 'Endless' : mode.name}  x${multiplier()}`);
    pill(`Combo ${run.combo}`);
    for (const name of ['shield', 'magnet'])
      if (run[name] > 0) pill(`${name === 'shield' ? 'Shield' : 'Magnet'} ${run[name].toFixed(1)}s`, run[name] / POWER[name].seconds, POWER[name].color);
  }

  const player = { target: 0, from: 0, x: 0, t: 1, queued: 0 };
  let artS = 1, artY = 0, W = 0, H = 0, hy = 0, ground = 0, laneW = 0, distance = 0, last = null;

  function resize() {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const cw = canvas.clientWidth, ch = canvas.clientHeight;
    canvas.width = Math.round(cw * dpr); canvas.height = Math.round(ch * dpr);
    // Art is always scaled by one factor for both directions, so nothing stretches
    const a = CONFIG.art;
    const phone = matchMedia('(pointer: coarse)').matches;
    let groundArt;
    artY = 0;
    if (phone && cw < ch) {
      // Portrait phone: fill the screen, crop the sides of the city, keep three lanes
      W = cw; H = ch;
      const lanes = W / 3.3; // horizon-to-feet distance that fits the lanes
      artS = Math.max(H / a.h, (0.7 * H - lanes) / a.horizon); // feet about 70% down
      groundArt = a.horizon + lanes / artS;
    } else if (phone && cw / ch > a.w / a.h) {
      // Very wide phone: fill the width and crop sky from the top
      W = cw; H = ch;
      artS = W / a.w;
      artY = H - a.h * artS;
      groundArt = a.ground;
    } else { // desktop and tablet: unchanged
      const portrait = cw < ch;
      H = Math.min(ch, cw / (portrait ? 0.8 : 1.2));
      W = Math.min(cw, H * a.w / a.h);
      artS = H / a.h;
      groundArt = Math.min(a.ground, a.horizon + W / artS / (portrait ? 3.3 : 4.25));
    }
    ctx.setTransform(dpr, 0, 0, dpr, (cw - W) / 2 * dpr, (ch - H) / 2 * dpr);
    ctx.beginPath(); ctx.rect(0, 0, W, H); ctx.clip();
    hy = artY + a.horizon * artS;
    ground = artY + groundArt * artS;
    laneW = 1.377 * (ground - hy);
  }

  // Perspective: z = depth ahead of the cat, lane = -1, 0, 1 at lane centres
  const scale = z => CONFIG.camera / (CONFIG.camera + z);
  const rx = (x, z) => W / 2 + x * laneW * scale(z);      // a point across the road
  const px = (lane, z) => rx(lane * CONFIG.laneSpacing, z); // a lane position
  const py = z => hy + (ground - hy) * scale(z);

  function quad(color, l, r, z1, z2) {
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.moveTo(rx(l, z1), py(z1)); ctx.lineTo(rx(r, z1), py(z1));
    ctx.lineTo(rx(r, z2), py(z2)); ctx.lineTo(rx(l, z2), py(z2));
    ctx.fill();
  }

  function startLane(dir) {
    const next = Math.max(-1, Math.min(1, player.target + dir));
    if (next === player.target) return;
    cat.turn(next - player.target);
    CatAudio.play('lane');
    run.moved = 0.25;
    player.from = player.x; player.target = next; player.t = 0;
  }

  // A press late in a lane change is held and applied when it finishes
  function move(dir) {
    if (run.state !== 'playing' || paused) return;
    if (player.t < 1 && player.t > 0.5) player.queued = dir;
    else startLane(dir);
  }

  function update(dt) {
    if (paused) return;
    if (run.state === 'over') { // world is frozen; only the fall plays
      run.overFor += dt;
      if (run.overFor >= FALL_DURATION && $('over').hidden) showOver();
      cat.update(dt);
      body.h = Math.max(0, body.h - dt * 2); // hit in mid-air: come down
      return;
    }
    if (run.state === 'goal') return;
    if (run.endless) {
      run.speed = Math.min(mode.speed + ENDLESS.maxExtraSpeed, run.speed + ENDLESS.speedPerSecond * dt);
      world.cfg.speed = run.speed;
      world.cfg.double = Math.min(0.7, world.cfg.double + 0.003 * dt);
    }
    const step = run.speed * dt;
    updateBody(dt);
    const result = world.update(dt, step, { x: player.x, h: body.h, magnet: run.magnet > 0, justMoved: run.moved > 0 });
    run.moved -= dt;
    run.points += step;
    for (const name of ['shield', 'magnet']) {
      if (run[name] <= 0) continue;
      run[name] -= dt;
      if (run[name] <= 0) say(`${name} ended`, POWER[name].color);
    }
    if (result.power) {
      run[result.power] = POWER[result.power].seconds;
      say(`${result.power}!`, POWER[result.power].color);
      CatAudio.play(result.power);
    }
    run.comboLeft -= dt;
    if (run.comboLeft <= 0) run.combo = 0;
    for (let i = 0; i < result.coins; i++) {
      CatAudio.play('coin');
      run.coins++; run.combo++; run.comboLeft = SCORE.comboWindow;
      run.points += SCORE.coin * multiplier();
    }
    if (result.coins) world.sparks[world.sparks.length - 1].text = `+${Math.round(SCORE.coin * multiplier())}`;
    if (result.near) {
      const bonus = Math.round(SCORE.nearMiss * multiplier());
      run.points += bonus;
      say(`Close call +${bonus}`, '#fff');
    }
    if (result.hit && run.shield > 0) { // absorb one hit
      run.shield = 0;
      CatAudio.play('break');
      shake = 0.2;
      world.obstacles.splice(world.obstacles.indexOf(result.hit), 1);
      for (const h of [0.1, 0.3, 0.5]) world.burst({ lane: player.x, h }, h > 0.4 ? 'Shield broke' : '', POWER.shield.color);
    } else if (result.hit) crash(result.hit);
    if (run.state === 'playing' && !run.endless && run.coins >= mode.goal) completeGoal();
    distance += step;
    cat.update(dt);
    if (player.t < 1) {
      player.t = Math.min(1, player.t + dt * CONFIG.laneRate);
      const e = 1 - Math.pow(1 - player.t, 3);
      player.x = player.from + (player.target - player.from) * e;
    } else if (player.queued) {
      startLane(player.queued);
      player.queued = 0;
    }
  }

  function drawScenery() {
    ctx.fillStyle = '#6cc7f2';
    ctx.fillRect(0, 0, W, H);
    if (bgStatus === 'loaded') {
      const a = CONFIG.art;
      ctx.drawImage(bg, W / 2 - a.cx * artS, artY, a.w * artS, a.h * artS);
    } else {
      ctx.fillStyle = '#7fbf6a';
      ctx.fillRect(0, hy, W, H - hy);
    }
  }

  function drawRoad() {
    const far = 300;
    // start the road at whatever depth reaches the bottom of the stage
    const near = CONFIG.camera * ((ground - hy) / (H - hy) - 1) - 0.1;
    if (bgStatus !== 'loaded') quad('#c9bfae', -2.5, 2.5, near, far);
    // One set of markings: shoulder, asphalt, two edge lines, two dividers
    const lane = CONFIG.laneSpacing, edge = lane * 1.5;
    quad('#3f424b', -1.6, 1.6, near, far);
    quad('#4a4d57', -edge, edge, near, far);
    quad('#ffc928', -edge - 0.022, -edge + 0.022, near, far);
    quad('#ffc928', edge - 0.022, edge + 0.022, near, far);
    const gap = 5, limit = 55; // farther dashes are under a pixel wide and shimmer
    for (let z = gap - (distance % gap) - gap; z < limit; z += gap) {
      const a = Math.max(z, near), b = z + 2.4;
      if (b <= a) continue;
      ctx.globalAlpha = Math.min(1, (limit - z) / 25);
      for (const x of [-lane / 2, lane / 2]) quad('#fff', x - 0.016, x + 0.016, a, b);
    }
    ctx.globalAlpha = 1;
  }

  const COLORS = ['#e8685a', '#f2b950', '#4aa89a', '#8a7fd1'];
  function drawBuildings() {
    const gap = 9, first = Math.floor(distance / gap);
    for (let n = 11; n >= 0; n--) { // far to near
      const z = (first + n) * gap - distance, s = scale(Math.max(z, -3));
      const y = py(Math.max(z, -3)), u = laneW * s;
      for (const side of [-1, 1]) {
        const id = first + n + (side > 0 ? 2 : 0);
        const w = u * 1.5, h = u * (1.8 + (id % 3) * 0.5);
        const x = W / 2 + side * u * 2.6 - (side < 0 ? w : 0);
        ctx.fillStyle = COLORS[id % 4];
        ctx.fillRect(x, y - h, w, h);
        ctx.fillStyle = '#fff3c4';
        for (let r = 0; r < 3; r++)
          for (let c = 0; c < 3; c++)
            ctx.fillRect(x + w * (0.12 + c * 0.3), y - h + h * (0.12 + r * 0.23), w * 0.16, h * 0.12);
        const lx = W / 2 + side * u * 2.1;
        ctx.fillStyle = '#17233f';
        ctx.fillRect(lx - u * 0.03, y - u * 1.6, u * 0.06, u * 1.6);
        ctx.fillStyle = '#ffe680';
        ctx.fillRect(lx - u * 0.12, y - u * 1.7, u * 0.24, u * 0.14);
      }
    }
  }

  function drawConfetti() {
    const t = (performance.now() - confettiAt) / 1000;
    if (calm || !confettiAt || t > 3) return;
    for (let i = 0; i < 70; i++) {
      ctx.fillStyle = ['#ffd23f', '#ff8a1f', '#4fc3f7', '#6ddc6a', '#ff5a8a'][i % 5];
      ctx.fillRect((i * 97 % 101) / 101 * W + Math.sin(t * 4 + i) * 12, t * H * (0.35 + (i % 7) / 12) - (i * 37 % 50), 7, 11);
    }
  }

  function draw() {
    ctx.save();
    if (shake > 0 && !calm) ctx.translate((Math.random() - 0.5) * shake * 40, (Math.random() - 0.5) * shake * 40);
    drawScenery();
    drawRoad();
    if (bgStatus !== 'loaded') drawBuildings();
    world.draw(ctx, view, false);
    cat.draw(ctx, px(player.x, 0), ground, laneW * 0.54, body.h * laneW,
      -player.x * CONFIG.laneLean); // follows the lane change smoothly
    drawAuras();
    world.draw(ctx, view, true);
    world.drawEffects(ctx, view);
    ctx.restore();
    drawHud();
    drawConfetti();
  }

  function frame(now) {
    const dt = last === null ? 0 : Math.min((now - last) / 1000, 0.05);
    last = now;
    update(dt);
    shake = Math.max(0, shake - dt);
    CatAudio.music(!paused && run.state === 'playing');
    syncPoki();
    draw();
    requestAnimationFrame(frame);
  }

  const KEYS = {
    ArrowLeft: () => move(-1), KeyA: () => move(-1), ArrowRight: () => move(1), KeyD: () => move(1),
    ArrowUp: jump, KeyW: jump, Space: jump, Enter: () => { if (run.state === 'over') restart(); }
  };
  const JUMP_KEYS = ['ArrowUp', 'KeyW', 'Space'];
  addEventListener('keydown', e => {
    if (e.code === 'KeyP' || e.code === 'Escape') { if (!e.repeat) togglePause(); return; }
    if (!KEYS[e.code] || paused || !goalBox.hidden || !$('over').hidden) return; // let the buttons take keys
    e.preventDefault();
    if (!e.repeat) KEYS[e.code]();
  });
  addEventListener('keyup', e => { if (JUMP_KEYS.includes(e.code)) releaseJump(); });

  let startX = null, startY = 0;
  canvas.addEventListener('pointerdown', e => {
    if (paused || run.state !== 'playing') return;
    startX = e.clientX; startY = e.clientY;
    canvas.setPointerCapture(e.pointerId);
  });
  canvas.addEventListener('pointermove', e => {
    if (startX === null) return;
    const dx = e.clientX - startX, dy = e.clientY - startY;
    if (Math.max(Math.abs(dx), Math.abs(dy)) < 30) return;
    if (Math.abs(dx) > Math.abs(dy)) move(Math.sign(dx));
    else if (dy < 0) jump(); // swiping down does nothing
    startX = null; // one action per swipe
  });
  canvas.addEventListener('pointerup', () => { startX = null; });
  canvas.addEventListener('pointercancel', () => { startX = null; });
  addEventListener('resize', resize);
  new ResizeObserver(resize).observe(canvas); // browser bars and rotation can change it late
  document.addEventListener('visibilitychange', () => { last = null; if (document.hidden) setPaused(true); });


  resize();
  if (session) { // restore, and wait for the player to press Resume
    Object.assign(run, session.run);
    Object.assign(body, session.body);
    Object.assign(player, session.player);
    Object.assign(world, session.world);
    distance = session.distance || 0;
    paused = true;
    $('paused').hidden = false;
  }
  requestAnimationFrame(frame);
})();
