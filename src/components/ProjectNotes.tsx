import { useState } from "react";
import { dayLabel, todayKey } from "../lib/dates";
import { notesOfProject, useApp } from "../store";
import type { ProjectNote } from "../types";

/**
 * 프로젝트의 작업 기록 (F-46). 날짜 + 여러 줄 내용, 최신이 위.
 * 일주일 쉬었다 돌아와도 어디까지 했는지 바로 떠올릴 수 있게 한다.
 * `writing` 은 패널 제목 옆 "+ 기록 쓰기" 버튼이 연다.
 */
export function ProjectNotes({
  projectId,
  writing,
  onWritingChange,
}: {
  projectId: string;
  writing: boolean;
  onWritingChange: (v: boolean) => void;
}) {
  const { projectNotes, createProjectNote } = useApp();
  const notes = notesOfProject(projectNotes, projectId);

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      {writing && (
        <NoteForm
          label="새 작업 기록"
          initialDate={todayKey()}
          initialBody=""
          onCancel={() => onWritingChange(false)}
          onSave={async (date, body) => {
            onWritingChange(false);
            await createProjectNote(projectId, date, body);
          }}
        />
      )}
      {notes.length === 0 && !writing ? (
        <p className="flex flex-1 items-center justify-center text-center text-sm leading-6 text-gray-400">
          오늘 어디까지 했는지 한 줄 남겨 두면,
          <br />
          오래 쉬었다 와도 바로 이어서 할 수 있어요.
        </p>
      ) : (
        <ol aria-label="작업 기록 목록" className="min-h-0 flex-1 space-y-2 overflow-y-auto pr-1">
          {notes.map((n) => (
            <NoteItem key={n.id} note={n} />
          ))}
        </ol>
      )}
    </div>
  );
}

function NoteItem({ note }: { note: ProjectNote }) {
  const { updateProjectNote, deleteProjectNote } = useApp();
  const [editing, setEditing] = useState(false);
  const [confirming, setConfirming] = useState(false);

  if (editing) {
    return (
      <li>
        <NoteForm
          label={`${dayLabel(note.date)} 기록 고치기`}
          initialDate={note.date}
          initialBody={note.body}
          onCancel={() => setEditing(false)}
          onSave={async (date, body) => {
            setEditing(false);
            await updateProjectNote(note.id, date, body);
          }}
        />
      </li>
    );
  }

  return (
    <li className="group rounded-lg border border-[#ece3e6] bg-white px-3 py-2">
      <div className="flex items-center gap-2">
        <span className="text-xs font-bold text-[var(--accent)]">{dayLabel(note.date)}</span>
        <span className="flex-1" />
        {confirming ? (
          <span className="flex items-center gap-2 text-xs">
            <span className="text-gray-500">지울까요?</span>
            <button type="button" className="font-semibold text-red-500" onClick={() => deleteProjectNote(note.id)}>
              삭제
            </button>
            <button type="button" className="text-gray-500" onClick={() => setConfirming(false)}>
              취소
            </button>
          </span>
        ) : (
          <span className="flex items-center gap-1 text-xs opacity-0 focus-within:opacity-100 group-hover:opacity-100">
            <button
              type="button"
              aria-label={`${dayLabel(note.date)} 기록 수정`}
              onClick={() => setEditing(true)}
              className="rounded px-1.5 py-0.5 text-gray-500 hover:bg-[var(--accent-soft)] hover:text-[var(--accent)]"
            >
              수정
            </button>
            <button
              type="button"
              aria-label={`${dayLabel(note.date)} 기록 삭제`}
              onClick={() => setConfirming(true)}
              className="rounded px-1.5 py-0.5 text-gray-500 hover:bg-red-50 hover:text-red-500"
            >
              삭제
            </button>
          </span>
        )}
      </div>
      <p className="mt-1 whitespace-pre-wrap break-words text-sm leading-6 text-gray-800">{note.body}</p>
    </li>
  );
}

/** 기록 쓰기·고치기 칸. Ctrl+Enter 로 저장, Esc 로 취소 */
function NoteForm({
  label,
  initialDate,
  initialBody,
  onSave,
  onCancel,
}: {
  label: string;
  initialDate: string;
  initialBody: string;
  onSave: (date: string, body: string) => void;
  onCancel: () => void;
}) {
  const [date, setDate] = useState(initialDate);
  const [body, setBody] = useState(initialBody);
  const ok = !!date && body.trim().length > 0;
  const save = () => ok && onSave(date, body);

  return (
    <div
      role="group"
      aria-label={label}
      className="mb-2 rounded-lg border border-[var(--accent-line)] bg-[var(--accent-soft)] p-2.5"
      onKeyDown={(e) => {
        if (e.key === "Escape") {
          e.stopPropagation();
          onCancel();
        }
      }}
    >
      <input
        type="date"
        aria-label="기록 날짜"
        value={date}
        onChange={(e) => setDate(e.target.value)}
        className="rounded border border-[#ece3e6] bg-white px-2 py-1 text-xs text-gray-700 outline-none focus:border-[var(--accent-line)]"
      />
      <textarea
        autoFocus
        aria-label="기록 내용"
        rows={3}
        value={body}
        onChange={(e) => setBody(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === "Enter" && (e.ctrlKey || e.metaKey)) {
            e.preventDefault();
            save();
          }
        }}
        placeholder="오늘 한 일, 다음에 할 일 (Ctrl+Enter 로 저장)"
        className="mt-1.5 w-full resize-y rounded border border-[#ece3e6] bg-white px-2.5 py-1.5 text-sm leading-6 outline-none placeholder:text-gray-400 focus:border-[var(--accent-line)]"
      />
      <div className="mt-1.5 flex justify-end gap-2">
        <button type="button" onClick={onCancel} className="rounded-full px-3 py-1 text-sm text-gray-500 hover:bg-white/70">
          취소
        </button>
        <button
          type="button"
          disabled={!ok}
          onClick={save}
          className="rounded-full bg-[var(--accent)] px-4 py-1 text-sm font-semibold text-white disabled:opacity-40"
        >
          저장
        </button>
      </div>
    </div>
  );
}
