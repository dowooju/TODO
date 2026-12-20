/**
 * 끌어오기 (F-13, F-14)
 * - 언젠가 패널 항목 → 달력/주간 바의 날짜 칸: 그 날짜로 지정
 * - 체크리스트 항목 → 언젠가 패널: 날짜 해제
 * - 체크리스트 항목 → 다른 날짜 칸: 날짜 변경
 * - 같은 묶음(같은 날짜 / 언젠가 할 일의 같은 태그) 안의 다른 항목 위: 순서 바꾸기
 * - "업무 방 할 일" 패널의 하위 할 일 → 날짜 칸이나 그날 체크리스트: 그 날짜로 복사 (F-42)
 */
import {
  DndContext,
  DragOverlay,
  PointerSensor,
  pointerWithin,
  useDraggable,
  useDroppable,
  useSensor,
  useSensors,
  type CollisionDetection,
  type DragEndEvent,
  type DragStartEvent,
  type Modifier,
} from "@dnd-kit/core";
import { SortableContext, arrayMove, useSortable, verticalListSortingStrategy } from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import { useState, type ReactNode } from "react";
import { paletteOf } from "../lib/tagColors";
import { GOOGLE_PALETTE } from "./GoogleEvents";
import { filterByTag, fullDayOrder, useApp } from "../store";
import type { Task } from "../types";

export const SOMEDAY_DROP_ID = "someday";
const dateDropId = (dateKey: string) => `date:${dateKey}`;
/** 업무 방 하위 할 일을 끌 때의 ID (할 일 ID 와 겹치지 않게) */
const PROJECT_TASK_PREFIX = "ptask:";

/**
 * 끌고 있는 미리보기가 항상 마우스 바로 옆에 붙도록 옮긴다.
 * 그대로 두면 카드의 왼쪽 위 기준으로 그려져서, 카드 오른쪽 빈 곳을 잡으면 미리보기가 멀리 떨어져 보인다.
 */
const followCursor: Modifier = ({ activatorEvent, draggingNodeRect, transform }) => {
  if (!draggingNodeRect || !activatorEvent || !("clientX" in activatorEvent)) return transform;
  const { clientX, clientY } = activatorEvent as PointerEvent;
  return {
    ...transform,
    x: transform.x + clientX - draggingNodeRect.left - 14,
    y: transform.y + clientY - draggingNodeRect.top - draggingNodeRect.height / 2,
  };
};

const isAreaId = (id: string) =>
  id === SOMEDAY_DROP_ID || id.startsWith("date:") || id.startsWith("day:") || id.startsWith("week:");
/** 날짜 칸(date:) 또는 주간 화면 체크리스트의 빈 곳(day:)이 가리키는 날짜 */
const dateOfArea = (id: string) =>
  id.startsWith("date:") ? id.slice(5) : id.startsWith("day:") ? id.slice(4) : undefined;

/** 마우스 아래의 칸들 중 할 일 항목을 먼저 고른다 (항목은 언젠가 패널 같은 큰 칸 안에 들어 있으므로) */
const itemsFirst: CollisionDetection = (args) => {
  const hits = pointerWithin(args);
  return [...hits.filter((h) => !isAreaId(String(h.id))), ...hits.filter((h) => isAreaId(String(h.id)))];
};

/** 같은 묶음: 같은 날짜, 또는 둘 다 언젠가 할 일이면서 같은 태그 */
const sameGroup = (a: Task, b: Task) => (a.date || b.date ? a.date === b.date : a.tagId === b.tagId);

