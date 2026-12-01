// 화면 전환과 게임 진행 흐름
import * as C from './config.js';
import { createState, saveState, loadState, hasSave, clearState } from './state.js';
import { loadJSON, pickEvent } from './events.js';
import { rollD20, resolveAction, endSemester, determineEnding, gpa } from './rules.js';
import { loadPrompts, checkGM, warmupGM, judge, requestMemoir, fallbackMemoir } from './gm.js';
import * as UI from './ui.js';

const { $ } = UI;

let events = [];
let endings = [];
let state = null;
let gm = { online: false, reason: '확인 전' };
let busy = false;
let selectedTrait = null;

// ───────────────────────── 시작

async function init() {
  bindEvents();
  try {
    [events, endings] = await Promise.all([loadJSON('data/events.json'), loadJSON('data/endings.json')]);
  } catch {
    showLoadError();
    return;
  }
  loadPrompts();
  showTitle();
  refreshGM();
}

function showLoadError() {
  document.querySelectorAll('.screen').forEach((s) => { s.hidden = true; });
  const el = $('load-error');
  el.hidden = false;
  el.innerHTML = `<strong>게임 데이터를 불러오지 못했습니다.</strong><br>
    파일을 더블클릭해 연 경우 브라우저가 데이터 읽기를 막습니다. 게임 폴더에서 로컬 서버를 띄운 뒤
    <code>http://localhost:3000</code> 으로 접속해 주세요.<br>
    <code>npx serve .</code> 또는 <code>python -m http.server 3000</code>`;
}

async function refreshGM() {
  gm = await checkGM();
  const el = $('gm-status');
  if (!gm.online) {
    el.className = 'gm-status off';
    el.innerHTML = `<span class="dot"></span>AI GM 오프라인 (${gm.reason}) — 선택지만으로 끝까지 진행할 수 있습니다`;
    return gm;
  }
  const ready = `<span class="dot"></span>AI GM 연결됨 (${C.OLLAMA_MODEL}) — 1·4·8학기에 직접 행동을 쓸 수 있습니다`;
  let warmed = false;
  warmupGM().then((ok) => {
    warmed = true;
    el.className = `gm-status ${ok ? 'on' : 'off'}`;
    el.innerHTML = ok ? ready : '<span class="dot"></span>AI GM 모델을 불러오지 못했습니다 — 직접 입력 때 다시 시도합니다';
  });
  if (!warmed) {
    el.className = 'gm-status wait';
    el.innerHTML = `<span class="dot"></span>AI GM 준비 중 (${C.OLLAMA_MODEL} 불러오는 중, 처음엔 30초쯤 걸립니다)`;
  }
  return gm;
}

function bindEvents() {
  $('btn-new').addEventListener('click', showSetup);
  $('btn-continue').addEventListener('click', continueGame);
  $('btn-shop').addEventListener('click', () => UI.showScreen('screen-shop'));
  $('btn-shop-back').addEventListener('click', showTitle);
  document.querySelectorAll('.shop-card .buy').forEach((b) =>
    b.addEventListener('click', () => UI.toast('시제품에서는 결제가 지원되지 않습니다')));

  $('btn-setup-back').addEventListener('click', showTitle);
  $('input-name').addEventListener('input', updateStartButton);
  $('btn-start').addEventListener('click', startGame);

  $('free-form').addEventListener('submit', onFreeSubmit);
  $('free-text').addEventListener('input', () => { $('free-count').textContent = $('free-text').value.length; });
  $('btn-next').addEventListener('click', onNext);

  $('btn-restart').addEventListener('click', () => { clearState(); state = null; showTitle(); });
  $('btn-more-memoir').addEventListener('click', () => UI.toast('시제품에서는 결제가 지원되지 않습니다'));
}

// ───────────────────────── 타이틀·시작 설정

function showTitle() {
  $('btn-continue').disabled = !hasSave();
  UI.showScreen('screen-title');
}

