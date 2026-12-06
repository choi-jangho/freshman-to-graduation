// AI GM 호출, 응답 검증, 대체 처리. 어떤 경우에도 예외를 밖으로 던지지 않는다.
import * as C from './config.js';

const prompts = { judge: null, memoir: null };

export async function loadPrompts() {
  const load = async (name) => {
    try {
      const res = await fetch(`prompts/${name}.txt`);
      return res.ok ? (await res.text()).trim() : null;
    } catch {
      return null;
    }
  };
  [prompts.judge, prompts.memoir] = await Promise.all([load('judge'), load('memoir')]);
}

async function fetchWithTimeout(url, options, ms) {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), ms);
  try {
    return await fetch(url, { ...options, signal: ctrl.signal });
  } finally {
    clearTimeout(timer);
  }
}

// ───────── 실행 환경별 AI 백엔드
// claude.ai 아티팩트: 보는 사람의 Claude(sample) / localhost: 로컬 Ollama / 그 외: AI 없음
let backend = null;      // 'claude' | 'ollama' | 'none'
let sample = null;       // claude.ai 아티팩트의 sample 함수
let claudeBlocked = null; // 사용자가 Claude 사용을 거부했거나 쓸 수 없게 된 이유

const isLocal = () => ['localhost', '127.0.0.1', ''].includes(location.hostname);

async function waitForClaude(ms) {
  const end = Date.now() + ms;
  while (!(window.claude && typeof window.claude.use === 'function')) {
    if (Date.now() > end) return null;
    await new Promise((r) => setTimeout(r, 50));
  }
  return window.claude;
}

async function detectBackend() {
  if (backend) return backend;
  if (isLocal()) return (backend = 'ollama');
  try {
    const claude = await waitForClaude(1500);
    sample = claude ? await claude.use('sample') : null;
  } catch {
    sample = null;
  }
  return (backend = sample ? 'claude' : 'none');
}

/** AI GM 표시 이름 (상태 줄에 쓴다) */
export function gmLabel() {
  return backend === 'claude' ? '내 Claude' : C.OLLAMA_MODEL;
}

/** AI GM을 쓸 수 있는지 확인 */
export async function checkGM() {
  const b = await detectBackend();
  if (b === 'claude') return claudeBlocked ? { online: false, reason: claudeBlocked } : { online: true };
  if (b === 'none') return { online: false, reason: '이 주소에선 AI GM을 쓸 수 없음 — claude.ai 링크에서 플레이하세요' };
  return checkOllama();
}

/** Ollama 서버가 켜져 있고 설정한 모델이 있는지 확인 */
async function checkOllama() {
  try {
    const res = await fetchWithTimeout(`${C.OLLAMA_URL}/api/tags`, {}, C.GM_CHECK_TIMEOUT_MS);
    if (!res.ok) return { online: false, reason: '서버 응답 없음' };
    const data = await res.json();
    const names = (data.models || []).map((m) => m.name);
    const base = C.OLLAMA_MODEL.split(':')[0];
    const found = names.some((n) => n === C.OLLAMA_MODEL || n.split(':')[0] === base);
    return found ? { online: true } : { online: false, reason: `모델 ${C.OLLAMA_MODEL} 없음` };
  } catch {
    return { online: false, reason: '연결 안 됨' };
  }
}

let warmup = null;

/**
 * 모델을 GPU에 미리 올리고 첫 추론까지 한 번 돌려 둔다. 여러 번 불러도 한 번만 실행.
 * 적재 중에 요청을 끊으면 Ollama가 적재 자체를 취소하므로, 판정 제한시간과 별개로 충분히 기다린다.
 * 반환: 성공 여부 (실패하면 다음 호출 때 다시 시도)
 */
export function warmupGM() {
  if (backend === 'claude') return Promise.resolve(true); // 예열이 필요 없다
  if (!warmup) {
    warmup = fetchWithTimeout(`${C.OLLAMA_URL}/api/chat`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        model: C.OLLAMA_MODEL,
        stream: false,
        keep_alive: C.GM_KEEP_ALIVE,
        options: { num_predict: 1 },
        messages: [{ role: 'user', content: '준비' }],
      }),
    }, C.GM_WARMUP_TIMEOUT_MS)
      .then((res) => res.ok)
      .catch(() => false)
      .then((ok) => { if (!ok) warmup = null; return ok; });
  }
  return warmup;
}

/**
 * 한 번 호출. 반환: { kind: 'ok', data } | { kind: 'bad' } (파싱 실패, 재요청 대상) | { kind: 'down' } (시간 초과·연결 실패)
 */
