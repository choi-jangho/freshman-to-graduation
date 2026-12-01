// 밸런스 시뮬레이터: 게임과 같은 rules.js·config.js와 실제 data/events.json으로 돌린다.
// 사용법: node tools/sim.js [판 수=20000] [시드=1]
import { readFileSync } from 'node:fs';
import * as C from '../js/config.js';
import { rollD20, resolveAction, endSemester, determineEnding, createStats, actionCost } from '../js/rules.js';
import { pickEvent } from '../js/events.js';

const root = new URL('..', import.meta.url);
const events = JSON.parse(readFileSync(new URL('data/events.json', root), 'utf8'));
const endings = JSON.parse(readFileSync(new URL('data/endings.json', root), 'utf8'));

const N = Number(process.argv[2]) || 20000;
let seed = Number(process.argv[3]) || 1;

// 재현 가능한 난수 (mulberry32)
function rng() {
  seed |= 0; seed = (seed + 0x6d2b79f5) | 0;
  let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}

// ───────── 이벤트 작성 규칙 검사 (기획서 5장)
function validateEvents() {
  const problems = [];
  const statCount = Object.fromEntries(C.STAT_KEYS.map((k) => [k, 0]));
  for (const e of events) {
    if (e.choices.length !== 3) problems.push(`${e.id}: 선택지가 3개가 아님`);
    const stats = e.choices.map((c) => c.stat);
    const diffs = e.choices.map((c) => c.difficulty).sort().join(',');
    if (new Set(stats).size !== stats.length) problems.push(`${e.id}: 같은 스탯이 중복됨`);
    if (diffs !== 'easy,hard,normal') problems.push(`${e.id}: 난이도가 쉬움·보통·어려움 하나씩이 아님`);
    stats.forEach((s) => { statCount[s] += 1; });
  }
  for (const [k, n] of Object.entries(statCount)) {
    if (n < 13 || n > 17) problems.push(`${C.STAT_LABELS[k]} 판정 선택지 ${n}개 (13~17개여야 함)`);
  }
  const perSem = {};
  events.forEach((e) => { perSem[e.semester] = (perSem[e.semester] || 0) + 1; });
  return { problems, statCount, perSem, total: events.length };
}

// ───────── 플레이어 전략
const DIFF_ORDER = { easy: 0, normal: 1, hard: 2 };

function deficits(stats, conditions) {
  return Object.entries(conditions)
    .map(([k, min]) => [k, min - stats[k]])
    .filter(([, d]) => d > 0)
    .sort((a, b) => b[1] - a[1]);
}

function preferHard(mode, stats) {
  if (mode === 'hard') return true;
  if (mode === 'easy') return false;
  // 조절: hard 비용을 내고도 피로 기준선 위에 남으면 hard
  return stats.stamina - C.COST.hard > C.FATIGUE_THRESHOLD;
}

function chooseAction(stats, ev, strat) {
  if (strat.mode === 'random') return ev.choices[Math.floor(rng() * ev.choices.length)];

  const need = deficits(stats, strat.target);
  const hardFirst = preferHard(strat.mode, stats);
  const diffFor = () => (strat.mode === 'easy' ? 'easy' : strat.mode === 'hard' ? 'hard' : hardFirst ? 'hard' : 'normal');
  const rest = ev.choices.find((c) => c.stat === 'stamina');
  const tired = stats.stamina <= C.FATIGUE_THRESHOLD + 5;

  // 직접 입력 학기: 필요한 스탯을 고를 수 있고, 난이도는 성향대로 받는다고 가정
  if (ev.freeInput) {
    if (tired || !need.length) return { stat: 'stamina', difficulty: diffFor() };
    return { stat: need[0][0], difficulty: diffFor() };
  }

  if (tired && rest) return rest;
  const needed = new Set(need.map(([k]) => k));
  const candidates = ev.choices.filter((c) => needed.has(c.stat));
  if (!candidates.length) return rest || [...ev.choices].sort((a, b) => actionCost(a) - actionCost(b))[0];
  candidates.sort((a, b) => (hardFirst
    ? DIFF_ORDER[b.difficulty] - DIFF_ORDER[a.difficulty]
    : DIFF_ORDER[a.difficulty] - DIFF_ORDER[b.difficulty]));
  return candidates[0];
}

