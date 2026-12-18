import { addDays, addMonths, endOfMonth, isSameMonth, startOfMonth, startOfWeek } from "date-fns";
import {
  useEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
  type PointerEvent as ReactPointerEvent,
  type ReactNode,
} from "react";
import { WEEKDAY_NAMES, monthCells, monthLabel, toKey, todayKey, weekdayColor } from "../lib/dates";
import { setHoveredDate } from "../lib/pasteTarget";
import { paletteOf } from "../lib/tagColors";
import { dayItems, filterByTag, googleEventsOn, tasksByDate, useApp, type DayItem } from "../store";
import type { Period, Tag } from "../types";
import { GOOGLE_PALETTE, GoogleMark } from "./GoogleEvents";
import { useDateDroppable } from "./dnd";
import { PREVIEW_ID, PeriodLines, contentOffset, layoutWeek } from "./PeriodLines";

/** ① 초기 화면 — 월간 달력 (F-1 ~ F-3) + 기간 일정 선 */
export function MonthCalendar() {
  const { month, tasks, tags, tagFilter, googleEvents, periods, dayOrders, openMonth, openDay, openPeriodForm } = useApp();
  const byDate = useMemo(() => tasksByDate(filterByTag(tasks, tagFilter)), [tasks, tagFilter]);
  const tagMap = useMemo(() => new Map(tags.map((t) => [t.id, t])), [tags]);
  const today = todayKey();
  const isCurrentMonth = isSameMonth(month, new Date());

  // 이번 달을 덮는 주들. 앞뒤 달 날짜도 실제 날짜로 채워서 기간 일정 선이 달을 넘어 이어지게 한다
  const weeks = useMemo(() => {
    const rows = monthCells(month).length / 7;
    const start = startOfWeek(startOfMonth(month), { weekStartsOn: 0 });
    return Array.from({ length: rows }, (_, r) => Array.from({ length: 7 }, (_, c) => addDays(start, r * 7 + c)));
  }, [month]);

  const monthFirst = toKey(startOfMonth(month));
  const monthLast = toKey(endOfMonth(month));

  const drag = useRangeDrag({
    onCreate: (a, b) => openPeriodForm({ mode: "create", startDate: a < b ? a : b, endDate: a < b ? b : a }),
    shiftMonth: (n) => openMonth(addMonths(useApp.getState().month, n)),
  });

  const shownPeriods = useMemo(() => {
    const list = tagFilter ? periods.filter((p) => p.tagId === tagFilter) : [...periods];
    if (drag.range) {
      const { start, end } = drag.range;
      list.push(previewPeriod(start < end ? start : end, start < end ? end : start));
    }
    return list;
  }, [periods, tagFilter, drag.range]);

  return (
    <section className="flex h-full flex-col" aria-label="월간 달력">
      <div className="relative mb-3 flex items-center justify-center gap-8">
        <button
          type="button"
          aria-label="이전 달"
          data-month-shift="-1"
          onClick={() => openMonth(addMonths(month, -1))}
          className={`rounded-md px-2 text-xl ${drag.range ? "bg-brand-100 text-brand-500" : ""}`}
        >
          ◀
        </button>
        <h2 className="min-w-32 text-center text-lg font-bold">{monthLabel(month)}</h2>
        <button
          type="button"
          aria-label="다음 달"
          data-month-shift="1"
          onClick={() => openMonth(addMonths(month, 1))}
          className={`rounded-md px-2 text-xl ${drag.range ? "bg-brand-100 text-brand-500" : ""}`}
        >
          ▶
        </button>
        {drag.range ? (
          <span className="absolute right-0 text-xs text-brand-500">◀ ▶ 에 올려 두면 달이 넘어가요</span>
        ) : (
          !isCurrentMonth && (
            <button
              type="button"
              onClick={() => openMonth(new Date(new Date().getFullYear(), new Date().getMonth(), 1))}
              className="absolute right-0 rounded-full border border-brand-300 px-3 py-0.5 text-xs text-brand-500 hover:bg-brand-50"
            >
              오늘
            </button>
          )
        )}
      </div>

      <div className="grid grid-cols-7 pb-1 text-center text-xs">
        {WEEKDAY_NAMES.map((name, i) => (
          <div key={name} className={weekdayColor(i)}>
            {name}
          </div>
        ))}
      </div>

      {/* 칸을 꾹 누른 채 다른 날짜까지 끌면 기간 일정을 만든다 */}
      <div className="flex flex-1 flex-col border-l border-t border-[#ece3e6]" style={{ touchAction: "none" }}>
        {weeks.map((week, w) => {
          const keys = week.map(toKey);
          const { segments, lanes } = layoutWeek(keys, shownPeriods, monthFirst, monthLast);
          const offset = contentOffset(lanes);
          return (
            <div key={keys[0]} className="relative grid min-h-0 flex-1 grid-cols-7">
              {week.map((date, c) => {
                const key = keys[c];
                const inMonth = isSameMonth(date, month);
                const inRange = drag.range && inSpan(key, drag.range.start, drag.range.end);
                return (
                  <DayCell
                    key={key}
                    dateKey={key}
                    day={date.getDate()}
                    isToday={key === today}
                    outside={!inMonth}
                    highlighted={!!inRange}
                    contentTop={offset}
                    // 주간 체크리스트와 같은 순서. 태그로 거를 때는 태그가 없는 구글 일정은 숨긴다
                    items={
                      inMonth
                        ? dayItems(byDate.get(key) ?? [], tagFilter ? [] : googleEventsOn(googleEvents, key), dayOrders[key])
                        : []
                    }
                    tagMap={tagMap}
                    onPointerDown={(e) => drag.begin(e, key)}
                    onOpen={() => !drag.consumeClick() && openDay(key)}
                  />
                );
              })}
              <PeriodLines
                segments={segments}
                tagMap={tagMap}
                weekIndex={w}
                onOpen={(id) => openPeriodForm({ mode: "edit", periodId: id })}
              />
            </div>
          );
        })}
      </div>
    </section>
  );
}

