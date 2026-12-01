// 규칙 계산 (순수 함수). DOM이나 저장소에 접근하지 않으므로 tools/sim.js에서도 그대로 쓴다.
import * as C from './config.js';

export function clamp(v) {
  return Math.max(C.STAT_MIN, Math.min(C.STAT_MAX, Math.round(v)));
}

export function rollD20(rng = Math.random) {
  return 1 + Math.floor(rng() * 20);
}

export function modifier(statValue) {
  return Math.floor((statValue - C.MOD_PIVOT) / C.MOD_STEP);
}

export function gpa(grade) {
  return Math.min(C.GPA_MAX, Math.round(grade * C.GPA_FACTOR * 10) / 10);
}

export function createStats(traitKey) {
  const stats = { ...C.BASE_STATS };
  const trait = C.TRAITS[traitKey];
  if (trait) stats[trait.stat] = clamp(stats[trait.stat] + trait.bonus);
  return stats;
}

export function isRestAction(action) {
  return action.stat === 'stamina';
}

export function actionCost(action) {
  if (isRestAction(action)) return 0;
  return Number.isFinite(action.cost) ? action.cost : C.COST[action.difficulty];
}

/**
 * 한 번의 행동을 판정한다.
 * 처리 순서: 판정(피로 패널티는 비용을 빼기 전 체력으로 검사) → 판정 스탯 변화
 *           → 행동 비용·sideEffects 차감 → 대실패 추가 체력 감소
 */
export function resolveAction(stats, penaltyTurns, action, roll) {
  const rest = isRestAction(action);
  const mod = modifier(stats[action.stat]);
  const fatigue = !rest && stats.stamina <= C.FATIGUE_THRESHOLD ? C.FATIGUE_PENALTY : 0;
  const burnout = penaltyTurns > 0 ? C.BURNOUT_PENALTY : 0;
  const total = roll + mod + fatigue + burnout;
  const dc = C.DC[action.difficulty];

  let result;
  if (roll === C.CRIT_ROLL) result = 'critical';
  else if (roll === C.FUMBLE_ROLL) result = 'fumble';
  else result = total >= dc ? 'success' : 'failure';

  const reward = C.REWARD[action.difficulty];
  const statDelta = {
    critical: reward + C.CRIT_BONUS,
    success: reward,
    failure: C.FAIL_DELTA,
    fumble: C.FUMBLE_DELTA,
  }[result];

  const changes = {};
  const add = (key, v) => { if (v) changes[key] = (changes[key] || 0) + v; };
  add(action.stat, statDelta);
  add('stamina', -actionCost(action));
  for (const [key, v] of Object.entries(action.sideEffects || {})) {
    if (C.STAT_KEYS.includes(key)) add(key, v);
  }
  if (result === 'fumble') add('stamina', C.FUMBLE_STAMINA);

  const next = { ...stats };
  for (const [key, v] of Object.entries(changes)) next[key] = clamp(next[key] + v);

  // 실제 반영된 변화량 (clamp 후)
  const applied = {};
  for (const key of C.STAT_KEYS) {
    const d = next[key] - stats[key];
    if (d) applied[key] = d;
  }

  return {
    roll, mod, fatigue, burnout, total, dc, result,
    changes: applied,
    stats: next,
    penaltyTurns: penaltyTurns > 0 ? penaltyTurns - 1 : 0,
  };
}

/** 학기 종료 처리: 체력 0이면 번아웃, 아니면 회복 */
export function endSemester(stats, penaltyTurns) {
  const next = { ...stats };
  if (next.stamina <= 0) {
    next.stamina = C.BURNOUT_STAMINA;
    next.grade = clamp(next.grade + C.BURNOUT_GRADE);
    return { stats: next, penaltyTurns: C.BURNOUT_TURNS, burnout: true };
  }
  next.stamina = clamp(next.stamina + C.RECOVERY);
  return { stats: next, penaltyTurns, burnout: false };
}

/** 엔딩: 위에서부터 순서대로 검사해 처음 맞는 것. conditions는 '이상', max는 '이하' */
export function determineEnding(stats, endings) {
  return endings.find((e) =>
    Object.entries(e.conditions || {}).every(([key, min]) => stats[key] >= min)
    && Object.entries(e.max || {}).every(([key, max]) => stats[key] <= max)
  );
}
