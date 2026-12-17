import { describe, expect, it } from "vitest";
import { changedItems, clampRect, firstFit, gridRows, placeCard, type GridItem } from "./grid";

const item = (id: string, x: number, y: number, w = 1, h = 1): GridItem => ({ id, x, y, w, h });

describe("firstFit", () => {
  it("위에서부터 왼쪽부터 처음 나오는 빈칸", () => {
    expect(firstFit([], 1, 1)).toEqual({ x: 0, y: 0 });
    expect(firstFit([item("a", 0, 0, 3, 2)], 1, 1)).toEqual({ x: 3, y: 0 });
    // 가로 6칸이 다 차면 다음 줄
    const row = [0, 1, 2, 3, 4, 5].map((x) => item(String(x), x, 0));
    expect(firstFit(row, 1, 1)).toEqual({ x: 0, y: 1 });
  });

  it("큰 카드는 통째로 들어가는 자리를 찾는다", () => {
    // (3,0) 만 비어 있으면 2x2 는 못 들어간다
    const taken = [item("a", 0, 0, 3, 2), item("b", 4, 0, 2, 1)];
    expect(firstFit(taken, 2, 2)).toEqual({ x: 3, y: 1 });
  });
});

describe("clampRect", () => {
  it("크기는 1~3칸, 위치는 격자 안으로", () => {
    expect(clampRect({ x: 5, y: -2, w: 4, h: 0 })).toEqual({ x: 3, y: 0, w: 3, h: 1 });
    expect(clampRect({ x: 2.4, y: 1.6, w: 1.5, h: 2.4 })).toEqual({ x: 2, y: 2, w: 2, h: 2 });
  });
});

describe("placeCard", () => {
  it("겹친 카드를 아래로 밀어내고, 밀린 카드가 또 다른 카드를 민다", () => {
    const items = [item("a", 0, 0), item("b", 1, 0), item("c", 1, 1)];
    // a 를 2x2 로 키우면 b 가 밀리고, 밀린 b 에 c 가 다시 밀린다
    const out = placeCard(items, "a", { x: 0, y: 0, w: 2, h: 2 });
    expect(out).toEqual([item("a", 0, 0, 2, 2), item("b", 1, 2), item("c", 1, 3)]);
  });

  it("빈칸은 당기지 않는다 (F-60)", () => {
    const items = [item("a", 0, 0), item("b", 0, 3)];
    const out = placeCard(items, "a", { x: 2, y: 0, w: 1, h: 1 });
    expect(out).toEqual([item("a", 2, 0), item("b", 0, 3)]);
  });

  it("겹치지 않으면 다른 카드는 그대로", () => {
    const items = [item("a", 0, 0), item("b", 5, 0)];
    expect(placeCard(items, "a", { x: 4, y: 0, w: 1, h: 1 })).toEqual([item("a", 4, 0), item("b", 5, 0)]);
  });
});

describe("changedItems / gridRows", () => {
  it("바뀐 카드만 고른다", () => {
    const before = [item("a", 0, 0), item("b", 1, 0)];
    const after = [item("a", 0, 0), item("b", 1, 1)];
    expect(changedItems(before, after)).toEqual([item("b", 1, 1)]);
  });

  it("가장 아래 카드 밑으로 2칸까지 (F-61)", () => {
    expect(gridRows([])).toBe(2);
    expect(gridRows([item("a", 0, 0, 3, 2), item("b", 0, 4)])).toBe(7);
  });
});
