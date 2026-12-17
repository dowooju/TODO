/**
 * 업무 방 대시보드 격자 (F-57~F-62).
 * 가로 6칸으로 고정하고, 카드는 가로·세로 1~3칸이다. Rust projects.rs 와 같은 규칙.
 */

export const GRID_COLS = 6;
export const MAX_SPAN = 3;
/** 가장 아래 카드 밑으로 스크롤할 수 있는 여유 칸 수 (F-61) */
export const SCROLL_SLACK = 2;

export interface GridRect {
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface GridItem extends GridRect {
  id: string;
}

export function overlaps(a: GridRect, b: GridRect): boolean {
  return a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
}

const clampSpan = (n: number) => Math.min(MAX_SPAN, Math.max(1, Math.round(n)));

/** 카드가 격자 안에 들어오도록 크기와 위치를 맞춘다 */
export function clampRect(r: GridRect): GridRect {
  const w = clampSpan(r.w);
  const h = clampSpan(r.h);
  return { w, h, x: Math.min(GRID_COLS - w, Math.max(0, Math.round(r.x))), y: Math.max(0, Math.round(r.y)) };
}

/** 위에서부터, 왼쪽부터 처음 나오는 w×h 빈자리 (F-58, F-62) */
export function firstFit(taken: GridRect[], w: number, h: number): { x: number; y: number } {
  const cw = clampSpan(w);
  const ch = clampSpan(h);
  for (let y = 0; ; y++) {
    for (let x = 0; x <= GRID_COLS - cw; x++) {
      if (!taken.some((t) => overlaps(t, { x, y, w: cw, h: ch }))) return { x, y };
    }
  }
}

/**
 * `moved` 카드를 `to` 자리에 놓고, 겹친 카드를 아래로 밀어낸다 (F-60).
 * 밀려난 카드가 또 다른 카드와 겹치면 그 카드도 차례로 밀린다. 빈칸은 당기지 않는다.
 */
export function placeCard(items: GridItem[], movedId: string, to: GridRect): GridItem[] {
  const target = clampRect(to);
  const moved = { id: movedId, ...target };
  const others = items
    .filter((it) => it.id !== movedId)
    .sort((a, b) => a.y - b.y || a.x - b.x)
    .map((it) => ({ ...it }));

  const placed: GridItem[] = [moved];
  for (const it of others) {
    // 이미 놓인 카드와 겹치는 동안 겹친 카드의 바로 아래로 내린다
    for (;;) {
      const hit = placed.find((p) => overlaps(p, it));
      if (!hit) break;
      it.y = hit.y + hit.h;
    }
    placed.push(it);
  }
  const byId = new Map(placed.map((p) => [p.id, p]));
  return items.map((it) => byId.get(it.id) ?? it);
}

/** 바뀐 카드만 골라낸다 (저장할 때 보낼 것) */
export function changedItems(before: GridItem[], after: GridItem[]): GridItem[] {
  const old = new Map(before.map((b) => [b.id, b]));
  return after.filter((a) => {
    const b = old.get(a.id);
    return !b || b.x !== a.x || b.y !== a.y || b.w !== a.w || b.h !== a.h;
  });
}

/** 격자에 그릴 줄 수: 가장 아래 카드 밑으로 2칸까지 (F-61) */
export function gridRows(items: GridRect[]): number {
  const bottom = Math.max(0, ...items.map((it) => it.y + it.h));
  return bottom + SCROLL_SLACK;
}