const inSpan = (key: string, a: string, b: string) => (a < b ? a <= key && key <= b : b <= key && key <= a);

function previewPeriod(startDate: string, endDate: string): Period {
  return { id: PREVIEW_ID, title: "새 기간 일정", startDate, endDate, tagId: null, createdAt: "", updatedAt: "" };
}

/**
 * 달력 칸을 누른 채 끌어서 날짜 범위를 고른다.
 * - 다른 날짜까지 끌고 놓으면 onCreate(시작, 끝)
 * - 끄는 중에 ◀ ▶ (data-month-shift) 위에 올려 두면 0.7초마다 한 달씩 넘어간다
 * - 제자리에서 떼면 평소처럼 클릭으로 처리된다
 */
function useRangeDrag({ onCreate, shiftMonth }: { onCreate: (a: string, b: string) => void; shiftMonth: (n: number) => void }) {
  const [range, setRange] = useState<{ start: string; end: string } | null>(null);
  const handlers = useRef({ onCreate, shiftMonth });
  handlers.current = { onCreate, shiftMonth };
  const swallowClick = useRef(false);
  const cleanup = useRef<() => void>(() => {});

  useEffect(() => () => cleanup.current(), []);

  const begin = (e: ReactPointerEvent, start: string) => {
    if (e.button !== 0) return;
    let end = start;
    let dragging = false;
    let hoverShift = 0;
    let timer: ReturnType<typeof setInterval> | undefined;

    const move = (ev: PointerEvent) => {
      const el = document.elementFromPoint(ev.clientX, ev.clientY) as HTMLElement | null;
      const shift = Number(el?.closest<HTMLElement>("[data-month-shift]")?.dataset.monthShift ?? 0);
      if (shift !== hoverShift) {
        clearInterval(timer);
        hoverShift = shift;
        if (shift && dragging) timer = setInterval(() => handlers.current.shiftMonth(shift), 700);
      }
      const key = el?.closest<HTMLElement>("[data-date]")?.dataset.date;
      if (key) end = key;
      if (end !== start) dragging = true;
      if (dragging) setRange({ start, end });
    };
    const stop = (create: boolean) => {
      cleanup.current();
      setRange(null);
      if (dragging) {
        // 끌었다 놓은 자리의 클릭은 날짜 열기로 처리하지 않는다
        swallowClick.current = true;
        setTimeout(() => (swallowClick.current = false), 0);
        if (create && end !== start) handlers.current.onCreate(start, end);
      }
    };
    const up = () => stop(true);
    const cancel = () => stop(false);
    const key = (ev: KeyboardEvent) => ev.key === "Escape" && stop(false);

    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up);
    window.addEventListener("pointercancel", cancel);
    window.addEventListener("keydown", key);
    cleanup.current = () => {
      clearInterval(timer);
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", up);
      window.removeEventListener("pointercancel", cancel);
      window.removeEventListener("keydown", key);
      cleanup.current = () => {};
    };
  };

  return { range, begin, consumeClick: () => swallowClick.current };
}

/** 한 줄 높이(px). 칸 높이에 맞춰 몇 줄까지 보여줄지 계산할 때 쓴다 */
const LINE_H = 18;

