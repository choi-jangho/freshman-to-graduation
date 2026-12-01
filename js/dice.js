// 픽셀 주사위(d20) 굴림 연출: 캔버스에 저해상도로 그리고 CSS로 확대한다 (image-rendering: pixelated)
import * as C from './config.js';

const W = 48;
const H = 42;
const REST_Y = 24;   // 멈췄을 때 주사위 중심 y
const GROUND = 38;   // 그림자 y
const R_OUT = 14;    // 육각형 외곽 반지름
const R_IN = 9.5;    // 가운데 삼각형 반지름
const TAU = Math.PI * 2;

// 등급별 주사위 색 (어두운 → 밝은 순)
const PAL = {
  roll: { ink: '#24190a', dark: '#a8742a', mid: '#dda54a', light: '#f6d892', line: '#7d531c', num: '#2a1d08' },
  critical: { ink: '#3a2a00', dark: '#d6a21e', mid: '#f3cf55', light: '#fff4bf', line: '#a87a10', num: '#4d3300' },
  failure: { ink: '#1c1c22', dark: '#66666f', mid: '#8c8b95', light: '#c6c4ca', line: '#4f4f58', num: '#1c1c22' },
  fumble: { ink: '#2a0c0c', dark: '#8a2f2f', mid: '#c45252', light: '#ee9f9f', line: '#6b2020', num: '#2a0c0c' },
};
PAL.success = PAL.roll;

// 3×5 숫자 글꼴
const GLYPHS = {
  0: ['111', '101', '101', '101', '111'],
  1: ['010', '110', '010', '010', '111'],
  2: ['111', '001', '111', '100', '111'],
  3: ['111', '001', '111', '001', '111'],
  4: ['101', '101', '111', '001', '001'],
  5: ['111', '100', '111', '001', '111'],
  6: ['111', '100', '111', '101', '111'],
  7: ['111', '001', '010', '010', '010'],
  8: ['111', '101', '111', '101', '111'],
  9: ['111', '101', '111', '001', '111'],
};

// 대실패 때 주사위 면에 생기는 금 (중심 기준 좌표)
const CRACK = [[4, -10], [3, -9], [4, -8], [2, -7], [3, -6], [1, -5], [2, -4], [-5, 3], [-4, 4], [-6, 5], [-5, 6]];

const reduced = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;

function inConvex(poly, x, y) {
  let sign = 0;
  for (let i = 0; i < poly.length; i++) {
    const [ax, ay] = poly[i];
    const [bx, by] = poly[(i + 1) % poly.length];
    const c = (bx - ax) * (y - ay) - (by - ay) * (x - ax);
    if (c !== 0) {
      const s = c > 0 ? 1 : -1;
      if (sign && s !== sign) return false;
      sign = s;
    }
  }
  return true;
}

function bresenham(x0, y0, x1, y1, plot) {
  x0 = Math.round(x0); y0 = Math.round(y0); x1 = Math.round(x1); y1 = Math.round(y1);
  const dx = Math.abs(x1 - x0);
  const dy = -Math.abs(y1 - y0);
  const sx = x0 < x1 ? 1 : -1;
  const sy = y0 < y1 ? 1 : -1;
  let err = dx + dy;
  for (;;) {
    plot(x0, y0);
    if (x0 === x1 && y0 === y1) return;
    const e2 = 2 * err;
    if (e2 >= dy) { err += dy; x0 += sx; }
    if (e2 <= dx) { err += dx; y0 += sy; }
  }
}

const randFace = (prev) => {
  let n;
  do { n = 1 + Math.floor(Math.random() * 20); } while (n === prev);
  return n;
};
const rand = (a, b) => a + Math.random() * (b - a);
const pick = (arr) => arr[Math.floor(Math.random() * arr.length)];

