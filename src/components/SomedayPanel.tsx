import { useMemo, useState } from "react";
import { todayKey } from "../lib/dates";
import { paletteOf } from "../lib/tagColors";
import { filterByTag, somedayTasks, useApp } from "../store";
import type { Tag, Task } from "../types";
import { TagLabel, addButton } from "./common";
import { SortableList, useSomedayDroppable, useTaskDraggable } from "./dnd";

/** 오른쪽 "언젠가 할 일" 패널 (F-4, F-8, F-12, F-17) */
export function SomedayPanel() {
  const { tasks, tags, tagFilter, openForm } = useApp();
  const items = useMemo(() => somedayTasks(filterByTag(tasks, tagFilter), tags), [tasks, tags, tagFilter]);
  const tagMap = useMemo(() => new Map(tags.map((t) => [t.id, t])), [tags]);
  // 태그별로 묶는다 (태그 관리의 순서대로, 태그 없는 항목은 마지막). 묶음 안에서만 순서를 바꿀 수 있다
  const groups = useMemo(() => {
    const map = new Map<string, Task[]>();
    for (const t of items) {
      const key = t.tagId ?? "";
      map.set(key, [...(map.get(key) ?? []), t]);
    }
    return [...map.entries()];
  }, [items]);
  // 달력의 할 일을 여기로 끌어 놓으면 날짜가 해제된다 (F-14)
  const { dropRef, isOver } = useSomedayDroppable();

  return (
    <aside
      ref={dropRef}
      aria-label="언젠가 할 일"
      className={`flex h-full flex-col rounded-2xl border p-4 transition-colors ${
        isOver ? "border-brand-400 bg-brand-50" : "border-brand-100 bg-[#fdf8fa]"
      }`}
    >
      <h2 className="mb-3 font-bold">언젠가 할 일</h2>
      <ul className="-mr-1 flex-1 space-y-2.5 overflow-y-auto pr-1">
        {groups.map(([key, group]) => (
          <SortableList key={key || "none"} ids={group.map((t) => t.id)}>
            {group.map((t) => (
              <SomedayItem key={t.id} task={t} tag={t.tagId ? tagMap.get(t.tagId) : undefined} />
            ))}
          </SortableList>
        ))}
        {items.length === 0 && (
          <li className="py-8 text-center text-sm leading-6 text-gray-400">
            날짜를 정하지 않은 할 일이 여기에 모여요.
            <br />
            언젠가 하고 싶은 일을 적어 보세요!
          </li>
        )}
      </ul>
      <button type="button" className={`${addButton} mt-3`} onClick={() => openForm({ mode: "create", date: null })}>
        + 할 일 추가
      </button>
    </aside>
  );
}

/** 언젠가 패널 항목. 체크박스 없이 [태그] 제목만 보이고, 마우스를 올리면 오늘 하기·휴지통이 나타난다 (F-12, F-12a) */
function SomedayItem({ task, tag }: { task: Task; tag: Tag | undefined }) {
  const { moveTask, openForm, deleteTask } = useApp();
  const { dragRef, dragProps, dragStyle, isDragging } = useTaskDraggable(task.id);
  const [confirming, setConfirming] = useState(false);
  const p = paletteOf(tag, task.done);
  // 버튼을 누를 때 카드 끌기가 시작되지 않게 한다
  const noDrag = (e: React.PointerEvent) => e.stopPropagation();
  // 제목이 최대한 보이도록 마우스를 올렸을 때만 나타난다
  const onHover = "hidden group-focus-within:inline-flex group-hover:inline-flex";

  return (
    <li
      ref={dragRef}
      {...dragProps}
      className={`group flex cursor-grab items-center gap-1.5 rounded-lg border px-3 py-2.5 text-sm ${
        isDragging ? "relative z-10 opacity-40" : ""
      }`}
      style={{ background: p.bg, borderColor: p.border, ...dragStyle }}
      onDoubleClick={() => openForm({ mode: "edit", taskId: task.id })}
    >
      <TagLabel tag={tag} done={task.done} />
      {/* 한 줄을 넘으면 … 으로 줄인다 (F-11a) */}
      <span className={`min-w-0 flex-1 truncate ${task.done ? "text-gray-400 line-through" : ""}`} title={task.title}>
        {task.title}
      </span>
      {confirming ? (
        // 확인 중에는 마우스를 치워도 그대로 보인다
        <span className="flex shrink-0 gap-1" onPointerDown={noDrag} onDoubleClick={(e) => e.stopPropagation()}>
          <button
            type="button"
            onClick={() => deleteTask(task.id)}
            className="rounded-full bg-brand-500 px-2 py-0.5 text-xs font-semibold text-white shadow-sm hover:bg-brand-600"
          >
            삭제
          </button>
          <button
            type="button"
            onClick={() => setConfirming(false)}
            className="rounded-full bg-white px-2 py-0.5 text-xs font-semibold text-gray-500 shadow-sm hover:bg-gray-50"
          >
            취소
          </button>
        </span>
      ) : (
        <>
          {!task.done && (
            <button
              type="button"
              onClick={() => moveTask(task.id, todayKey())}
              onPointerDown={noDrag}
              className={`${onHover} shrink-0 rounded-full bg-white px-2 py-0.5 text-xs font-semibold text-brand-500 shadow-sm hover:bg-brand-50`}
            >
              오늘 하기
            </button>
          )}
          <button
            type="button"
            aria-label={`${task.title} 삭제`}
            title="삭제"
            onClick={() => setConfirming(true)}
            onPointerDown={noDrag}
            onDoubleClick={(e) => e.stopPropagation()}
            className={`${onHover} h-6 w-6 shrink-0 items-center justify-center rounded-full bg-white text-gray-400 shadow-sm hover:text-brand-500`}
          >
            <TrashIcon />
          </button>
        </>
      )}
    </li>
  );
}

function TrashIcon() {
  return (
    <svg viewBox="0 0 16 16" className="h-3.5 w-3.5" fill="none" stroke="currentColor" strokeWidth="1.5" aria-hidden>
      <path d="M2.5 4h11M6 4V2.75h4V4M4 4l.7 9.25h6.6L12 4M6.75 6.5v4.5M9.25 6.5v4.5" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}
