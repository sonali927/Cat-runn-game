'use strict';
// Obstacles, coins, spawning, collisions and collection effects.
// Depth z is measured ahead of the cat; heights and widths are in lane widths.
const TYPES = {
  cone: { src: 'assets/obstacles/cone.webp', width: 0.52, hit: 0.43, clear: 0.22, color: '#ff7a1a' },
  barricade: { src: 'assets/obstacles/barricade.webp', width: 0.74, hit: 0.56, clear: 0.32, color: '#e8392f' }
};
const SPAWN_Z = 70, COIN_SIZE = 0.34;

function loadImage(src) {
  const image = new Image();
  image.status = 'loading';
  image.onload = () => { image.status = 'loaded'; };
  image.onerror = () => { image.status = 'fallback'; };
  image.src = src;
  return image;
}

class World {
  constructor() {
    this.images = { coin: loadImage('assets/collectibles/coin.webp') };
    for (const key in TYPES) this.images[key] = loadImage(TYPES[key].src);
    for (const key of ['shield', 'magnet']) this.images[key] = loadImage(`assets/powerups/${key}.webp`);
    this.cfg = MODES.difficult;
    this.reset();
  }

  reset() {
    this.obstacles = []; this.coins = []; this.sparks = []; this.powers = [];
    this.powerIn = 6; this.forced = null;
    this.next = 30; // distance until the first row appears
    this.time = 0;
  }

  // One row: at most two lanes blocked, so there is always a way through
  spawnRow(z) {
    const lanes = [-1, 0, 1].sort(() => Math.random() - 0.5);
    const blocked = lanes.slice(0, Math.random() < this.cfg.double ? 2 : 1);
    for (const lane of blocked)
      this.obstacles.push({ lane, z, type: Math.random() < 0.55 ? 'cone' : 'barricade' });
    if (this.powerIn <= 0) { // always in an open lane
      this.powers.push({ lane: lanes[2], z, h: 0, power: this.forced || (Math.random() < 0.5 ? 'shield' : 'magnet') });
      this.powerIn = this.cfg.powerEvery;
    }
    if (Math.random() < 0.35) { // arc of coins that rewards jumping
      const k = this.cfg.speed / 14; // a faster run makes a longer jump
      for (let d = -4; d <= 4; d += 2) this.coins.push({ lane: blocked[0], z: z + d * k, h: 0.55 * (1 - d * d / 25) });
    } else { // straight trail leading up to the row, in an open lane
      for (let i = 0; i < this.cfg.trail; i++) this.coins.push({ lane: lanes[2], z: z - 3 - i * 1.8, h: 0 });
    }
  }

  // Returns what happened: number of coins taken and the obstacle hit, if any
  update(dt, move, player) {
    this.time += dt;
    this.next -= move;
    if (this.next <= 0) { this.spawnRow(SPAWN_Z + this.next); this.next += this.cfg.gap; }
    this.powerIn -= dt;
    const result = { coins: 0, hit: null, power: null, near: 0 };
    for (const o of this.obstacles) {
      const before = o.z;
      o.z -= move;
      // near miss: jumped over it, or left its lane at the last moment
      if (before > -0.4 && o.z <= -0.4 && !result.hit && (Math.abs(player.x - o.lane) < TYPES[o.type].hit ? player.h > 0 : player.justMoved && Math.abs(player.x - o.lane) < 1.2)) result.near++;
      // swept test, so a slow frame cannot skip through an obstacle
      if (before > -0.4 && o.z < 0.4 && Math.abs(player.x - o.lane) < TYPES[o.type].hit && player.h < TYPES[o.type].clear) result.hit = o;
    }
    for (const c of this.coins) {
      const before = c.z;
      c.z -= move;
      if (player.magnet && c.z < POWER.magnetRadius && c.z > -1) c.pulled = true;
      if (c.pulled) { // fly to the cat from any lane
        const k = Math.min(1, dt * 9);
        c.lane += (player.x - c.lane) * k; c.h += (player.h - c.h) * k; c.z -= c.z * k;
      }
      const reached = c.pulled ? Math.abs(c.z) < 0.6 && Math.abs(player.x - c.lane) < 0.25 : before > -0.6 && c.z < 0.6 && Math.abs(player.x - c.lane) < 0.5 && Math.abs(player.h - c.h) < 0.35;
      if (!result.hit && reached) {
        c.taken = true;
        result.coins++;
        this.burst(c);
      }
    }
    for (const item of this.powers) {
      const before = item.z;
      item.z -= move;
      if (!result.hit && before > -0.6 && item.z < 0.6 && Math.abs(player.x - item.lane) < 0.5 && player.h < 0.5) { item.taken = true; result.power = item.power; }
    }
    this.powers = this.powers.filter(i => !i.taken && i.z > -1.2);
    for (const s of this.sparks) s.age += dt;
    this.obstacles = this.obstacles.filter(o => o.z > -4);
    this.coins = this.coins.filter(c => !c.taken && c.z > -1.2); // gone once it can no longer be taken
    this.sparks = this.sparks.filter(s => s.age < 0.4);
    return result;
  }