export function DndProvider({ children }: { children: ReactNode }) {
  const { tasks, tags, tagFilter, googleEvents, projects, projectTasks, moveTask, reorderTasks, setDayOrder, copyProjectTaskTo } =
    useApp();
  const [activeId, setActiveId] = useState<string | null>(null);
  // 5px 이상 움직여야 드래그로 본다. 그 전에는 일반 클릭으로 처리된다.
  const sensors = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 5 } }));

  const onDragStart = (e: DragStartEvent) => setActiveId(String(e.active.id));
  const onDragEnd = (e: DragEndEvent) => {
    setActiveId(null);
    const activeKey = String(e.active.id);
    const over = e.over?.id ? String(e.over.id) : null;
    if (!over || over === activeKey) return;

    // 업무 방 하위 할 일: 놓은 날짜로 복사. 언젠가 패널 등 날짜가 없는 곳은 무시한다
    if (activeKey.startsWith(PROJECT_TASK_PREFIX)) {
      const date =
        (e.over?.data.current?.date as string | undefined) ??
        (dateOfArea(over) ?? tasks.find((t) => t.id === over)?.date);
      if (date) copyProjectTaskTo(activeKey.slice(PROJECT_TASK_PREFIX.length), date);
      return;
    }

    // 같은 날 체크리스트 안(할 일 + 구글 일정)에서 순서 바꾸기
    const activeDate = e.active.data.current?.date as string | undefined;
    const overDate = e.over?.data.current?.date as string | undefined;
    if (activeDate && activeDate === overDate) {
      const visible = (e.active.data.current?.sortable?.items ?? []) as string[];
      const moved = arrayMove(visible, visible.indexOf(activeKey), visible.indexOf(over));
      // 태그로 걸러 보는 중이면 숨은 항목 자리는 그대로 두고 보이는 항목끼리만 자리를 바꾼다
      const shown = new Set(visible);
      let k = 0;
      const full = fullDayOrder(activeDate, useApp.getState()).map((id) => (shown.has(id) ? moved[k++] : id));
      setDayOrder(activeDate, full);
      return;
    }

    const task = tasks.find((t) => t.id === activeKey);
    if (!task) return; // 구글 일정은 날짜를 옮길 수 없다

    const overTask = tasks.find((t) => t.id === over);
    if (overTask) {
      if (sameGroup(task, overTask)) {
        // 화면에 보이는 순서 그대로 묶음을 만든 뒤 자리만 옮긴다
        const group = filterByTag(tasks, tagFilter).filter((t) => sameGroup(t, task));
        const ids = group.map((t) => t.id);
        reorderTasks(arrayMove(ids, ids.indexOf(task.id), ids.indexOf(overTask.id)));
      } else if (task.date !== overTask.date) {
        // 다른 날짜(또는 언젠가 할 일) 목록의 항목 위에 놓으면 그쪽으로 옮긴다
        moveTask(task.id, overTask.date);
      }
      return;
    }

    const target = over === SOMEDAY_DROP_ID ? null : dateOfArea(over);
    if (target === undefined || target === task.date) return;
    moveTask(task.id, target);
  };

  const active = activeId ? tasks.find((t) => t.id === activeId) : undefined;
  const activeEvent = activeId?.startsWith("gcal:") ? googleEvents.find((g) => `gcal:${g.id}` === activeId) : undefined;
  const tag = active?.tagId ? tags.find((t) => t.id === active.tagId) : undefined;
  const p = paletteOf(tag, active?.done);
  const activeSub = activeId?.startsWith(PROJECT_TASK_PREFIX)
    ? projectTasks.find((t) => PROJECT_TASK_PREFIX + t.id === activeId)
    : undefined;
  const subProject = activeSub ? projects.find((x) => x.id === activeSub.projectId) : undefined;
  const subTag = subProject?.tagId ? tags.find((t) => t.id === subProject.tagId) : undefined;
  const sp = paletteOf(subTag);

  return (
    <DndContext
      sensors={sensors}
      collisionDetection={itemsFirst}
      onDragStart={onDragStart}
      onDragEnd={onDragEnd}
      onDragCancel={() => setActiveId(null)}
    >
      {children}
      <DragOverlay dropAnimation={null} modifiers={[followCursor]}>
        {active && (
          <div
            className="max-w-64 cursor-grabbing truncate rounded-lg border px-3 py-2 text-sm shadow-lg"
            style={{ background: p.bg, borderColor: p.border }}
          >
            {tag && (
              <span className="mr-1 font-bold" style={{ color: p.text }}>
                [{tag.name}]
              </span>
            )}
            {active.title}
          </div>
        )}
        {activeSub && (
          <div
            className="max-w-64 cursor-grabbing truncate rounded-lg border px-3 py-2 text-sm shadow-lg"
            style={{ background: sp.bg, borderColor: sp.border }}
          >
            {activeSub.title}
            {subProject && (
              <span className="ml-1.5 rounded-full bg-white/70 px-1.5 text-[11px] font-semibold" style={{ color: sp.text }}>
                {subProject.name}
              </span>
            )}
          </div>
        )}
        {activeEvent && (
          <div
            className="max-w-64 cursor-grabbing truncate rounded-lg border px-3 py-2 text-sm shadow-lg"
            style={{ background: GOOGLE_PALETTE.bg, borderColor: GOOGLE_PALETTE.border }}
          >
            <span className="mr-1 font-bold" style={{ color: GOOGLE_PALETTE.text }}>
              [구글]
            </span>
            {activeEvent.summary}
          </div>
        )}
      </DragOverlay>
    </DndContext>
  );
}

