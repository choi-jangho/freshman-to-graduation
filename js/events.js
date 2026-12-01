// 이벤트 로드와 학기별 추첨

export async function loadJSON(path) {
  const res = await fetch(path);
  if (!res.ok) throw new Error(`${path} 를 불러오지 못했습니다 (${res.status})`);
  return res.json();
}

export function pickEvent(events, semester, usedIds, rng = Math.random) {
  const pool = events.filter((e) => e.semester === semester && !usedIds.includes(e.id));
  const candidates = pool.length ? pool : events.filter((e) => e.semester === semester);
  return candidates[Math.floor(rng() * candidates.length)];
}
