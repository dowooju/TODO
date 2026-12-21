import type { TagColor } from "../types";

/** 동그라미 일과표 한 칸. 분 단위 (0~1440). end < start 이면 자정을 넘긴다 (예: 잠 23:00~07:00) */
export interface RoutineSlot {
  id: string;
  start: number;
  end: number;
  label: string;
  color: TagColor;
}

export type RoutineKind = "weekday" | "weekend";

/** 주간 시간표 한 칸. 하루 안에서만 (start < end ≤ 1440) */
export interface WeekBlock extends RoutineSlot {
  /** 요일 0=일 ~ 6=토 */
  day: number;
}

export interface TimetableData {
  weekday: RoutineSlot[];
  weekend: RoutineSlot[];
  blocks: WeekBlock[];
}

export const DAY_NAMES = ["일", "월", "화", "수", "목", "금", "토"];

const STORAGE_KEY = "timetable-v1";

export const DEFAULT_TIMETABLE: TimetableData = {
  weekday: [
    { id: "d1", start: 23 * 60, end: 7 * 60, label: "잠", color: "sky" },
    { id: "d2", start: 7 * 60, end: 8 * 60, label: "아침 준비", color: "yellow" },
  ],
  weekend: [{ id: "e1", start: 0, end: 9 * 60, label: "잠", color: "sky" }],
  blocks: [],
};

export function loadTimetable(): TimetableData {
  try {
    const raw = globalThis.localStorage?.getItem(STORAGE_KEY);
    if (raw) {
      const saved = JSON.parse(raw) as Partial<TimetableData> & { week?: Record<string, string> };
      return {
        weekday: saved.weekday ?? DEFAULT_TIMETABLE.weekday,
        weekend: saved.weekend ?? DEFAULT_TIMETABLE.weekend,
        blocks: saved.blocks ?? blocksFromCells(saved.week ?? {}),
      };
    }
  } catch {
    // 깨진 값이면 기본값으로 시작한다
  }
  return DEFAULT_TIMETABLE;
}

/** 예전 주간 시간표(한 시간짜리 글자 칸)를 블록으로 옮긴다 */
function blocksFromCells(week: Record<string, string>): WeekBlock[] {
  return Object.entries(week).map(([key, label]) => {
    const [day, hour] = key.split("-").map(Number);
    return { id: crypto.randomUUID(), day, start: hour * 60, end: hour * 60 + 60, label, color: colorOfText(label) };
  });
}

export function saveTimetable(data: TimetableData) {
  globalThis.localStorage?.setItem(STORAGE_KEY, JSON.stringify(data));
}

/** 칸이 차지하는 시간 (분). 시작과 끝이 같으면 하루 종일 */
export function durationOf(slot: Pick<RoutineSlot, "start" | "end">): number {
  return (slot.end - slot.start + 1440) % 1440 || 1440;
}

/** 640 → "10:40" */
export function minutesToTime(m: number): string {
  const v = ((m % 1440) + 1440) % 1440;
  return `${String(Math.floor(v / 60)).padStart(2, "0")}:${String(v % 60).padStart(2, "0")}`;
}

/** 원 위의 점. 자정이 맨 위, 시계 방향 */
export function pointAt(cx: number, cy: number, r: number, minute: number): [number, number] {
  const a = (minute / 1440) * Math.PI * 2 - Math.PI / 2;
  return [cx + r * Math.cos(a), cy + r * Math.sin(a)];
}

/** 부채꼴 SVG path */
export function slicePath(cx: number, cy: number, r: number, slot: Pick<RoutineSlot, "start" | "end">): string {
  const d = durationOf(slot);
  if (d >= 1440) return `M ${cx - r} ${cy} A ${r} ${r} 0 1 1 ${cx + r} ${cy} A ${r} ${r} 0 1 1 ${cx - r} ${cy} Z`;
  const [x1, y1] = pointAt(cx, cy, r, slot.start);
  const [x2, y2] = pointAt(cx, cy, r, slot.start + d);
  return `M ${cx} ${cy} L ${x1} ${y1} A ${r} ${r} 0 ${d > 720 ? 1 : 0} 1 ${x2} ${y2} Z`;
}

/** 주간 시간표에서 쓰는 시각 표시. 하루 끝은 "24:00" */
export function clockLabel(m: number): string {
  return m === 1440 ? "24:00" : minutesToTime(m);
}

/** 보기 화면이 보여 줄 시간 (시 단위). 가장 이른 시작 ~ 가장 늦은 끝 */
export function hourRangeOf(blocks: WeekBlock[]): [number, number] | null {
  if (blocks.length === 0) return null;
  const from = Math.floor(Math.min(...blocks.map((b) => b.start)) / 60);
  const to = Math.ceil(Math.max(...blocks.map((b) => b.end)) / 60);
  return [from, Math.max(to, from + 1)];
}

/** 예전 글자 칸 색: 같은 글자는 늘 같은 색 */
export function colorOfText(text: string): TagColor {
  const colors: TagColor[] = ["pink", "sky", "yellow", "green", "purple", "orange", "teal"];
  let h = 0;
  for (const ch of text.trim()) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  return colors[h % colors.length];
}
