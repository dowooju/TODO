import { DndContext, PointerSensor, closestCenter, useSensor, useSensors, type DragEndEvent } from "@dnd-kit/core";
import { SortableContext, arrayMove, useSortable, verticalListSortingStrategy } from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import { useState } from "react";
import { nextTaskOf, progressOf, tasksOfProject, useApp } from "../store";
import type { ProjectTask } from "../types";
import { Checkbox } from "./common";

/** 프로젝트 상세의 하위 할 일 목록 (F-39~F-41). 끌어서 순서 바꾸기, 완료해도 자리 유지 */
export function ProjectTaskList({ projectId }: { projectId: string }) {
  const { projectTasks, createProjectTask, reorderProjectTasks } = useApp();
  const tasks = tasksOfProject(projectTasks, projectId);
  const next = nextTaskOf(tasks);
  const sensors = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 4 } }));
  const [title, setTitle] = useState("");

  const onDragEnd = ({ active, over }: DragEndEvent) => {
    if (!over || active.id === over.id) return;
    const ids = tasks.map((t) => t.id);
    reorderProjectTasks(arrayMove(ids, ids.indexOf(String(active.id)), ids.indexOf(String(over.id))));
  };

  const add = async () => {
    if (!title.trim()) return;
    setTitle("");
    await createProjectTask(projectId, title);
  };

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <Progress tasks={tasks} />
      {tasks.length === 0 ? (
        <p className="flex flex-1 items-center justify-center text-center text-sm leading-6 text-gray-400">
          프로젝트 안에서 할 일을 여기에 모아요.
          <br />
          맨 위의 안 끝난 일이 "다음 할 일"이 돼요.
        </p>
      ) : (
        <DndContext sensors={sensors} collisionDetection={closestCenter} onDragEnd={onDragEnd}>
          <SortableContext items={tasks.map((t) => t.id)} strategy={verticalListSortingStrategy}>
            <ul aria-label="하위 할 일 목록" className="min-h-0 flex-1 space-y-1.5 overflow-x-hidden overflow-y-auto pr-1">
              {tasks.map((t) => (
                <TaskRow key={t.id} task={t} isNext={t.id === next?.id} />
              ))}
            </ul>
          </SortableContext>
        </DndContext>
      )}
      <input
        aria-label="새 하위 할 일"
        className="mt-3 w-full rounded-lg border border-dashed border-[var(--accent-line)] px-3 py-2.5 text-sm outline-none placeholder:text-[var(--accent)] focus:border-solid focus:ring-2 focus:ring-[var(--accent-soft)]"
        placeholder="+ 할 일 추가 (Enter)"
        value={title}
        onChange={(e) => setTitle(e.target.value)}
        onKeyDown={(e) => e.key === "Enter" && !e.nativeEvent.isComposing && add()}
      />
    </div>
  );
}

/** 진행률 막대 (F-41) */
export function Progress({ tasks, compact = false }: { tasks: ProjectTask[]; compact?: boolean }) {
  const { done, total } = progressOf(tasks);
  if (total === 0) return null;
  const percent = Math.round((done / total) * 100);
  return (
    <div className={`flex items-center gap-2 ${compact ? "" : "mb-3"}`}>
      <div
        role="progressbar"
        aria-label="진행률"
        aria-valuenow={percent}
        aria-valuemin={0}
        aria-valuemax={100}
        className="h-1.5 flex-1 overflow-hidden rounded-full bg-black/10"
      >
        {/* 상세 화면에서는 태그 색(--accent), 그 밖에서는 메인 핑크 */}
        <div className="h-full rounded-full bg-[var(--accent,#e0789b)] transition-[width]" style={{ width: `${percent}%` }} />
      </div>
      <span className="shrink-0 text-xs text-gray-500">
        {done}/{total}
      </span>
    </div>
  );
}

function TaskRow({ task, isNext }: { task: ProjectTask; isNext: boolean }) {
  const { toggleProjectTask, renameProjectTask, deleteProjectTask } = useApp();
  const [editing, setEditing] = useState(false);
  const [title, setTitle] = useState(task.title);
  const { setNodeRef, setActivatorNodeRef, listeners, attributes, transform, transition, isDragging } = useSortable({
    id: task.id,
  });

  const save = () => {
    setEditing(false);
    if (title.trim() && title.trim() !== task.title) renameProjectTask(task.id, title);
    else setTitle(task.title);
  };

  return (
    <li
      ref={setNodeRef}
      className={`group flex items-center gap-2 rounded-lg border px-2.5 py-2 text-sm ${
        task.done
          ? "border-[#d6d6d6] bg-[#ececec]"
          : isNext
            ? "border-[var(--accent-line)] bg-[var(--accent-soft)]"
            : "border-[#ece3e6] bg-white"
      } ${isDragging ? "relative z-10 shadow-lg" : ""}`}
      style={{ transform: CSS.Translate.toString(transform), transition }}
    >
      <button
        type="button"
        ref={setActivatorNodeRef}
        {...listeners}
        {...attributes}
        aria-label={`${task.title} 순서 바꾸기`}
        title="끌어서 순서 바꾸기"
        className="-ml-1 cursor-grab touch-none px-0.5 text-gray-300 hover:text-gray-600 active:cursor-grabbing"
      >
        ⠿
      </button>
      <Checkbox checked={task.done} onToggle={() => toggleProjectTask(task.id)} label={`${task.title} 완료`} />
      {editing ? (
        <input
          autoFocus
          aria-label={`${task.title} 제목`}
          className="min-w-0 flex-1 rounded border border-[var(--accent-line)] bg-white px-1.5 py-0.5 outline-none"
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          onBlur={save}
          onKeyDown={(e) => {
            if (e.key === "Enter" && !e.nativeEvent.isComposing) (e.target as HTMLInputElement).blur();
            if (e.key === "Escape") {
              setTitle(task.title);
              setEditing(false);
            }
          }}
        />
      ) : (
        <button
          type="button"
          title="더블 클릭해서 제목 고치기"
          onDoubleClick={() => setEditing(true)}
          // 키보드(Enter·Space)로 누를 때만 바로 고치기. 마우스는 더블 클릭 (detail 은 마우스 클릭 횟수)
          onClick={(e) => e.detail === 0 && setEditing(true)}
          className={`min-w-0 flex-1 break-words text-left ${task.done ? "text-gray-400 line-through" : "text-gray-800"}`}
        >
          {task.title}
        </button>
      )}
      {isNext && !editing && (
        <span className="shrink-0 rounded-full bg-[var(--accent)] px-2 py-0.5 text-[11px] font-semibold text-white">다음 할 일</span>
      )}
      <button
        type="button"
        aria-label={`${task.title} 삭제`}
        onClick={() => deleteProjectTask(task.id)}
        className="shrink-0 px-1 text-gray-300 opacity-0 hover:text-red-500 focus:opacity-100 group-hover:opacity-100"
      >
        ✕
      </button>
    </li>
  );
}
