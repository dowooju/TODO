import { useEffect, useState, type CSSProperties, type ReactNode } from "react";
import { fullDateLabel } from "../lib/dates";
import { paletteOf, type Palette } from "../lib/tagColors";
import { useApp } from "../store";
import type { ProjectStatus } from "../types";
import { ProjectLinks } from "./ProjectLinks";
import { ProjectMemo } from "./ProjectMemo";
import { ProjectNotes } from "./ProjectNotes";
import { ProjectTaskList } from "./ProjectTaskList";

/**
 * 상세 화면 안의 강조색을 프로젝트의 태그 색으로 바꾼다 (태그가 없으면 메인 핑크 계열).
 * 자식 요소는 `var(--accent)` 진한 색, `var(--accent-soft)` 옅은 배경, `var(--accent-line)` 테두리를 쓴다.
 */
export function accentVars(palette: Palette): CSSProperties {
  return {
    "--accent": palette.text,
    "--accent-soft": palette.bg,
    "--accent-line": palette.border,
  } as CSSProperties;
}

/** ⑤ 프로젝트 상세: 위에 프로젝트 정보, 왼쪽 하위 할 일·메모, 오른쪽 링크 모음·작업 기록 */
export function ProjectDetail({ projectId }: { projectId: string }) {
  const { projects, tags, openProject, openProjectForm, setProjectStatus, archiveOpen } = useApp();
  const project = projects.find((p) => p.id === projectId);
  // 메모 크게 보기: 메모 칸이 하위 할 일·링크·작업 기록 자리를 모두 덮는다
  const [memoBig, setMemoBig] = useState(false);
  /** 작업 기록 쓰기 칸이 열려 있는지 */
  const [writingNote, setWritingNote] = useState(false);
  /** 링크 추가 칸이 열려 있는지 */
  const [addingLink, setAddingLink] = useState(false);
  useEffect(() => {
    setMemoBig(false);
    setWritingNote(false);
    setAddingLink(false);
  }, [projectId]);
  useEffect(() => {
    if (!memoBig) return;
    const esc = (e: KeyboardEvent) => e.key === "Escape" && setMemoBig(false);
    document.addEventListener("keydown", esc);
    return () => document.removeEventListener("keydown", esc);
  }, [memoBig]);
  if (!project) return null;
  const tag = tags.find((t) => t.id === project.tagId);
  const palette = paletteOf(tag);

  return (
    <section aria-label={`${project.name} 상세`} className="flex h-full flex-col gap-4" style={accentVars(palette)}>
      <header
        className="flex items-start gap-4 rounded-xl border px-5 py-4"
        style={{ background: palette.bg, borderColor: palette.border }}
      >
        <button
          type="button"
          onClick={() => openProject(null)}
          aria-label={archiveOpen ? "보관함으로 돌아가기" : "업무 방으로 돌아가기"}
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
          {project.status === "done" && (
            <p className="mt-1 text-xs font-semibold text-[var(--accent)]">완료한 프로젝트예요. 보관함에 있어요.</p>
          )}
        </div>
        <StatusSwitch status={project.status} onChange={(s) => setProjectStatus(projectId, s)} />
        <button
          type="button"
          onClick={() => openProjectForm({ mode: "edit", projectId })}
          className="shrink-0 rounded-full border border-[var(--accent-line)] bg-white/80 px-4 py-1 text-sm font-semibold text-[var(--accent)] hover:bg-white"
        >
          수정
        </button>
      </header>

      <div className="relative grid min-h-0 flex-1 grid-cols-[minmax(0,3fr)_minmax(0,2fr)] gap-4">
        <div className="flex min-h-0 flex-col gap-4">
          <Panel title="하위 할 일" grow={3}>
            <ProjectTaskList projectId={projectId} />
          </Panel>
          {/* 크게 볼 때도 같은 칸을 그대로 키운다 (다시 그리면 쓰던 글이 사라질 수 있어서) */}
          <Panel
            title="메모"
            grow={2}
            expanded={memoBig}
            action={
              <button
                type="button"
                onClick={() => setMemoBig((v) => !v)}
                aria-label={memoBig ? "메모 작게 보기" : "메모 크게 보기"}
                title={memoBig ? "작게 보기 (Esc)" : "크게 보기"}
                className="rounded-md px-1.5 text-base text-gray-400 hover:bg-[var(--accent-soft)] hover:text-[var(--accent)]"
              >
                {memoBig ? "⤡" : "⤢"}
              </button>
            }
          >
            <ProjectMemo key={projectId} projectId={projectId} initial={project.memo} />
          </Panel>
        </div>
        <div className="flex min-h-0 flex-col gap-4">
          <Panel
            title="링크 모음"
            grow={2}
            action={
              !addingLink && (
                <button
                  type="button"
                  onClick={() => setAddingLink(true)}
                  className="rounded-full px-2.5 py-0.5 text-sm font-semibold text-[var(--accent)] hover:bg-[var(--accent-soft)]"
                >
                  + 링크 추가
                </button>
              )
            }
          >
            <ProjectLinks projectId={projectId} adding={addingLink} onAddingChange={setAddingLink} />
          </Panel>
          <Panel
            title="작업 기록"
            grow={3}
            action={
              !writingNote && (
                <button
                  type="button"
                  onClick={() => setWritingNote(true)}
                  className="rounded-full px-2.5 py-0.5 text-sm font-semibold text-[var(--accent)] hover:bg-[var(--accent-soft)]"
                >
                  + 기록 쓰기
                </button>
              )
            }
          >
            <ProjectNotes projectId={projectId} writing={writingNote} onWritingChange={setWritingNote} />
          </Panel>
        </div>
      </div>
    </section>
  );
}

const STATUS_LABELS: [ProjectStatus, string][] = [
  ["active", "진행 중"],
  ["paused", "보류"],
  ["done", "완료"],
];

/** 진행 중 / 보류 / 완료 (F-36). 완료하면 보관함으로 간다 (F-37) */
function StatusSwitch({ status, onChange }: { status: ProjectStatus; onChange: (s: ProjectStatus) => void }) {
  return (
    <div role="radiogroup" aria-label="상태" className="flex shrink-0 rounded-full bg-white/70 p-0.5 text-sm">
      {STATUS_LABELS.map(([value, label]) => (
        <button
          key={value}
          type="button"
          role="radio"
          aria-checked={status === value}
          onClick={() => onChange(value)}
          className={`rounded-full px-3 py-1 font-semibold transition-colors ${
            status === value ? "bg-[var(--accent)] text-white" : "text-gray-500 hover:text-gray-800"
          }`}
        >
          {label}
        </button>
      ))}
    </div>
  );
}

export function Panel({
  title,
  grow = 1,
  expanded = false,
  action,
  children,
}: {
  title: string;
  grow?: number;
  /** true 면 바깥 격자 전체를 덮도록 커진다 */
  expanded?: boolean;
  /** 제목 오른쪽 버튼 */
  action?: ReactNode;
  children: ReactNode;
}) {
  return (
    <section
      aria-label={title}
      className={`flex min-h-0 flex-col rounded-xl border bg-white p-4 ${
        expanded ? "absolute inset-0 z-20 border-[var(--accent-line)] shadow-xl" : "border-[#ece3e6]"
      }`}
      style={{ flex: `${grow} 1 0` }}
    >
      <div className="mb-3 flex items-center justify-between gap-2">
        <h3 className="font-bold text-gray-800">{title}</h3>
        {action}
      </div>
      {children}
    </section>
  );
}