  burst(c, text = '', color = '#ffe14d') { this.sparks.push({ lane: c.lane, h: c.h, age: 0, text, color }); }

  // Draws objects farther than the cat (behind = false) or already past it, far to near
  draw(ctx, view, passed) {
    // only obstacles can be in front of the cat; pickups are always drawn behind it
    const items = [...this.obstacles, ...this.coins, ...this.powers].filter(i => (!!i.type && i.z < 0) === passed).sort((a, b) => b.z - a.z);
    for (const item of items) {
      const u = view.laneW * view.scale(item.z), x = view.px(item.lane, item.z), y = view.py(item.z);
      // fade in far away, and fade out once passed, before it grows huge near the camera
      ctx.globalAlpha = Math.max(0, Math.min(1, (SPAWN_Z - item.z) / 12, 1 + item.z / (item.type ? 2.5 : 1.2)));
      if (item.type) this.drawObstacle(ctx, item.type, x, y, u);
      else if (item.power) {
        const img = this.images[item.power], size = u * 0.5;
        if (img.status === 'loaded') ctx.drawImage(img, x - size / 2, y - size * 1.2, size, size * img.height / img.width);
      } else this.drawCoin(ctx, x, y - u * (item.h + 0.25), u * COIN_SIZE, this.time * 6 + item.lane);
    }
    ctx.globalAlpha = 1;
  }

  drawObstacle(ctx, type, x, y, u) {
    const image = this.images[type], w = TYPES[type].width * u;
    if (image.status === 'loaded') {
      const h = w * image.height / image.width;
      ctx.drawImage(image, x - w / 2, y - h, w, h);
    } else {
      ctx.fillStyle = TYPES[type].color;
      ctx.fillRect(x - w / 2, y - w * 0.8, w, w * 0.8);
    }
  }

  // Spin: narrow the face around its vertical axis, with a darker rim for thickness
  drawCoin(ctx, x, y, size, angle) {
    const turn = Math.cos(angle), w = size * Math.max(0.1, Math.abs(turn));
    ctx.fillStyle = '#c87800';
    ctx.beginPath();
    ctx.ellipse(x + Math.sin(angle) * size * 0.07, y, w / 2, size / 2, 0, 0, Math.PI * 2);
    ctx.fill();
    if (this.images.coin.status === 'loaded') ctx.drawImage(this.images.coin, x - w / 2, y - size / 2, w, size);
  }

  drawEffects(ctx, view) {
    for (const s of this.sparks) {
      const t = s.age / 0.4, u = view.laneW, x = view.px(s.lane, 0), y = view.py(0) - u * (s.h + 0.35);
      ctx.globalAlpha = 1 - t;
      ctx.fillStyle = s.color;
      for (let i = 0; i < 8; i++) {
        const a = i * Math.PI / 4;
        ctx.beginPath();
        ctx.arc(x + Math.cos(a) * u * 0.25 * t, y + Math.sin(a) * u * 0.25 * t, u * 0.02 * (1 - t) + 0.5, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.font = `bold ${Math.round(u * 0.14)}px "Trebuchet MS", sans-serif`;
      ctx.textAlign = 'center';
      const half = ctx.measureText(s.text).width / 2 + 6, edge = view.width;
      ctx.fillText(s.text, Math.max(half, Math.min(edge - half, x)), y - u * 0.25 * t - u * 0.4);
      ctx.globalAlpha = 1;
    }
  }
}