async function callOnce(state, system, user) {
  if (state.aiCalls >= C.MAX_AI_CALLS_PER_RUN) return { kind: 'down' };
  if (backend === 'claude') return callClaude(state, system, user);
  if (!(await warmupGM())) return { kind: 'down' };
  state.aiCalls += 1;
  let res;
  try {
    res = await fetchWithTimeout(`${C.OLLAMA_URL}/api/chat`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        model: C.OLLAMA_MODEL,
        stream: false,
        format: 'json',
        keep_alive: C.GM_KEEP_ALIVE,
        options: { temperature: C.AI_TEMPERATURE },
        messages: [
          { role: 'system', content: system },
          { role: 'user', content: JSON.stringify(user) },
        ],
      }),
    }, C.AI_TIMEOUT_MS);
  } catch {
    warmup = null; // 모델이 내려갔을 수 있으니 다음 호출 때 다시 예열
    return { kind: 'down' };
  }
  if (!res.ok) { warmup = null; return { kind: 'down' }; }
  try {
    const body = await res.json();
    return { kind: 'ok', data: JSON.parse(body.message.content) };
  } catch {
    return { kind: 'bad' };
  }
}

/** 응답 글에서 첫 JSON 객체를 꺼낸다 (코드 블록이나 앞뒤 설명이 붙어 와도 된다) */
function extractJSON(text) {
  const start = text.indexOf('{');
  const end = text.lastIndexOf('}');
  if (start < 0 || end <= start) throw new Error('no json');
  return JSON.parse(text.slice(start, end + 1));
}

/** claude.ai 아티팩트에서 보는 사람의 Claude로 한 번 호출 (반환 형식은 callOnce와 같다) */
async function callClaude(state, system, user) {
  if (!sample || claudeBlocked) return { kind: 'down' };
  state.aiCalls += 1;
  const input = `${system}\n\n## 입력 (JSON)\n${JSON.stringify(user)}\n\n위 지시에 맞는 JSON 객체 하나만 출력하라. 다른 말이나 코드 블록 표시는 쓰지 않는다.`;
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), C.AI_TIMEOUT_MS);
  try {
    const { text } = await sample(input, { signal: ctrl.signal, cache: false });
    try {
      return { kind: 'ok', data: extractJSON(text || '') };
    } catch {
      return { kind: 'bad' };
    }
  } catch (e) {
    if (e && e.code === 'not_granted') claudeBlocked = 'Claude 사용이 허용되지 않음';
    return { kind: 'down' };
  } finally {
    clearTimeout(timer);
  }
}

/** 형식 검증을 통과할 때까지 최대 2회(최초 + 재요청 1회) 호출 */
async function callWithRetry(state, system, user, validate) {
  for (let attempt = 0; attempt < 2; attempt++) {
    const r = await callOnce(state, system, user);
    if (r.kind === 'down') return null;
    if (r.kind === 'ok') {
      const v = validate(r.data);
      if (v) return v;
    }
  }
  return null;
}

const cut = (s, n) => (s.length > n ? s.slice(0, n) : s);

function validateJudge(d, fallbackSummary) {
  if (!d || typeof d !== 'object') return null;
  if (d.valid === false) {
    const reason = typeof d.reason === 'string' && d.reason.trim() ? d.reason.trim() : '이 행동은 판정할 수 없습니다.';
    return { status: 'rejected', reason: cut(reason, 120) };
  }
  if (!C.STAT_KEYS.includes(d.stat) || !C.DIFFICULTIES.includes(d.difficulty)) return null;
  const s = d.text && typeof d.text.success === 'string' ? d.text.success.trim() : '';
  const f = d.text && typeof d.text.failure === 'string' ? d.text.failure.trim() : '';
  if (!s || !f) return null;
  const summary = typeof d.summary === 'string' && d.summary.trim() ? d.summary.trim() : fallbackSummary;
  return {
    status: 'ok',
    stat: d.stat,
    difficulty: d.difficulty,
    summary: cut(summary, 40),
    text: { success: cut(s, C.TEXT_MAX), failure: cut(f, C.TEXT_MAX) },
  };
}

/**
 * 직접 입력 판정.
 * 반환: { status: 'ok', stat, difficulty, summary, text } | { status: 'rejected', reason } | { status: 'fail' }
 */
export async function judge(state, event, playerAction) {
  if (!prompts.judge) return { status: 'fail' };
  const action = cut(playerAction.trim(), C.ACTION_MAX);
  const user = {
    semester: state.semester,
    playerName: state.playerName,
    trait: C.TRAITS[state.trait].name,
    stats: state.stats,
    recentHistory: state.history.slice(-C.RECENT_HISTORY).map((h) => h.summary),
    situation: event.situation,
    playerAction: action,
  };
  const r = await callWithRetry(state, prompts.judge, user, (d) => validateJudge(d, cut(action, 40)));
  return r || { status: 'fail' };
}

/** 엔딩 회고록. 실패하면 null (호출한 쪽이 기본 회고록을 쓴다) */
export async function requestMemoir(state, endingName) {
  if (!prompts.memoir) return null;
  const user = {
    playerName: state.playerName,
    trait: C.TRAITS[state.trait].name,
    stats: state.stats,
    ending: endingName,
    history: state.history.map((h) => `${h.semester}학기: ${h.summary}`),
  };
  return callWithRetry(state, prompts.memoir, user, (d) => {
    const m = d && typeof d.memoir === 'string' ? d.memoir.trim() : '';
    return m ? cut(m, C.MEMOIR_MAX) : null;
  });
}

export function fallbackMemoir(state) {
  return state.history.map((h) => `${h.semester}학기 — ${h.summary}`).join('\n');
}
