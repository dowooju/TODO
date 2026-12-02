import { addMonths, isSameMonth } from "date-fns";
import { useEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode } from "react";
import { WEEKDAY_NAMES, monthCells, monthLabel, toKey, todayKey, weekdayColor } from "../lib/dates";
import { paletteOf } from "../lib/tagColors";
import { filterByTag, googleEventsOn, tasksByDate, useApp } from "../store";
import type { GoogleEvent, Tag, Task } from "../types";
import { GOOGLE_PALETTE, GoogleMark } from "./GoogleEvents";
import { useDateDroppable } from "./dnd";

/** ① 초기 화면 — 월간 달력 (F-1 ~ F-3) */
export function MonthCalendar() {
  const { month, tasks, tags, tagFilter, googleEvents, openMonth, openDay } = useApp();
  const cells = useMemo(() => monthCells(month), [month]);
  const byDate = useMemo(() => tasksByDate(filterByTag(tasks, tagFilter)), [tasks, tagFilter]);
  const tagMap = useMemo(() => new Map(tags.map((t) => [t.id, t])), [tags]);
  const today = todayKey();
  const isCurrentMonth = isSameMonth(month, new Date());

  return (
    <section className="flex h-full flex-col" aria-label="월간 달력">
      <div className="relative mb-3 flex items-center justify-center gap-8">
        <button type="button" aria-label="이전 달" onClick={() => openMonth(addMonths(month, -1))} className="px-2 text-xl">
          ◀
        </button>
        <h2 className="min-w-32 text-center text-lg font-bold">{monthLabel(month)}</h2>
        <button type="button" aria-label="다음 달" onClick={() => openMonth(addMonths(month, 1))} className="px-2 text-xl">
          ▶
        </button>
        {!isCurrentMonth && (
          <button
            type="button"
            onClick={() => openMonth(new Date(new Date().getFullYear(), new Date().getMonth(), 1))}
            className="absolute right-0 rounded-full border border-brand-300 px-3 py-0.5 text-xs text-brand-500 hover:bg-brand-50"
          >
            오늘
          </button>
        )}
      </div>

      <div className="grid grid-cols-7 pb-1 text-center text-xs">
        {WEEKDAY_NAMES.map((name, i) => (
          <div key={name} className={weekdayColor(i)}>
            {name}
          </div>
        ))}
      </div>

      <div className="grid flex-1 grid-cols-7 border-l border-t border-[#ece3e6]" style={{ gridAutoRows: "1fr" }}>
        {cells.map((date, i) =>
          date ? (
            <DayCell
              key={toKey(date)}
              dateKey={toKey(date)}
              day={date.getDate()}
              isToday={toKey(date) === today}
              tasks={byDate.get(toKey(date)) ?? []}
              // 태그로 거를 때는 태그가 없는 구글 일정은 숨긴다
              events={tagFilter ? [] : googleEventsOn(googleEvents, toKey(date))}
              tagMap={tagMap}
              onOpen={() => openDay(toKey(date))}
            />
          ) : (
            <div key={`empty-${i}`} className="border-b border-r border-[#ece3e6] bg-[#fcfafb]" />
          ),
        )}
      </div>
    </section>
  );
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
  tasks,
  events,
  tagMap,
  onOpen,
}: {
  dateKey: string;
  day: number;
  isToday: boolean;
  tasks: Task[];
  events: GoogleEvent[];
  tagMap: Map<string, Tag>;
  onOpen: () => void;
}) {
  const { dropRef, isOver } = useDateDroppable(dateKey);
  // 구글 일정(시간 순) 먼저, 그다음 할 일(만든 순서)
  const total = events.length + tasks.length;
  const { ref, shown, hidden } = useFitLines(total);
  const shownEvents = events.slice(0, shown);
  const shownTasks = tasks.slice(0, Math.max(0, shown - events.length));

  return (
    <button
      ref={dropRef}
      type="button"
      data-date={dateKey}
      aria-label={`${dateKey} 할 일 ${tasks.length}개${events.length ? `, 구글 일정 ${events.length}개` : ""}`}
      onClick={onOpen}
      className={`flex min-h-16 min-w-0 flex-col items-stretch overflow-hidden border-b border-r border-[#ece3e6] p-1 text-left text-sm transition-colors ${
        isToday ? "bg-brand-50" : "bg-white"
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
      <div ref={ref} className="min-h-0 flex-1 overflow-hidden">
        {shownEvents.map((e) => (
          <CellLine key={e.id} title={`${e.startTime ?? "종일"} ${e.summary} (구글 캘린더)`}>
            <GoogleMark size={11} />
            <span className="font-bold" style={{ color: GOOGLE_PALETTE.text }}>
              [구글]
            </span>
            <span className="text-gray-700">{e.summary}</span>
          </CellLine>
        ))}
        {shownTasks.map((t) => {
          const tag = t.tagId ? tagMap.get(t.tagId) : undefined;
          return (
            <CellLine key={t.id} title={t.title}>
              <MiniCheck done={t.done} />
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
function MiniCheck({ done }: { done: boolean }) {
  return (
    <span
      aria-hidden
      className="flex h-[11px] w-[11px] shrink-0 items-center justify-center rounded-[2px] border border-gray-400 bg-white"
    >
      {done && (
        <svg viewBox="0 0 12 12" className="h-[9px] w-[9px] text-gray-400">
          <path d="M2.5 6.5l2.2 2.2L9.5 3.8" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
        </svg>
      )}
    </span>
  );
}