function showSetup() {
  selectedTrait = null;
  $('input-name').value = '';
  const grid = $('trait-grid');
  grid.innerHTML = '';
  for (const [key, t] of Object.entries(C.TRAITS)) {
    const card = document.createElement('button');
    card.type = 'button';
    card.className = 'trait-card';
    card.setAttribute('aria-pressed', 'false');
    card.innerHTML = `<strong>${t.name}</strong><span>${t.desc}</span>`;
    card.addEventListener('click', () => {
      selectedTrait = key;
      grid.querySelectorAll('.trait-card').forEach((c) => c.setAttribute('aria-pressed', String(c === card)));
      updateStartButton();
    });
    grid.appendChild(card);
  }
  updateStartButton();
  UI.showScreen('screen-setup');
  $('input-name').focus();
}

function updateStartButton() {
  $('btn-start').disabled = !($('input-name').value.trim() && selectedTrait);
}

function startGame() {
  const name = $('input-name').value.trim().slice(0, C.NAME_MAX);
  if (!name || !selectedTrait) return;
  state = createState(name, selectedTrait);
  saveState(state);
  enterSemester();
}

function continueGame() {
  state = loadState();
  if (!state) {
    UI.toast('저장된 게임을 읽지 못했습니다');
    showTitle();
    return;
  }
  if (state.ending) showEnding();
  else enterSemester();
}

// ───────────────────────── 학기

const currentEvent = () => events.find((e) => e.id === state.turn?.eventId);
const { termLabel } = UI;

function enterSemester() {
  if (!state.turn || state.turn.semester !== state.semester || !currentEvent()) {
    const ev = pickEvent(events, state.semester, state.usedEventIds);
    state.turn = { semester: state.semester, eventId: ev.id, rejects: 0, freeClosed: false, resolved: false, display: null };
    if (!state.usedEventIds.includes(ev.id)) state.usedEventIds.push(ev.id);
    saveState(state);
  }
  renderSemester(currentEvent());
}

function renderSemester(ev) {
  UI.showScreen('screen-semester');
  UI.renderStatbar(state);
  UI.renderHero(state);

  const notice = $('notice');
  notice.hidden = !state.notice;
  notice.textContent = state.notice || '';
  if (state.notice) { state.notice = null; saveState(state); }

  $('event-semester').textContent = termLabel(state.semester);
  $('event-title').textContent = ev.title;

  const box = $('choices');
  box.innerHTML = '';
  for (const choice of ev.choices) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'choice';
    btn.dataset.id = choice.id;
    btn.innerHTML = `<span class="choice-label">${UI.escapeHtml(choice.label)}</span>
      <span class="choice-meta">${UI.choiceMeta(choice)}</span>`;
    btn.addEventListener('click', () => onChoice(choice, btn));
    box.appendChild(btn);
  }

  $('free-text').value = '';
  $('free-count').textContent = '0';
  hideGmMsg();
  UI.hideDice();
  $('result').hidden = true;
  $('btn-next').hidden = true;

  const t = state.turn;
  if (t.resolved && t.display) {
    $('event-situation').textContent = ev.situation;
    setLocked(true);
    $('free-form').hidden = true;
    if (t.display.choiceId) box.querySelector(`[data-id="${t.display.choiceId}"]`)?.classList.add('picked');
    if (t.display.freeAction) showFreeVerdict(t.display);
    UI.rollDice(t.display.r, true);
    showResult(t.display, false);
    return;
  }

  setLocked(false);
  UI.typewrite($('event-situation'), ev.situation);
  updateFreeForm(ev);
  if (ev.freeInput && !gm.online) refreshGM().then(() => { if (!busy && !state.turn.resolved) updateFreeForm(ev); });
}

function canUseFree(ev) {
  const t = state.turn;
  return ev.freeInput && gm.online && !t.freeClosed && !t.resolved && state.aiCalls < C.MAX_AI_CALLS_PER_RUN;
}

function updateFreeForm(ev) {
  const ok = canUseFree(ev);
  $('free-form').hidden = !ok;
  if (ev.freeInput && !ok && !state.turn.freeClosed && !state.turn.resolved) {
    showGmMsg('직접 입력 학기지만 AI GM이 연결되어 있지 않아 선택지로 진행합니다.');
  } else if (ok) {
    hideGmMsg();
  }
}

