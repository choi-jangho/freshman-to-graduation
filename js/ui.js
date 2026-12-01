// 화면 렌더링, 타자 효과, 주사위 연출
import * as C from './config.js';
import { gpa } from './rules.js';
import { createDice } from './dice.js';
import { createHero } from './hero.js';

export const $ = (id) => document.getElementById(id);

const reducedMotion = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;

const HERO_SCREENS = new Set(['screen-semester', 'screen-ending']);

export function showScreen(id) {
  document.querySelectorAll('.screen').forEach((s) => { s.hidden = s.id !== id; });
  const withHero = HERO_SCREENS.has(id);
  document.body.classList.toggle('with-hero', withHero);
  $('hero-panel').hidden = !withHero;
  window.scrollTo(0, 0);
}

export const termLabel = (s) => `${Math.ceil(s / 2)}학년 ${s % 2 === 1 ? 1 : 2}학기`;

/** 한 글자씩 출력. 해당 요소를 클릭하면 바로 끝까지 보여 준다. */
export function typewrite(el, text) {
  if (el._twFinish) el._twFinish();
  return new Promise((resolve) => {
    if (reducedMotion() || !text) {
      el.textContent = text || '';
      resolve();
      return;
    }
    let i = 0;
    el.textContent = '';
    const finish = () => {
      clearInterval(timer);
      el.removeEventListener('click', finish);
      el._twFinish = null;
      el.textContent = text;
      resolve();
    };
    el._twFinish = finish;
    el.addEventListener('click', finish);
    const timer = setInterval(() => {
      i += 1;
      el.textContent = text.slice(0, i);
      if (i >= text.length) finish();
    }, C.TYPE_SPEED_MS);
  });
}

const wait = (ms) => new Promise((r) => setTimeout(r, ms));

let dice = null;
const getDice = () => (dice ||= createDice($('die')));

/** 픽셀 주사위 굴림 연출 후 최종 눈과 판정식 표시. instant면 연출 없이 결과만 */
export async function rollDice(r, instant = false) {
  const box = $('dice');
  const die = $('die');
  const detail = $('dice-detail');
  box.hidden = false;
  die.setAttribute('aria-label', '주사위를 굴리는 중');
  detail.textContent = '주사위를 굴리는 중…';
  await getDice().roll(r.roll, r.result, { instant: instant || reducedMotion() });
  die.setAttribute('aria-label', `주사위 ${r.roll}`);

  const parts = [`주사위 ${r.roll}`, `보정 ${signed(r.mod)}`];
  if (r.fatigue) parts.push(`피로 ${r.fatigue}`);
  if (r.burnout) parts.push(`번아웃 ${r.burnout}`);
  let line = `${parts.join(' · ')} = ${r.total}  /  목표 ${r.dc}`;
  if (r.result === 'critical') line = `20! 대성공  ·  ${line}`;
  if (r.result === 'fumble') line = `1… 대실패  ·  ${line}`;
  detail.textContent = line;
}

export function hideDice() {
  if (dice) dice.stop();
  $('dice').hidden = true;
}

// ───────────────────────── 프로필 카드

let hero = null;
const getHero = () => (hero ||= createHero($('hero-canvas')));

/** 좌측 프로필 카드: 이름, 성향, 학기, 스탯. 엔딩 화면에서는 학기 대신 '졸업' */
export function renderHero(state) {
  const s = state.stats;
  $('hero-name').textContent = state.playerName;
  $('hero-trait').textContent = C.TRAITS[state.trait].name;
  $('hero-term').textContent = state.ending ? '졸업' : termLabel(state.semester);
  $('hero-grade').textContent = gpa(s.grade);
  $('hero-network').textContent = s.network;
  $('hero-stamina').textContent = s.stamina;
  $('hero-stamina').classList.toggle('low', s.stamina <= C.FATIGUE_THRESHOLD);
  $('hero-spec').textContent = s.spec;
  getHero().set(state);
}

export function heroReact(result) {
  getHero().react(result);
}

export const signed = (n) => (n > 0 ? `+${n}` : n < 0 ? `−${Math.abs(n)}` : '±0');

export function renderStatbar(state) {
  const bar = $('statbar');
  const s = state.stats;
  const traitName = C.TRAITS[state.trait].name;
  const penalty = state.penaltyTurns > 0 ? ` · 번아웃 패널티 ${state.penaltyTurns}회 남음` : '';
  bar.innerHTML = `
    <div class="statbar-top">
      <span><strong>${state.semester}학기</strong> / ${C.TOTAL_SEMESTERS}</span>
      <span>${escapeHtml(state.playerName)} · ${traitName}${penalty}</span>
    </div>
    <div class="gauges">
      ${C.STAT_KEYS.map((k) => {
        const low = k === 'stamina' && s[k] <= C.FATIGUE_THRESHOLD;
        const value = k === 'grade' ? `${gpa(s[k]).toFixed(1)} <small>(${s[k]})</small>` : s[k];
        return `<div class="gauge${low ? ' low' : ''}">
          <div class="gauge-label"><span>${C.STAT_LABELS[k]}</span><b>${value}</b></div>
          <div class="gauge-track"><div class="gauge-fill" style="width:${s[k]}%"></div></div>
        </div>`;
      }).join('')}
    </div>`;
}

export function choiceMeta(choice) {
  const rest = choice.stat === 'stamina';
  const cost = rest ? 0 : (Number.isFinite(choice.cost) ? choice.cost : C.COST[choice.difficulty]);
  const bits = [
    C.STAT_LABELS[choice.stat],
    `<span class="diff-${choice.difficulty}">${C.DIFF_LABELS[choice.difficulty]}</span>`,
    rest ? '체력 소모 없음' : `체력 −${cost}`,
  ];
  const side = Object.entries(choice.sideEffects || {})
    .map(([k, v]) => `${C.STAT_LABELS[k]} ${signed(v)}`);
  if (side.length) bits.push(`추가: ${side.join(', ')}`);
  return bits.join(' · ');
}

export function formatChanges(changes) {
  const items = C.STAT_KEYS.filter((k) => changes[k]).map((k) => {
    const v = changes[k];
    return `<span class="${v > 0 ? 'up' : 'down'}">${C.STAT_LABELS[k]} ${signed(v)}</span>`;
  });
  return items.length ? items.join(' · ') : '스탯 변화 없음';
}

let toastTimer = null;
export function toast(msg) {
  const el = $('toast');
  el.textContent = msg;
  el.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.remove('show'), C.TOAST_MS);
}

export function escapeHtml(s) {
  return String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}
