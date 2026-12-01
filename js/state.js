// gameState 생성·저장·불러오기 (localStorage 키: gameState)
import { SAVE_KEY, TOTAL_SEMESTERS, TRAITS } from './config.js';
import { createStats } from './rules.js';

export function createState(playerName, trait) {
  return {
    playerName,
    trait,
    semester: 1,
    stats: createStats(trait),
    penaltyTurns: 0,
    aiCalls: 0,
    usedEventIds: [],
    history: [],
    turn: null,      // 진행 중인 학기: { semester, eventId, rejects, freeClosed, resolved, display }
    notice: null,    // 다음 화면에 띄울 알림 (번아웃 등)
    ending: null,    // 엔딩 id
    memoir: null,    // 받은 회고록 (다시 열어도 AI를 또 부르지 않게)
  };
}

export function saveState(state) {
  try {
    localStorage.setItem(SAVE_KEY, JSON.stringify(state));
  } catch {
    // 저장이 막힌 환경(사생활 보호 모드 등)에서도 게임은 계속 진행된다
  }
}

export function loadState() {
  try {
    const raw = localStorage.getItem(SAVE_KEY);
    if (!raw) return null;
    const s = JSON.parse(raw);
    const ok = s && typeof s.playerName === 'string' && TRAITS[s.trait] && s.stats
      && Number.isInteger(s.semester) && s.semester >= 1 && s.semester <= TOTAL_SEMESTERS
      && Array.isArray(s.history);
    return ok ? s : null;
  } catch {
    return null;
  }
}

export function hasSave() {
  return loadState() !== null;
}

export function clearState() {
  try {
    localStorage.removeItem(SAVE_KEY);
  } catch {
    // 무시
  }
}
