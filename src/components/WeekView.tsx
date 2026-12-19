import { addDays } from "date-fns";
import { useEffect, useMemo, useRef } from "react";
import { WEEKDAY_NAMES, dayLabel, fromKey, toKey, todayKey, weekDays, weekLabel } from "../lib/dates";
import { paletteOf } from "../lib/tagColors";
import { dayItems, filterByTag, googleEventsOn, periodsOn, useApp } from "../store";
import type { Period, Tag, Task } from "../types";
import { Checkbox, TagLabel, addButton } from "./common";
import { SortableList, useDateDroppable, useDayListDroppable, useTaskDraggable, useWeekShiftDroppable } from "./dnd";
import { periodInk, periodRange } from "./PeriodLines";
import { GoogleEventItem } from "./GoogleEvents";

/** ② 날짜 선택 시 — 주간 바 + 해당 날짜 체크리스트 (F-5) */
export function WeekView() {
  return (
    <section className="flex h-full flex-col" aria-label="주간 체크리스트">
      <WeekHeader />
      <WeekBar />
      <DayChecklist />
    </section>
  );
}

/** 본문 맨 위 `◀ 11월 4주차 ▶`. 월간 화면의 달 표시와 같은 자리, 구분되도록 핑크 글자 (F-32b) */
function WeekHeader() {
  const { selectedDate, openDay } = useApp();
  const shiftWeek = (n: number) => openDay(toKey(addDays(fromKey(selectedDate), n * 7)));

  return (
    <div className="mb-3 flex items-center justify-center gap-8 text-brand-500">
      <button type="button" aria-label="이전 주" className="rounded-md px-2 text-xl" onClick={() => shiftWeek(-1)}>
        ◀
      </button>
      <h2 className="min-w-32 text-center text-lg font-bold">{weekLabel(selectedDate)}</h2>
      <button type="button" aria-label="다음 주" className="rounded-md px-2 text-xl" onClick={() => shiftWeek(1)}>
        ▶
      </button>
    </div>
  );
}

function WeekBar() {
  const { selectedDate, openDay, openMonth } = useApp();
  const days = useMemo(() => weekDays(selectedDate), [selectedDate]);
  const today = todayKey();
  const shiftWeek = (n: number) => openDay(toKey(addDays(fromKey(selectedDate), n * 7)));

  return (
    <div className="flex items-stretch gap-1">
      <WeekShiftZone direction={-1} onShift={() => shiftWeek(-1)} />
      <div className="grid flex-1 grid-cols-7 border-l border-t border-[#ece3e6]">
        {days.map((d, i) => {
          const key = toKey(d);
          const selected = key === selectedDate;
          return (
            <WeekDay
              key={key}
              date={d}
              index={i}
              selected={selected}
              isToday={key === today}
              // 이미 선택한 날짜를 한 번 더 누르면 월간 달력으로 돌아간다
              onOpen={() => (selected ? openMonth() : openDay(key))}
            />
          );
        })}
      </div>
      <WeekShiftZone direction={1} onShift={() => shiftWeek(1)} />
    </div>
  );
}

/**
 * 주간 바 양옆의 화살표. 누르면 한 주 이동하고,
 * 할 일을 끌고 있는 채로 위에 올려 두면 0.6초마다 한 주씩 넘어간다 (다른 주로 옮길 때).
 */
function WeekShiftZone({ direction, onShift }: { direction: -1 | 1; onShift: () => void }) {
  const { dropRef, isOver, isDragging } = useWeekShiftDroppable(direction === 1 ? "next" : "prev");
  const shiftRef = useRef(onShift);
  shiftRef.current = onShift;

  useEffect(() => {
    if (!isOver) return;
    const t = setInterval(() => shiftRef.current(), 600);
    return () => clearInterval(t);
  }, [isOver]);

  const label = direction === 1 ? "다음 주" : "이전 주";
  return (
    <button
      ref={dropRef}
      type="button"
      aria-label={label}
      title={isDragging ? `여기에 올려 두면 ${label}로 넘어가요` : label}
      onClick={onShift}
      className={`flex w-7 shrink-0 items-center justify-center rounded-md text-sm transition-colors ${
        isOver
          ? "bg-brand-400 text-white"
          : isDragging
            ? "bg-brand-100 text-brand-500"
            : "text-gray-300 hover:bg-brand-50 hover:text-brand-400"
      }`}
    >
      {direction === 1 ? "▶" : "◀"}
    </button>
  );
}

