// 프로필 카드 초상화: 성향별 머리·옷, 피로·번아웃 표정, 졸업 학사모, 판정 결과 반응
import * as C from './config.js';

const W = 24;
const H = 24;
const DOWN = 3; // 학사모·머리 뻗친 부분이 잘리지 않게 캐릭터를 내려 그린다

const INK = '#141016';
const PAL = {
  sky: '#56707f', skyHi: '#6a8594', grass: '#4c7d4a', grassHi: '#5f9259',
  skin: '#f0c39b', skinShade: '#d39b74', skinPale: '#d4c3b5', skinPaleShade: '#b39f90',
  bags: '#a07b93', bagsDark: '#7d5d78', sweat: '#9fd6f2', headband: '#d94c4c',
  cap: '#3a3a52', capHi: '#5c5c7c', tassel: '#e8b65a',
  star: '#f1d27a', starHi: '#fff6cf',
  frameHi: '#c8c3b6', frameLo: '#7d786d',
};

// 성향별 머리 모양과 옷 색. fringe는 x=6..17 열마다 앞머리 끝 y
const TRAIT_STYLE = {
  diligent: { hair: '#2a2d44', hairHi: '#454a6b', top: '#3f5a8a', topDark: '#2e4267', fringe: [8, 8, 7, 7, 7, 6, 6, 6, 6, 7, 7, 8] },
  insider: { hair: '#a8582c', hairHi: '#cf7a45', top: '#d8695a', topDark: '#a94c40', fringe: [8, 8, 7, 7, 8, 7, 7, 8, 7, 7, 8, 8], tuft: true },
  athlete: { hair: '#2e221a', hairHi: '#4a382b', top: '#4f9a5f', topDark: '#387346', fringe: [7, 6, 6, 6, 6, 6, 6, 6, 6, 6, 6, 7], band: true },
  specer: { hair: '#3b2f55', hairHi: '#5b4a80', top: '#7a62b0', topDark: '#5a4785', fringe: [8, 8, 8, 7, 7, 7, 7, 7, 7, 8, 8, 8], long: true },
};

const REACT_MS = 900;
const BLINK_EVERY_MS = 3400;
const BLINK_MS = 140;
const STARS = [[3, 4], [20, 8], [4, 14]];

const reduced = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;

/** 상태 → 초상화에 필요한 것만 */
function lookOf(state) {
  let mood = 'normal';
  if (state.penaltyTurns > 0) mood = 'burnout';
  else if (state.stats.stamina <= C.FATIGUE_THRESHOLD) mood = 'tired';
  return { style: TRAIT_STYLE[state.trait] || TRAIT_STYLE.diligent, mood, cap: Boolean(state.ending) };
}