/** 순서를 바꿀 수 있는 목록. 이 안의 항목끼리 끌면 자리가 비켜 준다 */
export function SortableList({ ids, children }: { ids: string[]; children: ReactNode }) {
  return (
    <SortableContext items={ids} strategy={verticalListSortingStrategy}>
      {children}
    </SortableContext>
  );
}

/** 끌 수 있는 체크리스트 항목. date 가 있으면 그날 체크리스트 안에서 순서를 바꿀 수 있다 */
export function useTaskDraggable(id: string, date?: string | null) {
  const { setNodeRef, listeners, attributes, isDragging, transform, transition } = useSortable({
    id,
    data: date ? { date } : undefined,
  });
  return {
    dragRef: setNodeRef,
    // 키보드 접근성 속성 중 role/tabIndex 는 각 컴포넌트가 직접 정한다
    dragProps: { ...listeners, "aria-roledescription": attributes["aria-roledescription"] },
    dragStyle: { transform: CSS.Translate.toString(transform), transition },
    isDragging,
  };
}

export function useDateDroppable(dateKey: string) {
  const { setNodeRef, isOver } = useDroppable({ id: dateDropId(dateKey) });
  return { dropRef: setNodeRef, isOver };
}

/** 주간 바 양옆의 "이전 주 / 다음 주" 칸. 여기에 놓아도 날짜는 바뀌지 않는다 */
export function useWeekShiftDroppable(direction: "prev" | "next") {
  const { setNodeRef, isOver, active } = useDroppable({ id: `week:${direction}` });
  return { dropRef: setNodeRef, isOver, isDragging: active != null };
}

/** 주간 화면 체크리스트의 빈 곳. 주간 바의 날짜 칸과 ID 가 겹치지 않게 따로 둔다 */
export function useDayListDroppable(dateKey: string) {
  const { setNodeRef, isOver } = useDroppable({ id: `day:${dateKey}` });
  return { dropRef: setNodeRef, isOver };
}

export function useSomedayDroppable() {
  const { setNodeRef, isOver, active } = useDroppable({ id: SOMEDAY_DROP_ID });
  return { dropRef: setNodeRef, isOver, isDragging: active != null };
}

/** "업무 방 할 일" 패널의 하위 할 일. 달력의 날짜로 끌어다 놓으면 복사된다 (F-42) */
export function useProjectTaskDraggable(projectTaskId: string) {
  const { setNodeRef, listeners, attributes, isDragging } = useDraggable({ id: PROJECT_TASK_PREFIX + projectTaskId });
  return {
    dragRef: setNodeRef,
    dragProps: { ...listeners, "aria-roledescription": attributes["aria-roledescription"] },
    isDragging,
  };
}
