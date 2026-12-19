import { useMemo } from "react";
import { paletteOf } from "../lib/tagColors";
import { panelProjects, remainingTasksOf, useApp } from "../store";
import type { Project, ProjectTask, Tag } from "../types";
import { useProjectTaskDraggable } from "./dnd";

/**
 * 내 달력 오른쪽 아래 "업무 방 할 일" 패널 (F-42, F-42a).
 * 프로젝트를 누르면 남은 하위 할 일이 펼쳐지고, 그 할 일을 달력의 날짜로 끌어다 놓으면 복사된다.
 */
export function ProjectTasksPanel() {
  const { projects, projectTasks, tags, tagFilter, panelProjectId, togglePanelProject } = useApp();
  const shown = useMemo(() => panelProjects(projects, tagFilter), [projects, tagFilter]);
  const tagMap = useMemo(() => new Map(tags.map((t) => [t.id, t])), [tags]);

  return (
    <aside aria-label="업무 방 할 일" className="flex h-full flex-col rounded-2xl border border-brand-100 bg-[#fdf8fa] p-4">
      <h2 className="mb-2 font-bold">업무 방 할 일</h2>
      <ul className="-mr-1 min-h-0 flex-1 space-y-1.5 overflow-y-auto pr-1">
        {shown.map((p) => {
          const open = p.id === panelProjectId;
          const remaining = remainingTasksOf(projectTasks, p.id);
          return (
            <li key={p.id}>
              <ProjectRow
                project={p}
                tag={p.tagId ? tagMap.get(p.tagId) : undefined}
                count={remaining.length}
                open={open}
                onToggle={() => togglePanelProject(p.id)}
              />
              {open && (
                <ul aria-label={`${p.name} 남은 할 일`} className="mt-1.5 space-y-1.5 pl-3">
                  {remaining.map((t) => (
                    <PanelTask key={t.id} task={t} tag={p.tagId ? tagMap.get(p.tagId) : undefined} />
                  ))}
                  {remaining.length === 0 && <li className="py-1 text-xs text-gray-400">남은 할 일이 없어요</li>}
                </ul>
              )}
            </li>
          );
        })}
        {shown.length === 0 && (
          <li className="py-4 text-center text-sm text-gray-400">
            {tagFilter ? "이 태그의 프로젝트가 없어요" : "업무 방에 프로젝트를 만들어 보세요"}
          </li>
        )}
      </ul>
    </aside>
  );
}

function ProjectRow({
  project,
  tag,
  count,
  open,
  onToggle,
}: {
  project: Project;
  tag: Tag | undefined;
  count: number;
  open: boolean;
  onToggle: () => void;
}) {
  const p = paletteOf(tag);
  return (
    <button
      type="button"
      aria-expanded={open}
      onClick={onToggle}
      className="flex w-full items-center gap-1.5 rounded-lg border px-3 py-1.5 text-left text-sm font-semibold"
      style={{ background: p.bg, borderColor: p.border }}
    >
      <span className="w-3 shrink-0 text-xs text-gray-500" aria-hidden>
        {open ? "▾" : "▸"}
      </span>
      <span className="min-w-0 flex-1 truncate" title={project.name}>
        {project.name}
      </span>
      {project.status === "paused" && <span className="shrink-0 text-[11px] font-normal text-gray-500">보류</span>}
      <span className="shrink-0 text-xs font-normal" style={{ color: p.text }} aria-label={`남은 할 일 ${count}개`}>
        {count}
      </span>
    </button>
  );
}

/** 달력으로 끌어다 놓을 수 있는 하위 할 일 */
function PanelTask({ task, tag }: { task: ProjectTask; tag: Tag | undefined }) {
  const { dragRef, dragProps, isDragging } = useProjectTaskDraggable(task.id);
  const p = paletteOf(tag);
  return (
    <li
      ref={dragRef}
      {...dragProps}
      title="달력의 날짜로 끌어다 놓으면 복사돼요"
      className={`cursor-grab truncate rounded-md border bg-white px-2.5 py-1.5 text-sm ${isDragging ? "opacity-40" : ""}`}
      style={{ borderColor: p.border }}
    >
      {task.title}
    </li>
  );
}