function draw(ctx, look, a) {
  const T = look.style;
  const pale = look.mood === 'burnout';
  const worn = look.mood !== 'normal';
  const skin = pale ? PAL.skinPale : PAL.skin;
  const shade = pale ? PAL.skinPaleShade : PAL.skinShade;
  const fill = (x, y, w, h, c) => { ctx.fillStyle = c; ctx.fillRect(x, y, w, h); };
  const r = (x, y, w, h, c) => fill(x + a.dx, y + a.dy + DOWN, w, h, c);
  const box = (x, y, w, h, c) => { r(x, y, w, h, INK); r(x + 1, y + 1, w - 2, h - 2, c); };

  ctx.clearRect(0, 0, W, H);
  // 배경: 하늘 + 잔디
  fill(0, 0, W, 17, PAL.sky); fill(0, 3, W, 1, PAL.skyHi);
  fill(0, 17, W, 7, PAL.grass); fill(0, 17, W, 1, PAL.grassHi);

  // 어깨·옷
  box(3, 16, 18, 10, T.top);
  r(9, 16, 6, 2, T.topDark);
  r(4, 19, 1, 5, T.topDark); r(19, 19, 1, 5, T.topDark);
  // 목·귀·얼굴
  box(9, 13, 6, 4, skin); r(10, 15, 4, 1, shade);
  box(6, 7, 3, 4, skin); box(15, 7, 3, 4, skin);
  box(7, 3, 10, 12, skin); r(8, 13, 8, 1, shade);
  // 머리카락
  if (T.tuft) { box(8, 0, 4, 3, T.hair); box(12, -1, 4, 4, T.hair); }
  box(6, 1, 12, 6, T.hair);
  if (T.tuft) { r(9, 1, 2, 1, T.hair); r(13, 1, 2, 1, T.hair); }
  r(8, 2, 4, 1, T.hairHi);
  T.fringe.forEach((b, i) => { r(6 + i, 6, 1, b - 5, T.hair); r(6 + i, b + 1, 1, 1, INK); });
  if (T.long) { box(5, 5, 3, 9, T.hair); box(16, 5, 3, 9, T.hair); }
  else { box(6, 5, 2, 4, T.hair); box(16, 5, 2, 4, T.hair); }
  if (T.band) r(6, 5, 12, 1, PAL.headband);

  // 눈: 피로·번아웃이면 감은 눈, 평소엔 가끔 깜빡인다
  const closed = worn || (a.t % BLINK_EVERY_MS) < BLINK_MS;
  for (const x of [9, 14]) { if (closed) r(x, 10, 1, 1, INK); else r(x, 9, 1, 2, INK); }
  if (look.mood === 'tired') { r(9, 11, 1, 1, PAL.bags); r(14, 11, 1, 1, PAL.bags); }
  if (look.mood === 'burnout') { r(8, 11, 2, 1, PAL.bagsDark); r(14, 11, 2, 1, PAL.bagsDark); }
  // 입
  r(11, 12, 2, 1, INK);
  if (a.react === 'good') { r(10, 11, 1, 1, INK); r(13, 11, 1, 1, INK); }
  else if (a.react === 'bad' || worn) { r(10, 13, 1, 1, INK); r(13, 13, 1, 1, INK); }
  // 땀: 체력 기준 이하이거나 실패 반응
  if (look.mood === 'tired' || a.react === 'bad') {
    const y = 6 + Math.floor((a.t % 1200) / 300);
    r(19, y, 1, 1, PAL.sweat); r(18, y + 1, 2, 1, PAL.sweat);
  }
  // 학사모 (엔딩 화면)
  if (look.cap) {
    box(7, 0, 10, 3, PAL.cap); box(3, -1, 18, 3, PAL.cap);
    r(5, 0, 6, 1, PAL.capHi); r(19, 1, 1, 4, PAL.tassel);
  }
  // 대성공 별
  if (a.stars) for (const [x, y] of a.stars) {
    fill(x, y, 1, 1, PAL.starHi);
    ctx.fillStyle = PAL.star;
    ctx.fillRect(x - 1, y, 1, 1); ctx.fillRect(x + 1, y, 1, 1); ctx.fillRect(x, y - 1, 1, 1); ctx.fillRect(x, y + 1, 1, 1);
  }
  // 액자 테두리
  fill(0, 0, W, 1, INK); fill(0, H - 1, W, 1, INK); fill(0, 0, 1, H, INK); fill(W - 1, 0, 1, H, INK);
  fill(1, 1, W - 2, 1, PAL.frameHi); fill(1, 1, 1, H - 2, PAL.frameHi);
  fill(1, H - 2, W - 2, 1, PAL.frameLo); fill(W - 2, 1, 1, H - 2, PAL.frameLo);
}

export function createHero(canvas) {
  canvas.width = W;
  canvas.height = H;
  canvas.style.width = `${W * C.HERO_PIXEL_SCALE}px`;
  canvas.style.height = `${H * C.HERO_PIXEL_SCALE}px`;
  const ctx = canvas.getContext('2d');
  let look = null;
  let react = null;

  const frame = (now) => {
    if (look) {
      const a = { dx: 0, dy: 0, t: reduced() ? BLINK_MS : now };
      if (react) {
        const e = now - react.t0;
        if (e > REACT_MS) react = null;
        else if (react.kind === 'critical' || react.kind === 'success') {
          a.react = 'good';
          if (!reduced()) a.dy = -Math.round(Math.sin(Math.min(1, e / 500) * Math.PI) * 2);
          if (react.kind === 'critical' && Math.floor(e / 150) % 2 === 0) a.stars = STARS;
        } else {
          a.react = 'bad';
          if (react.kind === 'fumble' && e < 500 && !reduced()) a.dx = Math.floor(e / 50) % 2 ? 1 : -1;
        }
      }
      draw(ctx, look, a);
    }
    requestAnimationFrame(frame);
  };
  requestAnimationFrame(frame);

  return {
    set(state) { look = lookOf(state); },
    react(result) { react = { kind: result, t0: performance.now() }; },
  };
}