function playOne(strat) {
  const trait = strat.trait === 'random' ? Object.keys(C.TRAITS)[Math.floor(rng() * 4)] : strat.trait;
  let stats = createStats(trait);
  let penaltyTurns = 0;
  const used = [];
  let fatigue = 0;
  let burnouts = 0;
  for (let sem = 1; sem <= C.TOTAL_SEMESTERS; sem++) {
    const ev = pickEvent(events, sem, used, rng);
    used.push(ev.id);
    const action = chooseAction(stats, ev, strat);
    const r = resolveAction(stats, penaltyTurns, action, rollD20(rng));
    if (r.fatigue) fatigue += 1;
    stats = r.stats;
    penaltyTurns = r.penaltyTurns;
    const e = endSemester(stats, penaltyTurns);
    if (e.burnout) burnouts += 1;
    stats = e.stats;
    penaltyTurns = e.penaltyTurns;
  }
  return { ending: determineEnding(stats, endings).id, fatigue, burnouts };
}

const corp = endings.find((e) => e.id === 'corp_offer').conditions;
const startup = endings.find((e) => e.id === 'startup').conditions;
const valedictorian = endings.find((e) => e.id === 'valedictorian').conditions;
const STRATEGIES = [
  { name: '스펙러, 최종합격 노림, easy 위주', trait: 'specer', target: corp, mode: 'easy' },
  { name: '스펙러, 최종합격 노림, hard 위주', trait: 'specer', target: corp, mode: 'hard' },
  { name: '스펙러, 최종합격 노림, 체력 보고 조절', trait: 'specer', target: corp, mode: 'adaptive' },
  { name: '모범생, 최종합격 노림, 체력 보고 조절', trait: 'diligent', target: corp, mode: 'adaptive' },
  { name: '모범생, 수석 노림, 체력 보고 조절', trait: 'diligent', target: valedictorian, mode: 'adaptive' },
  { name: '모범생, 수석 노림, hard 위주', trait: 'diligent', target: valedictorian, mode: 'hard' },
  { name: '인싸, 창업 노림, 체력 보고 조절', trait: 'insider', target: startup, mode: 'adaptive' },
  { name: '무작위 선택 (성향 무작위)', trait: 'random', target: {}, mode: 'random' },
];

// ───────── 실행
const v = validateEvents();
console.log(`\n이벤트 검사: ${v.total}개, 학기별 ${JSON.stringify(v.perSem)}`);
console.log(`판정 스탯 분포: ${C.STAT_KEYS.map((k) => `${C.STAT_LABELS[k]} ${v.statCount[k]}`).join(', ')}`);
console.log(v.problems.length ? `규칙 위반:\n  - ${v.problems.join('\n  - ')}` : '작성 규칙: 모두 통과');

console.log(`\n시뮬레이션: 전략별 ${N.toLocaleString()}판\n`);
const pct = (n) => `${((n / N) * 100).toFixed(0)}%`.padStart(5);
const endingCols = endings.map((e) => e.name.replace(/\s/g, ''));
console.log(`${'플레이 방식'.padEnd(26)} ${endingCols.map((n) => n.padStart(6)).join(' ')}  피로/판  번아웃`);
for (const strat of STRATEGIES) {
  const count = Object.fromEntries(endings.map((e) => [e.id, 0]));
  let fatigue = 0;
  let burnout = 0;
  for (let i = 0; i < N; i++) {
    const r = playOne(strat);
    count[r.ending] += 1;
    fatigue += r.fatigue;
    if (r.burnouts) burnout += 1;
  }
  const cols = endings.map((e, i) => pct(count[e.id]).padStart(Math.max(6, endingCols[i].length * 2)));
  console.log(`${strat.name.padEnd(26)} ${cols.join(' ')}  ${(fatigue / N).toFixed(2).padStart(5)}  ${pct(burnout)}`);
}
console.log('\n목표 범위: 목표를 정한 플레이 45~60%, 무작위 플레이(좋은 엔딩 합계) 20% 이하');