function setLocked(locked) {
  document.querySelectorAll('#choices .choice').forEach((b) => { b.disabled = locked; });
  $('free-text').disabled = locked;
  $('free-submit').disabled = locked;
}

function showGmMsg(text, kind = '') {
  const el = $('gm-msg');
  el.hidden = false;
  el.className = `gm-msg ${kind}`;
  el.textContent = text;
}

function hideGmMsg() {
  $('gm-msg').hidden = true;
}

function showFreeVerdict(d) {
  showGmMsg(`당신의 행동 — “${d.freeAction}”  →  GM 판정: ${C.STAT_LABELS[d.stat]} · ${C.DIFF_LABELS[d.difficulty]}`);
}

async function onChoice(choice, btn) {
  if (busy || state.turn.resolved) return;
  busy = true;
  setLocked(true);
  btn.classList.add('picked');
  $('free-form').hidden = true;
  hideGmMsg();
  await resolveTurn(choice, { input: 'choice', choiceId: choice.id });
  busy = false;
}

async function onFreeSubmit(e) {
  e.preventDefault();
  const ev = currentEvent();
  if (busy || !canUseFree(ev)) return;
  const text = $('free-text').value.trim().slice(0, C.ACTION_MAX);
  if (!text) { UI.toast('행동을 적어 주세요'); return; }

  busy = true;
  setLocked(true);
  showGmMsg('GM이 주사위를 고르는 중', 'wait');
  const res = await judge(state, ev, text);
  saveState(state); // aiCalls 반영

  if (res.status === 'ok') {
    $('free-form').hidden = true;
    await resolveTurn(
      { stat: res.stat, difficulty: res.difficulty, summary: res.summary, text: res.text },
      { input: 'free', action: text },
    );
  } else if (res.status === 'rejected') {
    state.turn.rejects += 1;
    const closed = state.turn.rejects >= C.MAX_REJECTS;
    if (closed) state.turn.freeClosed = true;
    saveState(state);
    showGmMsg(`GM: ${res.reason} ${closed ? '이번 학기 직접 입력은 닫혔습니다. 선택지에서 골라 주세요.' : '다른 행동을 적어 주세요.'}`, 'warn');
    if (closed) $('free-form').hidden = true;
    setLocked(false);
  } else {
    state.turn.freeClosed = true;
    saveState(state);
    showGmMsg('GM이 잠시 자리를 비웠습니다. 선택지로 진행해 주세요.', 'warn');
    $('free-form').hidden = true;
    setLocked(false);
  }
  busy = false;
}

/** 판정 → 상태 반영 → 저장 → 연출. 저장을 연출보다 먼저 해서 새로고침으로 다시 굴릴 수 없게 한다. */
async function resolveTurn(action, meta) {
  const r = resolveAction(state.stats, state.penaltyTurns, action, rollD20());
  state.stats = r.stats;
  state.penaltyTurns = r.penaltyTurns;

  const good = r.result === 'critical' || r.result === 'success';
  const prefix = r.result === 'critical' ? `${C.CRIT_LINE} ` : r.result === 'fumble' ? `${C.FUMBLE_LINE} ` : '';
  const text = prefix + (good ? action.text.success : action.text.failure);

  const entry = {
    semester: state.semester,
    eventId: state.turn.eventId,
    input: meta.input,
    result: r.result,
    summary: action.summary,
  };
  if (meta.input === 'free') entry.action = meta.action;
  state.history.push(entry);

  const { stats, ...rest } = r;
  state.turn.resolved = true;
  state.turn.display = {
    r: rest,
    stat: action.stat,
    difficulty: action.difficulty,
    text,
    choiceId: meta.choiceId || null,
    freeAction: meta.input === 'free' ? meta.action : null,
  };
  saveState(state);

  if (meta.input === 'free') showFreeVerdict(state.turn.display);
  await UI.rollDice(rest);
  UI.renderStatbar(state);
  UI.renderHero(state);
  UI.heroReact(rest.result);
  await showResult(state.turn.display, true);
}

