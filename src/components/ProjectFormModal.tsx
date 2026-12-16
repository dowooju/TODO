import { useState, type FormEvent } from "react";
import { paletteOf } from "../lib/tagColors";
import { useApp } from "../store";
import type { ProjectInput } from "../types";
import { Modal, btnOutline, btnPrimary } from "./common";
import { TagChip } from "./TaskFormModal";

/** 프로젝트 추가 / 수정 / 삭제 (F-34, F-38) */
export function ProjectFormModal() {
  const { projectForm, projects, openProjectForm } = useApp();
  if (!projectForm) return null;
  const existing = projectForm.mode === "edit" ? projects.find((p) => p.id === projectForm.projectId) : undefined;
  if (projectForm.mode === "edit" && !existing) return null;

  const initial: ProjectInput = existing
    ? { name: existing.name, tagId: existing.tagId, goal: existing.goal, deadline: existing.deadline }
    : { name: "", tagId: null, goal: "", deadline: null };

  return (
    <ProjectForm key={existing?.id ?? "new"} initial={initial} editingId={existing?.id} onClose={() => openProjectForm(null)} />
  );
}

function ProjectForm({ initial, editingId, onClose }: { initial: ProjectInput; editingId?: string; onClose: () => void }) {
  const { tags, createProject, updateProject, deleteProject } = useApp();
  const [v, setV] = useState<ProjectInput>(initial);
  const [confirming, setConfirming] = useState(false);
  const patch = (p: Partial<ProjectInput>) => setV((prev) => ({ ...prev, ...p }));
  const valid = v.name.trim() !== "";

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (!valid) return;
    onClose();
    if (editingId) await updateProject(editingId, v);
    else await createProject(v);
  };

  const label = "mb-1 block text-xs font-semibold text-gray-500";
  const field =
    "w-full rounded-lg border border-gray-200 px-3 py-2 text-sm outline-none focus:border-brand-300 focus:ring-2 focus:ring-brand-100";

  return (
    <Modal title={editingId ? "프로젝트 수정" : "프로젝트 추가"} onClose={onClose}>
      <form onSubmit={submit} className="space-y-4" autoComplete="off">
        <div>
          <label className={label} htmlFor="project-name">
            이름 <span className="text-brand-400">*</span>
          </label>
          <input
            id="project-name"
            autoFocus
            autoComplete="off"
            className={field}
            value={v.name}
            onChange={(e) => patch({ name: e.target.value })}
            placeholder="예: Ceph 프로젝트"
          />
        </div>

        <div>
          <label className={label} htmlFor="project-goal">
            한 줄 목표
          </label>
          <input
            id="project-goal"
            autoComplete="off"
            className={field}
            value={v.goal}
            onChange={(e) => patch({ goal: e.target.value })}
            placeholder="예: 3노드 클러스터 구축하고 발표하기"
          />
        </div>

        <div>
          <label className={label} htmlFor="project-deadline">
            마감일 <span className="font-normal text-gray-400">(없어도 돼요)</span>
          </label>
          <div className="flex items-center gap-2">
            <input
              id="project-deadline"
              type="date"
              className={field}
              value={v.deadline ?? ""}
              onChange={(e) => patch({ deadline: e.target.value || null })}
            />
            {v.deadline && (
              <button type="button" className="shrink-0 text-xs text-gray-400 hover:text-gray-700" onClick={() => patch({ deadline: null })}>
                지우기
              </button>
            )}
          </div>
        </div>

        <div>
          <span className={label}>
            태그 <span className="font-normal text-gray-400">(달력에 복사한 할 일도 이 태그가 돼요)</span>
          </span>
          <div className="flex flex-wrap gap-1.5" role="radiogroup" aria-label="태그">
            <TagChip selected={v.tagId === null} onClick={() => patch({ tagId: null })} bg="#fff" border="#ddd" text="#34477d">
              없음
            </TagChip>
            {tags.map((t) => {
              const p = paletteOf(t);
              return (
                <TagChip key={t.id} selected={v.tagId === t.id} onClick={() => patch({ tagId: t.id })} bg={p.bg} border={p.border} text={p.text}>
                  {t.name}
                </TagChip>
              );
            })}
          </div>
        </div>

        <div className="flex items-center gap-2 pt-1">
          {editingId &&
            (confirming ? (
              <span className="flex items-center gap-2 text-sm">
                <span className="text-gray-500">프로젝트를 지울까요?</span>
                <button
                  type="button"
                  className="font-semibold text-red-500"
                  onClick={() => {
                    onClose();
                    deleteProject(editingId);
                  }}
                >
                  삭제
                </button>
                <button type="button" className="text-gray-500" onClick={() => setConfirming(false)}>
                  취소
                </button>
              </span>
            ) : (
              <button type="button" className="text-sm text-gray-400 hover:text-red-500" onClick={() => setConfirming(true)}>
                삭제
              </button>
            ))}
          <span className="flex-1" />
          <button type="button" className={btnOutline} onClick={onClose}>
            취소
          </button>
          <button type="submit" className={btnPrimary} disabled={!valid}>
            {editingId ? "저장" : "추가"}
          </button>
        </div>
      </form>
    </Modal>
  );
}