function WeekDay({
  date,
  index,
  selected,
  isToday,
  onOpen,
}: {
  date: Date;
  index: number;
  selected: boolean;
  isToday: boolean;
  onOpen: () => void;
}) {
  const key = toKey(date);
  const { dropRef, isOver } = useDateDroppable(key);
  return (
    <button
      ref={dropRef}
      type="button"
      data-date={key}
      aria-pressed={selected}
      aria-label={`${key} 선택`}
      title={selected ? "한 번 더 누르면 월간 달력으로 가요" : undefined}
      onClick={onOpen}
      className={`relative flex flex-col items-center border-b border-r border-[#ece3e6] py-2.5 leading-5 ${
        selected ? "bg-brand-400 font-bold text-white" : "bg-white hover:bg-brand-50"
      } ${isOver ? "z-10 ring-2 ring-brand-500 ring-inset" : ""}`}
    >
      <span className={selected ? "" : index === 0 ? "text-sunday" : index === 6 ? "text-saturday" : ""}>
        {WEEKDAY_NAMES[index]}
      </span>
      <span>{date.getDate()}</span>
      {isToday && !selected && <span className="absolute top-1.5 right-2 h-1.5 w-1.5 rounded-full bg-brand-400" />}
    </button>
  );
}

function DayChecklist() {
  const { selectedDate, tasks, tags, tagFilter, detailId, openForm, googleEvents, periods, dayOrders } = useApp();
  const dayPeriods = useMemo(
    () => periodsOn(tagFilter ? periods.filter((p) => p.tagId === tagFilter) : periods, selectedDate),
    [periods, selectedDate, tagFilter],
  );
  const events = useMemo(
    () => (tagFilter ? [] : googleEventsOn(googleEvents, selectedDate)),
    [googleEvents, selectedDate, tagFilter],
  );
  const items = useMemo(
    () => filterByTag(tasks, tagFilter).filter((t) => t.date === selectedDate),
    [tasks, tagFilter, selectedDate],
  );
  const tagMap = useMemo(() => new Map(tags.map((t) => [t.id, t])), [tags]);
  // 할 일과 구글 일정을 한 목록으로, 사용자가 정한 순서대로
  const list = useMemo(() => dayItems(items, events, dayOrders[selectedDate]), [items, events, dayOrders, selectedDate]);
  // 빈 곳에 놓아도 이 날짜로 (언젠가 할 일 옮기기, 업무 방 할 일 복사)
  const { dropRef, isOver } = useDayListDroppable(selectedDate);

  return (
    <div className="mt-5 flex min-h-0 flex-1 flex-col">
      <div className="mb-3 flex min-w-0 items-center gap-4">
        <h2 className="shrink-0 font-bold">{dayLabel(selectedDate)} 체크리스트</h2>
        <PeriodStrip periods={dayPeriods} tagMap={tagMap} />
      </div>
      <ul
        ref={dropRef}
        className={`-mr-1 flex-1 space-y-2.5 overflow-y-auto rounded-lg pr-1 pb-1 transition-colors ${isOver ? "bg-brand-50" : ""}`}
      >
        {/* 할 일과 구글 캘린더 일정을 끌어서 다른 항목 위에 놓으면 순서가 바뀐다 */}
        <SortableList ids={list.map((x) => x.id)}>
          {list.map((x) =>
            x.kind === "event" ? (
              <GoogleEventItem key={x.id} event={x.event} date={selectedDate} />
            ) : (
              <ChecklistItem
                key={x.id}
                task={x.task}
                tag={x.task.tagId ? tagMap.get(x.task.tagId) : undefined}
                selected={x.id === detailId}
              />
            ),
          )}
        </SortableList>
        {items.length === 0 && events.length === 0 && (
          <li className="py-10 text-center text-sm text-gray-400">
            이 날의 할 일이 없어요.
            <br />
            오른쪽 언젠가 할 일을 끌어와도 돼요.
          </li>
        )}
      </ul>
      <button type="button" className={`${addButton} mt-3`} onClick={() => openForm({ mode: "create", date: selectedDate })}>
        + 할 일 추가
      </button>
    </div>
  );
}