export function createDice(canvas) {
  canvas.width = W;
  canvas.height = H;
  canvas.style.width = `${W * C.DICE_PIXEL_SCALE}px`;
  canvas.style.height = `${H * C.DICE_PIXEL_SCALE}px`;
  const ctx = canvas.getContext('2d');
  let raf = 0;
  let pendingResolve = null;
  let particles = [];

  const dot = (x, y, c) => { ctx.fillStyle = c; ctx.fillRect(Math.round(x), Math.round(y), 1, 1); };

  function drawShadow(cx, height) {
    const w = Math.max(6, Math.round(20 - height * 0.8));
    const x = Math.round(cx - w / 2);
    ctx.fillStyle = 'rgba(0,0,0,0.45)';
    ctx.fillRect(x, GROUND, w, 1);
    ctx.fillRect(x + 2, GROUND + 1, w - 4, 1);
  }

  function drawNumber(cx, top, n, color) {
    const s = String(n);
    const width = s.length * 4 - 1;
    let x = cx - Math.floor(width / 2);
    for (const ch of s) {
      GLYPHS[ch].forEach((row, gy) => {
        for (let gx = 0; gx < 3; gx++) if (row[gx] === '1') dot(x + gx, top + gy, color);
      });
      x += 4;
    }
  }

  function drawDie(cx, cy, angle, num, pal, { sx = 1, sy = 1, crack = false, halo = null } = {}) {
    const base = angle - Math.PI / 2;
    const vert = (i, r) => [cx + Math.cos(base + i * Math.PI / 3) * r * sx, cy + Math.sin(base + i * Math.PI / 3) * r * sy];
    const hex = [0, 1, 2, 3, 4, 5].map((i) => vert(i, R_OUT));
    const tri = [0, 2, 4].map((i) => vert(i, R_IN));

    const x0 = Math.floor(cx - R_OUT * sx) - 2;
    const x1 = Math.ceil(cx + R_OUT * sx) + 2;
    const y0 = Math.floor(cy - R_OUT * sy) - 2;
    const y1 = Math.ceil(cy + R_OUT * sy) + 2;
    const w = x1 - x0 + 1;
    const h = y1 - y0 + 1;
    const inHex = new Uint8Array(w * h);
    const inTri = new Uint8Array(w * h);
    const color = new Array(w * h).fill(null);
    const idx = (x, y) => (y - y0) * w + (x - x0);
    const at = (arr, x, y) => (x < x0 || x > x1 || y < y0 || y > y1 ? 0 : arr[idx(x, y)]);
    const set = (x, y, c) => { if (at(inHex, x, y)) color[idx(x, y)] = c; };

    for (let y = y0; y <= y1; y++) {
      for (let x = x0; x <= x1; x++) {
        const px = x + 0.5;
        const py = y + 0.5;
        const i = idx(x, y);
        if (!inConvex(hex, px, py)) continue;
        inHex[i] = 1;
        if (inConvex(tri, px, py)) {
          inTri[i] = 1;
          color[i] = pal.light;
        } else {
          // 삼각형에 붙은 세 면(홀수 꼭짓점 방향)은 중간색, 바깥 작은 면은 어두운색
          let rel = Math.atan2(py - cy, px - cx) - base;
          rel = ((rel % TAU) + TAU) % TAU;
          const d = (rel / (Math.PI / 3)) % 2;
          color[i] = d > 0.5 && d < 1.5 ? pal.mid : pal.dark;
        }
      }
    }

    const edge = (arr, x, y) => at(arr, x, y) && (!at(arr, x - 1, y) || !at(arr, x + 1, y) || !at(arr, x, y - 1) || !at(arr, x, y + 1));

    // 면 경계선
    for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) if (edge(inTri, x, y)) set(x, y, pal.line);
    const plot = (x, y) => set(x, y, pal.line);
    for (let k = 0; k < 3; k++) bresenham(tri[k][0], tri[k][1], hex[k * 2][0], hex[k * 2][1], plot);
    for (const j of [1, 3, 5]) {
      const a = tri[(j - 1) / 2];
      const b = tri[((j + 1) / 2) % 3];
      bresenham(a[0], a[1], hex[j][0], hex[j][1], plot);
      bresenham(b[0], b[1], hex[j][0], hex[j][1], plot);
    }
    // 외곽선과 후광
    for (let y = y0; y <= y1; y++) {
      for (let x = x0; x <= x1; x++) {
        if (edge(inHex, x, y)) color[idx(x, y)] = pal.ink;
        else if (halo && !at(inHex, x, y) && (at(inHex, x - 1, y) || at(inHex, x + 1, y) || at(inHex, x, y - 1) || at(inHex, x, y + 1))) {
          dot(x, y, halo);
        }
      }
    }
    for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) { const c = color[idx(x, y)]; if (c) dot(x, y, c); }

    if (crack) for (const [dx, dy] of CRACK) if (at(inHex, Math.round(cx) + dx, Math.round(cy) + dy)) dot(cx + dx, cy + dy, pal.ink);
    if (num != null && sy > 0.75) drawNumber(Math.round(cx), Math.round(cy) - 1, num, pal.num);
  }

  function ring(cx, cy, r, c) {
    for (let i = 0; i < 48; i++) {
      const a = (i / 48) * TAU;
      dot(cx + Math.cos(a) * r, cy + Math.sin(a) * r, c);
    }
  }

  function spawn(result) {
    const cx = W / 2;
    const cy = REST_Y;
    const add = (p) => particles.push({ ...p, max: p.life });
    if (result === 'critical') {
      for (let i = 0; i < 28; i++) {
        const a = rand(0, TAU);
        const v = rand(30, 70);
        add({ x: cx, y: cy, vx: Math.cos(a) * v, vy: Math.sin(a) * v, g: 40, life: rand(0.5, 0.9), kind: 'star', c: pick(['#f1d27a', '#fff6cf', '#ffffff', '#f3cf55']) });
      }
    } else if (result === 'success') {
      for (let i = 0; i < 12; i++) {
        add({ x: cx + rand(-7, 7), y: cy - 10, vx: rand(-15, 15), vy: rand(-55, -30), g: 60, life: rand(0.4, 0.7), kind: 'spark', c: pick(['#7fc79a', '#c9f0d6', '#ffffff']) });
      }
    } else if (result === 'failure') {
      for (let i = 0; i < 8; i++) {
        const side = i % 2 ? 1 : -1;
        add({ x: cx + side * rand(4, 10), y: GROUND - 1, vx: side * rand(8, 20), vy: rand(-8, -3), g: 0, life: rand(0.5, 0.8), kind: 'puff', c: '#8a8790' });
      }
    } else if (result === 'fumble') {
      for (let i = 0; i < 7; i++) {
        add({ x: cx + rand(-5, 5), y: cy - 9, vx: rand(-5, 5), vy: rand(-18, -10), g: 0, life: rand(0.7, 1.0), kind: 'puff', c: '#5a5560' });
      }
      for (let i = 0; i < 6; i++) {
        add({ x: cx + rand(-6, 6), y: cy, vx: rand(-30, 30), vy: rand(-25, -5), g: 90, life: rand(0.3, 0.5), kind: 'spark', c: '#e57373' });
      }
    }
  }

  function stepParticles(dt) {
    particles = particles.filter((p) => (p.life -= dt) > 0);
    for (const p of particles) {
      p.vy += p.g * dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      const k = p.life / p.max;
      if (p.kind === 'puff') {
        ctx.globalAlpha = k;
        ctx.fillStyle = p.c;
        ctx.fillRect(Math.round(p.x), Math.round(p.y), 2, 2);
        ctx.globalAlpha = 1;
      } else if (p.kind === 'star' && k > 0.5) {
        dot(p.x, p.y - 1, p.c); dot(p.x - 1, p.y, p.c); dot(p.x, p.y, '#ffffff'); dot(p.x + 1, p.y, p.c); dot(p.x, p.y + 1, p.c);
      } else {
        dot(p.x, p.y, p.c);
      }
    }
  }

  function stop() {
    if (raf) cancelAnimationFrame(raf);
    raf = 0;
    particles = [];
    if (pendingResolve) { pendingResolve(); pendingResolve = null; }
  }

  /** 굴림 → 착지까지 기다렸다가 resolve. 착지 후 이펙트는 뒤에서 계속 재생된다. */
  function roll(value, result, { instant = false } = {}) {
    stop();
    const pal = PAL[result] || PAL.roll;
    const crack = result === 'fumble';
    const halo = result === 'critical' ? '#fff1a0' : null;
    const restX = W / 2;

    const drawFinal = () => {
      ctx.clearRect(0, 0, W, H);
      drawShadow(restX, 0);
      drawDie(restX, REST_Y, 0, value, pal, { crack, halo });
    };
    if (instant || reduced()) { drawFinal(); return Promise.resolve(); }

    return new Promise((resolve) => {
      pendingResolve = resolve;
      const t0 = performance.now();
      let lastNow = t0;
      let lastTick = t0;
      let face = randFace();
      let landAt = 0;

      const tick = (now) => {
        const dt = Math.min(0.05, (now - lastNow) / 1000);
        lastNow = now;
        ctx.clearRect(0, 0, W, H);
        const e = now - t0;

        if (e < C.DICE_ANIM_MS) {
          const t = e / C.DICE_ANIM_MS;
          if (now - lastTick >= C.DICE_TICK_MS) { face = randFace(face); lastTick = now; }
          const x = 8 + (restX - 8) * (1 - (1 - t) ** 2);
          const height = Math.abs(Math.sin(t * Math.PI * 3)) * 10 * (1 - t) ** 1.3;
          const angle = (1 - t) ** 2 * Math.PI * 6;
          drawShadow(x, height);
          drawDie(x, REST_Y - height, angle, face, PAL.roll);
        } else {
          if (!landAt) {
            landAt = now;
            spawn(result);
            pendingResolve = null;
            resolve();
          }
          const le = now - landAt;
          const squash = le < C.DICE_LAND_MS ? Math.sin((le / C.DICE_LAND_MS) * Math.PI) * 0.18 : 0;
          const shake = crack && le < 480 ? (Math.floor(le / 40) % 2 ? 1 : -1) : 0;
          const haloOn = halo && (le > 600 || Math.floor(le / 120) % 2 === 0) ? halo : null;
          drawShadow(restX, 0);
          drawDie(restX + shake, REST_Y + squash * R_OUT, 0, value, pal, { sx: 1 + squash, sy: 1 - squash, crack, halo: haloOn });
          if (halo && le < 420) ring(restX, REST_Y, 8 + (le / 420) * 14, '#fff1a0');
          stepParticles(dt);
          if (le > C.DICE_EFFECT_MS && particles.length === 0) {
            drawFinal();
            raf = 0;
            return;
          }
        }
        raf = requestAnimationFrame(tick);
      };
      raf = requestAnimationFrame(tick);
    });
  }

  return { roll, stop };
}
