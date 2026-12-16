import { useState } from "react";
import { format, parseISO } from "date-fns";
import { paletteOf } from "../lib/tagColors";
import { archivedProjects, progressOf, tasksOfProject, useApp } from "../store";
import type { Project } from "../types";

/** 보관함: 완료한 프로젝트 (F-37). 자동으로 지우지 않고, 되돌리거나 직접 지울 수 있다 */
export function Archive() {
  const { projects, openArchive } = useApp();
  const list = archivedProjects(projects);

  return (
    <section aria-label="보관함" className="flex h-full flex-col">
      <div className="mb-4 flex items-center gap-3">
        <button
          type="button"
          onClick={() => openArchive(false)}
          aria-label="업무 방으로 돌아가기"
          className="rounded-md px-1.5 text-lg text-gray-500 hover:bg-brand-50 hover:text-gray-800"
        >
          ←
        </button>
        <h2 className="text-lg font-bold text-gray-800">보관함</h2>
        <span className="text-sm text-gray-400">완료한 프로젝트를 모아 둬요</span>
      </div>

      {list.length === 0 ? (
        <p className="flex flex-1 items-center justify-center text-sm text-gray-400">아직 완료한 프로젝트가 없어요.</p>
      ) : (
        <ul aria-label="완료한 프로젝트" className="min-h-0 flex-1 space-y-2 overflow-y-auto">
          {list.map((p) => (
            <ArchivedRow key={p.id} project={p} />
          ))}
        </ul>
      )}
    </section>
  );
}

function ArchivedRow({ project }: { project: Project }) {
  const { tags, projectTasks, openProject, setProjectStatus, deleteProject } = useApp();
  const [confirming, setConfirming] = useState(false);
  const tag = tags.find((t) => t.id === project.tagId);
  const palette = paletteOf(tag);
  const { done, total } = progressOf(tasksOfProject(projectTasks, project.id));

  return (
    <li className="flex items-center gap-3 rounded-xl border border-[#ece3e6] bg-white px-4 py-3">
      <span className="h-8 w-1.5 shrink-0 rounded-full" style={{ background: palette.border }} aria-hidden />
      <button type="button" onClick={() => openProject(project.id)} className="min-w-0 flex-1 text-left">
        <span className="flex min-w-0 items-baseline gap-1.5">
          {tag && (
            <span className="shrink-0 text-sm font-bold" style={{ color: palette.text }}>
              [{tag.name}]
            </span>
          )}
          <span className="truncate font-bold text-gray-800">{project.name}</span>
        </span>
        <span className="text-xs text-gray-400">
          {project.completedAt && `${format(parseISO(project.completedAt), "yyyy년 M월 d일")} 완료`}
          {total > 0 && ` · 할 일 ${done}/${total}`}
        </span>
      </button>
      {confirming ? (
        <span className="flex shrink-0 items-center gap-2 text-sm">
          <span className="text-gray-500">영영 지울까요?</span>
          <button type="button" className="font-semibold text-red-500" onClick={() => deleteProject(project.id)}>
            삭제
          </button>
          <button type="button" className="text-gray-500" onClick={() => setConfirming(false)}>
            취소
          </button>
        </span>
      ) : (
        <>
          <button
            type="button"
            onClick={() => setProjectStatus(project.id, "active")}
            className="shrink-0 rounded-full border border-brand-300 px-3 py-1 text-sm font-semibold text-brand-500 hover:bg-brand-50"
          >
            다시 진행
          </button>
          <button
            type="button"
            onClick={() => setConfirming(true)}
            className="shrink-0 px-1 text-sm text-gray-400 hover:text-red-500"
          >
            삭제
          </button>
        </>
      )}
    </li>
  );
}
