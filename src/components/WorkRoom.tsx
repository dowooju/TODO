import { paletteOf } from "../lib/tagColors";
import { useApp } from "../store";
import type { Project } from "../types";
import { ProjectDetail } from "./ProjectDetail";

/**
 * ④ 업무 방 — 프로젝트 대시보드.
 * 지금은 단순한 카드 목록이다. 크기를 바꿀 수 있는 위젯 격자는 feat/version2-dashboard 에서 만든다.
 */
export function WorkRoom() {
  const { projects, openProjectId, openProjectForm } = useApp();
  if (openProjectId) return <ProjectDetail projectId={openProjectId} />;

  return (
    <section aria-label="업무 방" className="flex h-full flex-col">
      <div className="mb-4 flex items-center justify-end gap-2">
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
  const { tags, openProject } = useApp();
  const tag = tags.find((t) => t.id === project.tagId);
  const palette = paletteOf(tag);

  return (
    <button
      type="button"
      aria-label={`${project.name} 열기`}
      onClick={() => openProject(project.id)}
      className="flex h-36 w-full flex-col rounded-xl border p-4 text-left shadow-sm transition hover:shadow-md"
      style={{ background: palette.bg, borderColor: palette.border }}
    >
      <span className="flex min-w-0 items-baseline gap-1.5">
        {tag && (
          <span className="shrink-0 text-sm font-bold" style={{ color: palette.text }}>
            [{tag.name}]
          </span>
        )}
        <span className="truncate font-bold text-gray-800">{project.name}</span>
      </span>
      {project.goal && <span className="mt-1 line-clamp-2 text-sm text-gray-600">{project.goal}</span>}
      <span className="flex-1" />
      {project.deadline && <span className="text-xs text-gray-500">마감 {project.deadline}</span>}
    </button>
  );
}
