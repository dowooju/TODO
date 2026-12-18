import { useState, type KeyboardEvent } from "react";
import { fullDateLabel } from "../lib/dates";
import { paletteOf } from "../lib/tagColors";
import { useApp } from "../store";
import type { Task } from "../types";
import { Checkbox, TagLabel, btnOutline, btnPrimary } from "./common";

/** ③ 체크리스트 항목 선택 시 — 오른쪽 상세 화면 (F-6, F-9) */
export function TaskDetail({ taskId }: { taskId: string }) {
  const { tasks, tags, projects, openDetail, toggleDone, openForm, deleteTask, updateTask, openProject } = useApp();
  const [confirming, setConfirming] = useState(false);
  const [editing, setEditing] = useState<"title" | "description" | null>(null);
  const task = tasks.find((t) => t.id === taskId);
  if (!task) return null;
  const tag = tags.find((t) => t.id === task.tagId);
  const project = task.projectId ? projects.find((p) => p.id === task.projectId) : undefined;

  const save = (patch: Partial<Pick<Task, "title" | "description">>) => {
    setEditing(null);
    const next = { ...task, ...patch };
    if (!next.title.trim() || (next.title === task.title && next.description === task.description)) return;
    updateTask(task.id, {
      title: next.title.trim(),
      description: next.description,
      date: task.date,
      dueTime: task.dueTime,
      tagId: task.tagId,
    });
  };

  return (
    <aside aria-label="할 일 상세" className="flex h-full flex-col rounded-2xl border border-brand-100 bg-[#fdf8fa] p-4">
      <div className="flex justify-end">
        <button type="button" onClick={() => openDetail(null)} className="text-sm text-gray-400 hover:text-gray-700">
          ✕ 닫기
        </button>
      </div>

      <h2 className={`mt-1 flex items-start gap-1.5 text-[17px] font-bold ${task.done ? "text-gray-400 line-through" : ""}`}>
        <span className="mt-[5px]">
          <Checkbox checked={task.done} onToggle={() => toggleDone(task.id)} label={`${task.title} 완료`} />
        </span>
        {editing === "title" ? (
          <InlineEdit
            initial={task.title}
            label="제목 수정"
            onDone={(title) => (title === null ? setEditing(null) : save({ title }))}
          />
        ) : (
          <span className="min-w-0 cursor-text break-words" title="더블클릭하면 제목을 바꿀 수 있어요" onDoubleClick={() => setEditing("title")}>
            <TagLabel tag={tag} done={task.done} /> {task.title}
          </span>
        )}
      </h2>

      <dl className="mt-5 grid grid-cols-[3rem_1fr] gap-y-1.5 text-sm">
        <dt className="text-gray-400">태그</dt>
        <dd>{tag ? <span style={{ color: paletteOf(tag).text }} className="font-bold">[{tag.name}]</span> : <span className="text-gray-400">없음</span>}</dd>
        {project && (
          <>
            <dt className="text-gray-400">프로젝트</dt>
            <dd>
              {/* 누르면 업무 방의 그 프로젝트로 간다 */}
              <button
                type="button"
                onClick={() => openProject(project.id)}
                className="font-semibold text-gray-700 underline decoration-gray-300 underline-offset-2 hover:text-gray-900"
              >
                {project.name} ›
              </button>
            </dd>
          </>
        )}
        <dt className="text-gray-400">날짜</dt>
        <dd className="text-gray-700">{task.date ? fullDateLabel(task.date) : "언젠가"}</dd>
        <dt className="text-gray-400">마감</dt>
        <dd className="text-gray-700">{task.dueTime ?? "-"}</dd>
      </dl>

      <h3 className="mt-5 mb-2 text-sm font-bold">
        상세 설명{" "}
        <span className="text-xs font-normal text-gray-400">
          {editing === "description" ? "Ctrl+Enter 저장 · Esc 취소" : "더블클릭해서 수정"}
        </span>
      </h3>
      {editing === "description" ? (
        <InlineEdit
          multiline
          initial={task.description}
          label="상세 설명 수정"
          onDone={(description) => (description === null ? setEditing(null) : save({ description }))}
        />
      ) : (
        <div
          className="min-h-28 flex-1 cursor-text overflow-y-auto rounded-xl border border-brand-100 bg-white p-3 text-sm leading-6 whitespace-pre-wrap text-gray-700 select-text"
          onDoubleClick={() => setEditing("description")}
        >
          {task.description || <span className="text-gray-300">설명이 없어요. 더블클릭해서 적어 보세요.</span>}
        </div>
      )}

      <div className="mt-4 space-y-2">
        <button type="button" className={`${btnPrimary} w-full`} onClick={() => toggleDone(task.id)}>
          {task.done ? "완료 취소" : "완료로 표시"}
        </button>
        {confirming ? (
          <div className="rounded-lg border border-brand-200 bg-white p-2 text-center text-sm">
            <p className="mb-2 text-gray-600">이 할 일을 삭제할까요?</p>
            <div className="flex gap-2">
              <button type="button" className={`${btnOutline} flex-1 py-1.5`} onClick={() => setConfirming(false)}>
                취소
              </button>
              <button type="button" className={`${btnPrimary} flex-1 py-1.5`} onClick={() => deleteTask(task.id)}>
                삭제
              </button>
            </div>
          </div>
        ) : (
          <div className="flex gap-2">
            <button type="button" className={`${btnOutline} flex-1`} onClick={() => openForm({ mode: "edit", taskId: task.id })}>
              수정
            </button>
            <button type="button" className={`${btnOutline} flex-1`} onClick={() => setConfirming(true)}>
              삭제
            </button>
          </div>
        )}
      </div>
    </aside>
  );
}

