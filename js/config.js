// 모든 수치는 이 파일에만 둔다. 밸런스 조정은 이 파일과 data/events.json 수정만으로 끝나야 한다.

export const SAVE_KEY = 'gameState';
export const TOTAL_SEMESTERS = 8;
export const NAME_MAX = 10;
export const ACTION_MAX = 100;

// 스탯
export const STAT_KEYS = ['grade', 'network', 'stamina', 'spec'];
export const STAT_LABELS = { grade: '학점', network: '인맥', stamina: '체력', spec: '스펙' };
export const BASE_STATS = { grade: 50, network: 50, stamina: 70, spec: 40 };
export const STAT_MIN = 0;
export const STAT_MAX = 100;
export const GPA_FACTOR = 0.045;
export const GPA_MAX = 4.5;

// 성향: 상태·데이터에는 영문 키, 화면·AI 요청에는 한글 이름
export const TRAITS = {
  diligent: { name: '모범생', stat: 'grade', bonus: 10, desc: '학점 +10으로 시작' },
  insider: { name: '인싸', stat: 'network', bonus: 10, desc: '인맥 +10으로 시작' },
  athlete: { name: '체력왕', stat: 'stamina', bonus: 10, desc: '체력 +10으로 시작' },
  specer: { name: '스펙러', stat: 'spec', bonus: 10, desc: '스펙 +10으로 시작' },
};

// 판정
export const DIFFICULTIES = ['easy', 'normal', 'hard'];
export const DIFF_LABELS = { easy: '쉬움', normal: '보통', hard: '어려움' };
export const DC = { easy: 8, normal: 11, hard: 14 };
export const MOD_PIVOT = 50;
export const MOD_STEP = 10;
export const CRIT_ROLL = 20;
export const FUMBLE_ROLL = 1;

// 결과 등급별 판정 스탯 변화
export const REWARD = { easy: 6, normal: 12, hard: 20 };
export const CRIT_BONUS = 6;
export const FAIL_DELTA = -2;
export const FUMBLE_DELTA = -6;
export const FUMBLE_STAMINA = -5;

// 행동 비용
export const COST = { easy: 7, normal: 12, hard: 18 };

// 패널티
export const FATIGUE_THRESHOLD = 30;
export const FATIGUE_PENALTY = -2;
export const BURNOUT_PENALTY = -2;
export const BURNOUT_TURNS = 2;
export const BURNOUT_STAMINA = 10;
export const BURNOUT_GRADE = -5;

// 학기 종료 회복
export const RECOVERY = 5;

// 결과 등급 이름과 대성공·대실패 머리말
export const RESULT_LABELS = { critical: '대성공', success: '성공', failure: '실패', fumble: '대실패' };
export const CRIT_LINE = '모든 것이 맞아떨어졌다.';
export const FUMBLE_LINE = '하필이면 최악의 순간이었다.';

// AI GM (로컬 Ollama)
export const OLLAMA_URL = 'http://localhost:11434';
export const OLLAMA_MODEL = 'exaone3.5:7.8b';
export const AI_TIMEOUT_MS = 90000;         // GPU 없는 PC(CPU 추론)에선 판정 한 번에 40초 안팎 걸린다
export const GM_CHECK_TIMEOUT_MS = 2500;
export const GM_WARMUP_TIMEOUT_MS = 180000; // 첫 모델 적재(외장하드면 20~50초)는 판정 제한시간과 따로 기다린다
export const AI_TEMPERATURE = 0.3;          // 낮을수록 같은 행동에 같은 스탯을 고른다
export const GM_KEEP_ALIVE = '60m';         // 학기 사이에 쉬어도 모델을 내리지 않게
export const MAX_AI_CALLS_PER_RUN = 14;
export const MAX_REJECTS = 2;
export const RECENT_HISTORY = 3;
export const TEXT_MAX = 300;
export const MEMOIR_MAX = 800;

// 연출
export const DICE_ANIM_MS = 1000;
export const DICE_TICK_MS = 60;
export const TYPE_SPEED_MS = 24;
export const TOAST_MS = 2600;

// 픽셀 연출
export const DICE_PIXEL_SCALE = 3;   // 주사위 캔버스 48×42 → 화면 144×126
export const DICE_LAND_MS = 160;     // 착지할 때 찌그러지는 시간
export const DICE_EFFECT_MS = 900;   // 착지 후 등급 이펙트 재생 시간
export const HERO_PIXEL_SCALE = 3;   // 프로필 초상화 24×24 → 화면 72×72
