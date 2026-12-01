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

/** Ollama 서버가 켜져 있고 설정한 모델이 있는지 확인 */
export async function checkGM() {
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
