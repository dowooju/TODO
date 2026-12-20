/**
 * 업무 방 카드의 신선도 (F-47, F-48).
 * 마지막으로 작업한 날이 오래될수록 카드의 태그 색이 연해진다 (GitHub 잔디처럼).
 */
import { differenceInCalendarDays, isValid, parseISO } from "date-fns";
import type { Palette } from "./tagColors";
import { fromKey, toKey } from "./dates";

/** 마지막 작업 날짜부터 오늘까지 지난 날 수 (미래 날짜는 0) */
export function daysSince(lastKey: string, todayKey: string): number {
  return Math.max(0, differenceInCalendarDays(fromKey(todayKey), fromKey(lastKey)));
}

/** 태그 색의 진하기 (F-48): 0~7일 100% · 8~14일 75% · 15~30일 50% · 1~2달 35% · 2달 넘음 20% */
export function freshness(days: number): number {
  if (days <= 7) return 1;
  if (days <= 14) return 0.75;
  if (days <= 30) return 0.5;
  if (days <= 60) return 0.35;
  return 0.2;
}

/** 카드에 쓰는 마지막 작업 날짜 (F-47): 오늘은 "오늘", 30일 이내는 "3일 전", 그 뒤로는 "1달 전", "2달 전" */
export function lastWorkLabel(lastKey: string, todayKey: string): string {
  const days = daysSince(lastKey, todayKey);
  if (days === 0) return "오늘";
  if (days <= 30) return `${days}일 전`;
  return `${Math.floor(days / 30)}달 전`;
}

/** ISO 시각(UTC) → 이 PC 시간대의 날짜 YYYY-MM-DD. 읽을 수 없는 값이면 오늘 */
export function localDateKey(iso: string): string {
  const d = parseISO(iso);
  return toKey(isValid(d) ? d : new Date());
}

const hex = (c: string) => [1, 3, 5].map((i) => parseInt(c.slice(i, i + 2), 16));
const toHex = (rgb: number[]) => `#${rgb.map((v) => Math.round(v).toString(16).padStart(2, "0")).join("")}`;
/** a 와 b 를 섞는다. t=0 이면 a, t=1 이면 b */
export const mix = (a: string, b: string, t: number) => {
  const [x, y] = [hex(a), hex(b)];
  return toHex(x.map((v, i) => v + (y[i] - v) * t));
};

/**
 * 신선도에 맞춘 카드 색.
 * 태그 색이 이미 파스텔이라 100% 는 배경색과 테두리색의 중간쯤으로 조금 진하게 잡고,
 * 오래될수록 흰색 쪽으로 섞는다. 테두리는 너무 연해지지 않게 해서 카드 경계가 보이게 둔다.
 */
export function cardColors(palette: Palette, strength: number): { bg: string; border: string } {
  const full = mix(palette.bg, palette.border, 0.55);
  return {
    bg: mix("#ffffff", full, strength),
    border: mix("#ffffff", palette.border, Math.max(strength, 0.6)),
  };
}