async function showResult(d, animate) {
  const box = $('result');
  box.hidden = false;
  box.className = `result ${d.r.result}`;
  $('result-grade').textContent = `${C.RESULT_LABELS[d.r.result]} — ${C.STAT_LABELS[d.stat]} · ${C.DIFF_LABELS[d.difficulty]}`;
  $('result-changes').innerHTML = UI.formatChanges(d.r.changes);
  const btn = $('btn-next');
  btn.textContent = state.semester >= C.TOTAL_SEMESTERS ? '졸업식으로' : '다음 학기';
  btn.hidden = false;
  if (animate) await UI.typewrite($('result-text'), d.text);
  else $('result-text').textContent = d.text;
}

function onNext() {
  if (busy || !state.turn?.resolved) return;
  const e = endSemester(state.stats, state.penaltyTurns);
  state.stats = e.stats;
  state.penaltyTurns = e.penaltyTurns;
  if (e.burnout) {
    state.notice = `번아웃! 체력이 바닥나 한동안 앓아누웠다. 체력은 ${C.BURNOUT_STAMINA}에서 다시 시작하고, 학점 ${UI.signed(C.BURNOUT_GRADE)}, 다음 판정 ${C.BURNOUT_TURNS}번은 ${C.BURNOUT_PENALTY}을 받는다.`;
  }

  if (state.semester >= C.TOTAL_SEMESTERS) {
    const ending = determineEnding(state.stats, endings);
    state.ending = ending.id;
    state.turn = null;
    if (e.burnout) UI.toast('마지막 학기에 번아웃이 와서 학점이 깎였다');
    state.notice = null;
    saveState(state);
    showEnding();
    return;
  }

  state.semester += 1;
  state.turn = null;
  saveState(state);
  enterSemester();
}

// ───────────────────────── 엔딩

async function showEnding() {
  const ending = endings.find((e) => e.id === state.ending) || endings[endings.length - 1];
  UI.showScreen('screen-ending');
  UI.renderHero(state);
  $('ending-name').textContent = ending.name;
  $('ending-desc').textContent = ending.desc;

  const s = state.stats;
  $('final-stats').innerHTML = C.STAT_KEYS.map((k) => {
    const v = k === 'grade' ? `${gpa(s[k]).toFixed(1)}` : s[k];
    const sub = k === 'grade' ? ` <small>(${s[k]})</small>` : '';
    return `<div class="final-stat"><span>${C.STAT_LABELS[k]}</span><b>${v}</b>${sub}</div>`;
  }).join('');

  $('history').innerHTML = state.history.map((h) => {
    const ev = events.find((e) => e.id === h.eventId);
    const how = h.input === 'free' ? '직접 입력' : '선택';
    return `<li><span class="sem">${h.semester}학기</span>
      <span>${UI.escapeHtml(h.summary)}${ev ? ` <span class="tag">· ${UI.escapeHtml(ev.title)}</span>` : ''}</span>
      <span class="tag ${h.result}">${C.RESULT_LABELS[h.result]} · ${how}</span></li>`;
  }).join('');

  const memoirEl = $('memoir');
  if (state.memoir) {
    memoirEl.className = 'narrative memoir';
    memoirEl.textContent = state.memoir;
    return;
  }

  memoirEl.className = 'narrative memoir loading';
  memoirEl.textContent = '졸업 앨범을 넘기는 중…';
  if (!gm.online) await refreshGM();
  let text = null;
  if (gm.online) {
    text = await requestMemoir(state, ending.name);
    if (text) state.memoir = text; // AI 회고록만 저장 (기본 회고록은 다음에 다시 시도할 수 있게)
    saveState(state);
  }
  memoirEl.className = 'narrative memoir';
  await UI.typewrite(memoirEl, text || `당신의 8학기를 돌아보면 —\n${fallbackMemoir(state)}`);
}

init();