/**
 * 그 자리에서 바로 고치는 입력칸.
 * 제목: Enter 저장 / 설명: Ctrl+Enter 저장. Esc 는 취소, 다른 곳을 누르면 저장한다.
 * onDone(null) 은 취소.
 */
function InlineEdit({
  initial,
  label,
  multiline = false,
  onDone,
}: {
  initial: string;
  label: string;
  multiline?: boolean;
  onDone: (value: string | null) => void;
}) {
  const [value, setValue] = useState(initial);
  const [finished, setFinished] = useState(false);
  const finish = (v: string | null) => {
    if (finished) return;
    setFinished(true);
    onDone(v);
  };
  const onKeyDown = (e: KeyboardEvent) => {
    if (e.nativeEvent.isComposing) return; // 한글 조합 중에는 무시
    if (e.key === "Escape") {
      e.preventDefault();
      finish(null);
    } else if (e.key === "Enter" && (!multiline || e.ctrlKey || e.metaKey)) {
      e.preventDefault();
      finish(value);
    }
  };
  const cls =
    "w-full rounded-lg border border-brand-300 bg-white px-2 py-1 text-gray-800 outline-none ring-2 ring-brand-100";

  return multiline ? (
    <textarea
      autoFocus
      aria-label={label}
      autoComplete="off"
      className={`${cls} min-h-28 flex-1 resize-none p-3 text-sm leading-6`}
      value={value}
      onChange={(e) => setValue(e.target.value)}
      onKeyDown={onKeyDown}
      onBlur={() => finish(value)}
      onFocus={(e) => e.currentTarget.setSelectionRange(value.length, value.length)}
    />
  ) : (
    <input
      autoFocus
      aria-label={label}
      autoComplete="off"
      className={`${cls} min-w-0 flex-1 text-[16px] font-bold`}
      value={value}
      onChange={(e) => setValue(e.target.value)}
      onKeyDown={onKeyDown}
      onBlur={() => finish(value)}
      onFocus={(e) => e.currentTarget.select()}
    />
  );
}
