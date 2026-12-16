import { paletteOf } from "../lib/tagColors";
import { archivedProjects, dashboardProjects, nextTaskOf, tasksOfProject, useApp } from "../store";
import type { Project } from "../types";
import { Archive } from "./Archive";
import { ProjectDetail } from "./ProjectDetail";
import { Progress } from "./ProjectTaskList";

/**
 * ④ 업무 방 — 프로젝트 대시보드.
 * 지금은 단순한 카드 목록이다. 크기를 바꿀 수 있는 위젯 격자는 feat/version2-dashboard 에서 만든다.
 */
export function WorkRoom() {
  const { projects: all, openProjectId, archiveOpen, openProjectForm, openArchive } = useApp();
  if (openProjectId) return <ProjectDetail projectId={openProjectId} />;
  if (archiveOpen) return <Archive />;
  const projects = dashboardProjects(all);
  const archivedCount = archivedProjects(all).length;

  return (
    <section aria-label="업무 방" className="flex h-full flex-col">
      <div className="mb-4 flex items-center justify-end gap-2">
        <button
          type="button"
          onClick={() => openArchive(true)}
          className="rounded-full border border-brand-300 bg-white px-4 py-1.5 text-sm font-semibold text-brand-500 hover:bg-brand-50"
        >
          보관함{archivedCount > 0 && ` ${archivedCount}`}
        </button>
        <button
          type="button"
          onClick={() => openProjectForm({ mode: "create" })}
          className="rounded-full bg-brand-400 px-4 py-1.5 text-sm font-semibold text-white hover:bg-brand-500"
        >
          + 프로젝트 추가
        </button>
      </div>

      {projects.length === 0 ? (
        <div className="flex flex-1 flex-col items-center justify-center text-center text-sm leading-6 text-gray-400">
          진행 중인 프로젝트를 여기에 모아 둬요.
          <br />
          "+ 프로젝트 추가"로 첫 프로젝트를 만들어 보세요!
        </div>
      ) : (
        <ul className="grid grid-cols-3 gap-4 overflow-y-auto pb-2" aria-label="프로젝트 목록">
          {projects.map((p) => (
            <li key={p.id}>
              <ProjectCard project={p} />
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

function ProjectCard({ project }: { project: Project }) {
  const { tags, projectTasks, openProject } = useApp();
  const tag = tags.find((t) => t.id === project.tagId);
  const tasks = tasksOfProject(projectTasks, project.id);
  const next = nextTaskOf(tasks);
  const palette = paletteOf(tag);

  return (
    <button
      type="button"
      aria-label={`${project.name} 열기`}
      onClick={() => openProject(project.id)}
      className={`flex h-44 w-full flex-col rounded-xl border p-4 text-left shadow-sm transition hover:shadow-md ${
        project.status === "paused" ? "opacity-60" : ""
      }`}
      style={{ background: palette.bg, borderColor: palette.border }}
    >
      <span className="flex min-w-0 items-baseline gap-1.5">
        {project.status === "paused" && (
          <span className="shrink-0 self-center rounded-full bg-white/80 px-2 py-0.5 text-[11px] font-semibold text-gray-500">보류</span>
        )}
        {tag && (
          <span className="shrink-0 text-sm font-bold" style={{ color: palette.text }}>
            [{tag.name}]
          </span>
        )}
        <span className="truncate font-bold text-gray-800">{project.name}</span>
      </span>
      <span className="mt-2 text-[11px] font-semibold text-gray-500">다음 할 일</span>
      <span className="line-clamp-2 text-[15px] font-semibold text-gray-800">
        {next ? next.title : <span className="font-normal text-gray-400">다음 할 일을 정해보세요</span>}
      </span>
      <span className="flex-1" />
      <Progress tasks={tasks} compact />
      {project.deadline && <span className="mt-1 text-xs text-gray-500">마감 {project.deadline}</span>}
    </button>
  );
}
