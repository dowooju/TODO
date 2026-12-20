import { describe, expect, it } from "vitest";
import { PALETTE } from "./tagColors";
import { cardColors, daysSince, freshness, lastWorkLabel, mix } from "./freshness";

describe("신선도 (F-48)", () => {
  it("지난 날 수에 따라 태그 색의 진하기가 줄어든다", () => {
    const at = (days: number) => freshness(days);
    expect([0, 7, 8, 14, 15, 30, 31, 60, 61, 400].map(at)).toEqual([1, 1, 0.75, 0.75, 0.5, 0.5, 0.35, 0.35, 0.2, 0.2]);
  });

  it("날 수는 달력 날짜로 센다", () => {
    expect(daysSince("2026-12-10", "2026-12-17")).toBe(7);
    expect(daysSince("2026-12-20", "2026-12-17")).toBe(0);
  });

  it("오래될수록 흰색에 가까워진다", () => {
    const fresh = cardColors(PALETTE.sky, 1).bg;
    const old = cardColors(PALETTE.sky, 0.2).bg;
    expect(fresh).not.toBe(old);
    expect(old).toBe(mix("#ffffff", fresh, 0.2));
  });
});

describe("마지막 작업 날짜 표시 (F-47)", () => {
  it("30일 이내는 며칠 전, 그 뒤로는 달 단위", () => {
    expect(lastWorkLabel("2026-12-17", "2026-12-17")).toBe("오늘");
    expect(lastWorkLabel("2026-12-16", "2026-12-17")).toBe("1일 전");
    expect(lastWorkLabel("2026-12-03", "2026-12-17")).toBe("14일 전");
    expect(lastWorkLabel("2026-11-17", "2026-12-17")).toBe("30일 전");
    expect(lastWorkLabel("2026-11-16", "2026-12-17")).toBe("1달 전");
    expect(lastWorkLabel("2026-10-01", "2026-12-17")).toBe("2달 전");
  });
});