/** 칸 안에 들어가는 줄 수. 창 크기가 바뀌면 다시 계산한다 */
function useFitLines(total: number) {
  const ref = useRef<HTMLDivElement>(null);
  const [capacity, setCapacity] = useState(3);
  useEffect(() => {
    const el = ref.current;
    if (!el || typeof ResizeObserver === "undefined") return;
    const ro = new ResizeObserver(() => setCapacity(Math.max(1, Math.floor(el.clientHeight / LINE_H))));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  // 다 안 들어가면 마지막 줄은 "+N개" 표시에 쓴다
  const shown = total <= capacity ? total : Math.max(0, capacity - 1);
  return { ref, shown, hidden: total - shown };
}

/** 칸 너비를 넘는 제목은 잘라내고, 잘리는 끝 글자는 흐려지게 한다 */
const fadeEnd: CSSProperties = {
  maskImage: "linear-gradient(to right, black calc(100% - 1.4em), transparent)",
  WebkitMaskImage: "linear-gradient(to right, black calc(100% - 1.4em), transparent)",
};

function DayCell({
  dateKey,
  day,
  isToday,
  outside,
  highlighted,
  contentTop,
  items,
  tagMap,
  onPointerDown,
  onOpen,
}: {
  dateKey: string;
  day: number;
  isToday: boolean;
  /** 앞뒤 달 날짜: 흐리게, 할 일은 표시하지 않는다 */
  outside: boolean;
  /** 기간 일정을 끄는 중에 고른 범위 */
  highlighted: boolean;
  /** 기간 일정 선 아래로 할 일 목록을 내리는 높이(px) */
  contentTop: number;
  /** 그날 할 일 + 구글 일정 (정한 순서대로) */
  items: DayItem[];
  tagMap: Map<string, Tag>;
  onPointerDown: (e: ReactPointerEvent) => void;
  onOpen: () => void;
}) {
  const { dropRef, isOver } = useDateDroppable(dateKey);
  const { ref, shown, hidden } = useFitLines(items.length);
  const taskCount = items.filter((x) => x.kind === "task").length;
  const eventCount = items.length - taskCount;

  return (
    <button
      ref={dropRef}
      type="button"
      data-date={dateKey}
      aria-label={`${dateKey} 할 일 ${taskCount}개${eventCount ? `, 구글 일정 ${eventCount}개` : ""}`}
      onClick={onOpen}
      onPointerDown={onPointerDown}
      onPointerEnter={() => setHoveredDate(dateKey)}
      onPointerLeave={() => setHoveredDate(null)}
      className={`flex min-h-16 min-w-0 flex-col items-stretch overflow-hidden border-b border-r border-[#ece3e6] p-1 text-left text-sm transition-colors ${
        highlighted ? "bg-brand-100/60" : isToday ? "bg-brand-50" : outside ? "bg-[#fcfafb] text-gray-300" : "bg-white"
      } hover:bg-brand-50 ${isOver ? "relative z-10 ring-2 ring-brand-500 ring-inset" : ""}`}
    >
      <span className="mb-0.5 flex">
        {/* 오늘은 칸 전체 대신 날짜 숫자만 핑크 동그라미로 강조해서 일정 글자가 잘 보이게 한다 */}
        <span
          className={`flex h-6 min-w-6 items-center justify-center rounded-full px-1 ${
            isToday ? "bg-brand-400 font-bold text-white" : ""
          }`}
        >
          {day}
        </span>
      </span>
      <div ref={ref} className="min-h-0 flex-1 overflow-hidden" style={{ marginTop: contentTop }}>
        {items.slice(0, shown).map((x) => {
          if (x.kind === "event") {
            const e = x.event;
            return (
              <CellLine key={x.id} title={`${e.startTime ?? "종일"} ${e.summary} (구글 캘린더)`}>
                <GoogleMark size={11} />
                <span className="font-bold" style={{ color: GOOGLE_PALETTE.text }}>
                  [구글]
                </span>
                <span className="text-gray-700">{e.summary}</span>
              </CellLine>
            );
          }
          const t = x.task;
          const tag = t.tagId ? tagMap.get(t.tagId) : undefined;
          return (
            <CellLine key={x.id} title={t.title}>
              {/* 프로젝트에서 복사한 할 일은 네모를 태그 색으로 (F-44) */}
              <MiniCheck done={t.done} color={t.projectId ? paletteOf(tag, t.done).text : undefined} />
              {tag && (
                <span className="font-bold" style={{ color: paletteOf(tag, t.done).text }}>
                  [{tag.name}]
                </span>
              )}
              <span className={t.done ? "text-gray-400 line-through" : "text-gray-700"}>{t.title}</span>
            </CellLine>
          );
        })}
        {hidden > 0 && (
          <span className="block pl-1 text-[11px] leading-[18px] text-gray-400">+{hidden}개 더</span>
        )}
      </div>
    </button>
  );
}

function CellLine({ title, children }: { title: string; children: ReactNode }) {
  return (
    <span
      title={title}
      className="flex items-center gap-[3px] overflow-hidden pl-0.5 text-[12px] whitespace-nowrap"
      style={{ ...fadeEnd, height: LINE_H }}
    >
      {children}
    </span>
  );
}

/** 칸 안의 작은 체크박스 (보기 전용. 체크는 주간 화면에서) */
function MiniCheck({ done, color }: { done: boolean; color?: string }) {
  return (
    <span
      aria-hidden
      className="flex h-[11px] w-[11px] shrink-0 items-center justify-center rounded-[2px] border border-gray-400 bg-white"
      style={color ? { borderColor: color, background: color } : undefined}
    >
      {done && (
        <svg viewBox="0 0 12 12" className={`h-[9px] w-[9px] ${color ? "text-white" : "text-gray-400"}`}>
          <path d="M2.5 6.5l2.2 2.2L9.5 3.8" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
        </svg>
      )}
    </span>
  );
}
