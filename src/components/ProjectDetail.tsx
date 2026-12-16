import type { ReactNode } from "react";
import { fullDateLabel } from "../lib/dates";
import { paletteOf } from "../lib/tagColors";
import { useApp } from "../store";
import { btnOutline } from "./common";
import { ProjectTaskList } from "./ProjectTaskList";

/** ⑤ 프로젝트 상세: 위에 프로젝트 정보, 왼쪽 하위 할 일, 오른쪽 링크 모음·작업 메모 */
export function ProjectDetail({ projectId }: { projectId: string }) {
  const { projects, tags, openProject, openProjectForm } = useApp();
  const project = projects.find((p) => p.id === projectId);
  if (!project) return null;
  const tag = tags.find((t) => t.id === project.tagId);
  const palette = paletteOf(tag);

  return (
    <section aria-label={`${project.name} 상세`} className="flex h-full flex-col gap-4">
      <header
        className="flex items-start gap-4 rounded-xl border px-5 py-4"
        style={{ background: palette.bg, borderColor: palette.border }}
      >
        <button
          type="button"
          onClick={() => openProject(null)}
          aria-label="업무 방으로 돌아가기"
          className="mt-0.5 rounded-md px-1.5 text-lg text-gray-500 hover:bg-white/60 hover:text-gray-800"
        >
          ←
        </button>
        <div className="min-w-0 flex-1">
          <h2 className="flex min-w-0 items-baseline gap-2 text-xl font-bold text-gray-800">
            {tag && (
              <span className="shrink-0 text-base" style={{ color: palette.text }}>
                [{tag.name}]
              </span>
            )}
            <span className="truncate">{project.name}</span>
          </h2>
          {project.goal && <p className="mt-1 text-sm text-gray-600">{project.goal}</p>}
          {project.deadline && <p className="mt-1 text-xs text-gray-500">마감일 {fullDateLabel(project.deadline)}</p>}
        </div>
        <button type="button" className={`${btnOutline} py-1.5 text-sm`} onClick={() => openProjectForm({ mode: "edit", projectId })}>
          수정
        </button>
      </header>

      <div className="grid min-h-0 flex-1 grid-cols-[minmax(0,3fr)_minmax(0,2fr)] gap-4">
        <Panel title="하위 할 일">
          <ProjectTaskList projectId={projectId} />
        </Panel>
        <div className="flex min-h-0 flex-col gap-4">
          <Panel title="링크 모음">
            <Placeholder>GitHub, 구글 드라이브 링크를 모아 둘 곳이에요. 곧 채워져요!</Placeholder>
          </Panel>
          <Panel title="작업 메모">
            <Placeholder>어디까지 했는지 적어 둘 곳이에요. 곧 채워져요!</Placeholder>
          </Panel>
        </div>
      </div>
    </section>
  );
}

export function Panel({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section aria-label={title} className="flex min-h-0 flex-1 flex-col rounded-xl border border-[#ece3e6] bg-white p-4">
      <h3 className="mb-3 font-bold text-gray-800">{title}</h3>
      {children}
    </section>
  );
}

function Placeholder({ children }: { children: ReactNode }) {
  return <p className="flex flex-1 items-center justify-center text-center text-sm text-gray-400">{children}</p>;
}
