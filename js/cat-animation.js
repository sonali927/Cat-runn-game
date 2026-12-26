'use strict';
// Run cycle: separate transparent frames, all drawn at one shared pixel scale.
const RUN_FRAMES = [1, 2, 3, 2].map(n => `assets/character/run/run_0${n}.webp`);
const FRAME_HEIGHT = 500;
const RUN_FPS = 10;

// Rear-view poses. The backward fall plays once and holds its last frame.
const frameList = (name, count) => Array.from({ length: count }, (_, i) => `assets/character/${name}/${name}_${i + 1}.webp`);
const FALL_FRAMES = frameList('backfall', 7);
const FALL_TIMES = [0.11, 0.10, 0.10, 0.11, 0.11, 0.12]; // the 7th frame is held
const FALL_DURATION = 1.4; // then the Game Over screen appears
// Lane-switch poses: turn/{left|right}_{strength 1-3}_{run frame 1-3}.webp
const TURN_HOLD = 0.18; // seconds the turn is held before easing back
const TURN_ANGLE = 0.17; // radians

class CatAnimator {
  constructor() {
    this.time = 0;
    this.fallTime = null; // null while running
    const load = src => { const image = new Image(); image.src = src; return image; };
    this.fallImages = FALL_FRAMES.map(load);
    this.turnImages = {};
    for (const side of ['left', 'right'])
      this.turnImages[side] = [1, 2, 3].map(level => [1, 2, 3].map(run => load(`assets/character/turn/${side}_${level}_${run}.webp`)));
    this.bend = 0; this.turnDir = 0; this.turnHold = 0;
    this.status = 'loading';
    let left = RUN_FRAMES.length;
    this.frames = RUN_FRAMES.map(src => {
      const image = new Image();
      image.onload = () => { if (--left === 0) this.status = 'loaded'; };
      image.onerror = () => { this.status = 'fallback'; };
      image.src = src;
      return image;
    });
  }

  update(dt) {
    if (this.fallTime === null) {
      this.time += dt;
      const target = this.turnHold > 0 ? this.turnDir : 0;
      this.turnHold -= dt;
      this.bend += (target - this.bend) * (1 - Math.exp(-dt * 16)); // eased, even when reversing
    }
    else this.fallTime += dt;
  }

  turn(dir) { this.turnDir = dir; this.turnHold = TURN_HOLD; }
  startFall() { this.fallTime = 0; }
  reset() { this.fallTime = null; this.time = 0; this.bend = 0; this.turnHold = 0; }

  // x, y = point between the feet; size = height in CSS pixels; tilt in radians
  draw(ctx, x, y, size, lift = 0, lean = 0) {
    if (this.fallTime !== null) return this.drawFall(ctx, x, y - lift, size);
    // one step every two frames, so body motion stays in time with the legs
    const stride = Math.sin(this.time * RUN_FPS * Math.PI / 2);
    const bob = lift ? 0 : Math.abs(stride) * size * 0.06;
    const sway = lift ? 0 : stride * 0.035; // weight shifts from foot to foot
    ctx.fillStyle = 'rgba(0,0,0,.25)';
    ctx.beginPath();
    ctx.ellipse(x, y, size * 0.32 - bob * 0.5, size * 0.07, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.save();
    ctx.translate(x, y - bob - lift);
    // while turning, the turn replaces the lane lean so the two cannot cancel out
    const turning = Math.abs(this.bend);
    ctx.rotate((lean + sway) * (1 - turning) + this.bend * TURN_ANGLE);
    if (lift) ctx.scale(0.96, 1.05); // jump stretch
    if (this.drawTurn(ctx, size));
    else if (this.status === 'loaded') this.drawSprite(ctx, size);
    else {
      const squash = 1 - (1 - Math.abs(stride)) * 0.04;
      ctx.scale((2 - squash) * size / 100, squash * size / 100);
      this.drawFallback(ctx, stride);
    }
    ctx.restore();
  }

  // One shared scale, feet (or back) on the ground line; false if not loaded
  drawPose(ctx, image, size) {
    if (!image.complete || !image.naturalWidth) return false;
    const k = size / FRAME_HEIGHT, w = image.naturalWidth * k, h = image.naturalHeight * k;
    ctx.drawImage(image, -w / 2, -h, w, h);
    return true;
  }

  drawTurn(ctx, size) {
    const level = Math.min(3, Math.round(Math.abs(this.bend) * 3));
    if (!level) return false;
    const run = [0, 1, 2, 1][Math.floor(this.time * RUN_FPS) % 4]; // legs keep cycling
    const image = this.turnImages[this.bend < 0 ? 'left' : 'right'][level - 1][run];
    return this.drawPose(ctx, image, size);
  }

  drawFall(ctx, x, y, size) {
    let i = 0;
    for (let t = this.fallTime; i < FALL_TIMES.length && t >= FALL_TIMES[i]; i++) t -= FALL_TIMES[i];
    ctx.save();
    ctx.translate(x, y);
    if (!this.drawPose(ctx, this.fallImages[i], size)) {
      ctx.scale(size / 100, size / 100);
      this.drawFallback(ctx, 0);
    }
    ctx.restore();
  }

  drawSprite(ctx, size) {
    const image = this.frames[Math.floor(this.time * RUN_FPS) % this.frames.length];
    const k = size / FRAME_HEIGHT;
    const w = image.naturalWidth * k, h = image.naturalHeight * k;
    ctx.drawImage(image, -w / 2, -h, w, h);
  }

  // Rear view, drawn in a 100-unit-tall box with feet at (0, 0)
  drawFallback(ctx, s) {
    const blob = (color, x, y, rx, ry) => {
      ctx.fillStyle = color;
      ctx.beginPath();
      ctx.ellipse(x, y, rx, ry, 0, 0, Math.PI * 2);
      ctx.fill();
    };
    const orange = '#ff8a1f', dark = '#d9660b', blue = '#1769d2';
    blob(blue, -12, -15 - Math.max(0, s) * 9, 8, 13);
    blob(blue, 12, -15 - Math.max(0, -s) * 9, 8, 13);
    blob(orange, -12, -4 - Math.max(0, s) * 12, 9, 6);
    blob(orange, 12, -4 - Math.max(0, -s) * 12, 9, 6);
    blob(orange, -23, -39 + s * 7, 7, 13);
    blob(orange, 23, -39 - s * 7, 7, 13);
    blob(blue, 0, -37, 22, 22);
    ctx.lineCap = 'round';
    ctx.strokeStyle = orange;
    ctx.lineWidth = 9;
    ctx.beginPath();
    ctx.moveTo(0, -24);
    ctx.quadraticCurveTo(26 + s * 8, -16, 27 + s * 10, -48);
    ctx.stroke();
    ctx.fillStyle = orange;
    for (const d of [-1, 1]) {
      ctx.beginPath();
      ctx.moveTo(d * 24, -72);
      ctx.lineTo(d * 22, -100);
      ctx.lineTo(d * 5, -86);
      ctx.fill();
    }
    blob(orange, 0, -72, 26, 21);
    blob(dark, 0, -86, 3, 7);
    blob(dark, -9, -84, 2, 6);
    blob(dark, 9, -84, 2, 6);
  }
}