function ChecklistItem({ task, tag, selected }: { task: Task; tag: Tag | undefined; selected: boolean }) {
  const { toggleDone, openDetail, openForm, projects } = useApp();
  const project = task.projectId ? projects.find((p) => p.id === task.projectId) : undefined;
  const { dragRef, dragProps, dragStyle, isDragging } = useTaskDraggable(task.id, task.date);
  const p = paletteOf(tag, task.done);

  return (
    <li ref={dragRef} {...dragProps} style={dragStyle} className={isDragging ? "relative z-10 opacity-40" : ""}>
      <div
        role="button"
        tabIndex={0}
        aria-label={`${task.title} 상세 보기`}
        title="더블클릭하면 수정할 수 있어요"
        onClick={() => openDetail(selected ? null : task.id)}
        onDoubleClick={() => {
          // 더블클릭의 두 번 클릭으로 상세가 열렸다 닫히므로 여기서 다시 연다
          openDetail(task.id);
          openForm({ mode: "edit", taskId: task.id });
        }}
        onKeyDown={(e) => (e.key === "Enter" || e.key === " ") && (e.preventDefault(), openDetail(task.id))}
        className="flex w-full cursor-pointer items-start gap-1.5 rounded-lg px-4 py-3 text-left text-[15px] transition-shadow hover:shadow-sm"
        style={{
          background: p.bg,
          // 선택한 항목은 진한 테두리로 강조 (F-6)
          border: `${selected ? 2 : 1}px solid ${selected ? p.text : p.border}`,
          margin: selected ? 0 : 1,
        }}
      >
        <span className="mt-[3px]">
          <Checkbox checked={task.done} onToggle={() => toggleDone(task.id)} label={`${task.title} 완료`} />
        </span>
        {/* 제목이 길면 줄바꿈해서 전부 보여주고 카드 높이가 늘어난다 (F-11a) */}
        <span className={`min-w-0 flex-1 break-words ${task.done ? "text-gray-400 line-through" : ""} ${selected ? "font-semibold" : ""}`}>
          <TagLabel tag={tag} done={task.done} /> {task.title}
          {/* 프로젝트에서 복사한 할 일: 제목 옆에 프로젝트 이름 알약 (F-44, 기간 일정 알약과 같은 모양) */}
          {project && (
            <span
              title={`${project.name} 프로젝트에서 복사한 할 일`}
              className="ml-1.5 inline-block rounded-full px-2 py-px align-[1px] text-[12px] font-semibold whitespace-nowrap text-white"
              style={{ background: task.done ? "#b8b8b8" : periodInk(tag) }}
            >
              {project.name}
            </span>
          )}
        </span>
        {task.dueTime && <span className="mt-0.5 shrink-0 text-xs text-gray-500">{task.dueTime}</span>}
        <span className="shrink-0 text-gray-400">›</span>
      </div>
    </li>
  );
}

/**
 * 그날에 걸친 기간 일정. 체크리스트 항목과 따로, 제목 옆에 색을 꽉 채운 동그란 라벨(흰 글씨)로 보여준다.
 * 칸이 모자라면 끝을 흐리게 자른다. 누르면 수정.
 */
function PeriodStrip({ periods, tagMap }: { periods: Period[]; tagMap: Map<string, Tag> }) {
  const { openPeriodForm } = useApp();
  if (periods.length === 0) return null;
  return (
    <div
      className="relative flex min-w-0 flex-1 gap-3 overflow-hidden whitespace-nowrap"
      aria-label="기간 일정"
      title={periods.map((p) => `${p.title} (${periodRange(p)})`).join("\n")}
    >
      {periods.map((p) => {
        const ink = periodInk(p.tagId ? tagMap.get(p.tagId) : undefined);
        return (
          <button
            key={p.id}
            type="button"
            aria-label={`기간 일정 ${p.title} ${periodRange(p)}`}
            onClick={() => openPeriodForm({ mode: "edit", periodId: p.id })}
            className="shrink-0 rounded-full px-2.5 py-0.5 text-[13px] font-semibold text-white hover:opacity-80"
            style={{ background: ink }}
          >
            {p.title}
          </button>
        );
      })}
      <FadeEdge />
    </div>
  );
}

/** 넘치는 기간 일정 줄의 오른쪽 끝을 흐리게 (줄 맨 끝에 겹쳐 놓는 그라데이션) */
function FadeEdge() {
  return <span aria-hidden className="pointer-events-none absolute inset-y-0 right-0 w-8 bg-gradient-to-r from-transparent to-white" />;
}
