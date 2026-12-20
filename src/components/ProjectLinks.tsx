import { DndContext, PointerSensor, closestCenter, useSensor, useSensors, type DragEndEvent } from "@dnd-kit/core";
import { SortableContext, arrayMove, useSortable, verticalListSortingStrategy } from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import { useState, type KeyboardEvent } from "react";
import { linksOfProject, useApp } from "../store";
import type { ProjectLink } from "../types";
import { isValidLinkUrl, LinkIcon, linkTitle } from "./LinkIcon";

/**
 * 프로젝트의 링크 모음 (F-49~F-51). 업무 방에만 있다.
 * 누르면 기본 브라우저로 열고, 끌어서 순서를 바꾼다.
 * `adding` 은 패널 제목 옆 "+ 링크 추가" 버튼이 연다.
 */
export function ProjectLinks({
  projectId,
  adding,
  onAddingChange,
}: {
  projectId: string;
  adding: boolean;
  onAddingChange: (v: boolean) => void;
}) {
  const { projectLinks, createProjectLink, reorderProjectLinks } = useApp();
  const links = linksOfProject(projectLinks, projectId);
  const sensors = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 4 } }));

  const onDragEnd = ({ active, over }: DragEndEvent) => {
    if (!over || active.id === over.id) return;
    const ids = links.map((l) => l.id);
    reorderProjectLinks(arrayMove(ids, ids.indexOf(String(active.id)), ids.indexOf(String(over.id))));
  };

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      {adding && (
        <LinkForm
          label="새 링크"
          initialName=""
          initialUrl=""
          onCancel={() => onAddingChange(false)}
          onSave={async (name, url) => {
            onAddingChange(false);
            await createProjectLink(projectId, name, url);
          }}
        />
      )}
      {links.length === 0 && !adding ? (
        <p className="flex flex-1 items-center justify-center text-center text-sm leading-6 text-gray-400">
          GitHub, 구글 드라이브, Notion 같은
          <br />
          자주 여는 주소를 모아 둬요.
        </p>
      ) : (
        <DndContext sensors={sensors} collisionDetection={closestCenter} onDragEnd={onDragEnd}>
          <SortableContext items={links.map((l) => l.id)} strategy={verticalListSortingStrategy}>
            <ul aria-label="링크 목록" className="min-h-0 flex-1 space-y-1 overflow-x-hidden overflow-y-auto pr-1">
              {links.map((l) => (
                <LinkRow key={l.id} link={l} />
              ))}
            </ul>
          </SortableContext>
        </DndContext>
      )}
    </div>
  );
}

function LinkRow({ link }: { link: ProjectLink }) {
  const { openLink, updateProjectLink, deleteProjectLink } = useApp();
  const [editing, setEditing] = useState(false);
  const { setNodeRef, setActivatorNodeRef, listeners, attributes, transform, transition, isDragging } = useSortable({
    id: link.id,
  });
  const title = linkTitle(link.name, link.url);

  if (editing) {
    return (
      <li ref={setNodeRef}>
        <LinkForm
          label={`${title} 고치기`}
          initialName={link.name}
          initialUrl={link.url}
          onCancel={() => setEditing(false)}
          onSave={async (name, url) => {
            setEditing(false);
            await updateProjectLink(link.id, name, url);
          }}
        />
      </li>
    );
  }

  return (
    <li
      ref={setNodeRef}
      className={`group flex items-center gap-1.5 rounded-lg px-1.5 py-1 hover:bg-[var(--accent-soft)] ${
        isDragging ? "relative z-10 bg-white shadow-lg" : ""
      }`}
      style={{ transform: CSS.Translate.toString(transform), transition }}
    >
      <button
        type="button"
        ref={setActivatorNodeRef}
        {...listeners}
        {...attributes}
        aria-label={`${title} 순서 바꾸기`}
        title="끌어서 순서 바꾸기"
        className="cursor-grab touch-none px-0.5 text-gray-300 opacity-0 hover:text-gray-600 focus:opacity-100 active:cursor-grabbing group-hover:opacity-100"
      >
        ⠿
      </button>
      <button
        type="button"
        onClick={() => openLink(link.url)}
        title={link.url}
        aria-label={`${title} 열기`}
        className="flex min-w-0 flex-1 items-center gap-2 text-left text-sm text-gray-800 hover:text-[var(--accent)]"
      >
        <LinkIcon url={link.url} className="h-4 w-4 shrink-0" />
        <span className="truncate">{title}</span>
      </button>
      <span className="flex shrink-0 items-center opacity-0 focus-within:opacity-100 group-hover:opacity-100">
        <button
          type="button"
          aria-label={`${title} 수정`}
          onClick={() => setEditing(true)}
          className="rounded px-1.5 py-0.5 text-xs text-gray-500 hover:bg-white hover:text-[var(--accent)]"
        >
          수정
        </button>
        <button
          type="button"
          aria-label={`${title} 삭제`}
          onClick={() => deleteProjectLink(link.id)}
          className="px-1 text-gray-300 hover:text-red-500"
        >
          ✕
        </button>
      </span>
    </li>
  );
}

/** 링크 추가·고치기 칸. 이름은 선택, 주소는 http(s):// 만 */
function LinkForm({
  label,
  initialName,
  initialUrl,
  onSave,
  onCancel,
}: {
  label: string;
  initialName: string;
  initialUrl: string;
  onSave: (name: string, url: string) => void;
  onCancel: () => void;
}) {
  const [name, setName] = useState(initialName);
  const [url, setUrl] = useState(initialUrl);
  const valid = isValidLinkUrl(url);
  const save = () => valid && onSave(name, url);
  const keys = (e: KeyboardEvent) => {
    if (e.key === "Enter" && !e.nativeEvent.isComposing) {
      e.preventDefault();
      save();
    }
    if (e.key === "Escape") {
      e.stopPropagation();
      onCancel();
    }
  };
  const field =
    "w-full rounded border border-[#ece3e6] bg-white px-2.5 py-1.5 text-sm outline-none placeholder:text-gray-400 focus:border-[var(--accent-line)]";

  return (
    <div role="group" aria-label={label} className="mb-2 space-y-1.5 rounded-lg border border-[var(--accent-line)] bg-[var(--accent-soft)] p-2.5">
      <input
        autoFocus
        aria-label="링크 주소"
        className={field}
        placeholder="https://github.com/..."
        value={url}
        onChange={(e) => setUrl(e.target.value)}
        onKeyDown={keys}
      />
      <input
        aria-label="링크 이름"
        className={field}
        placeholder="이름 (선택, 예: repo)"
        value={name}
        onChange={(e) => setName(e.target.value)}
        onKeyDown={keys}
      />
      <div className="flex items-center justify-end gap-2">
        {url.trim() && !valid && (
          <span role="alert" className="mr-auto text-xs text-red-500">
            주소는 http:// 또는 https:// 로 시작해야 해요.
          </span>
        )}
        <button type="button" onClick={onCancel} className="rounded-full px-3 py-1 text-sm text-gray-500 hover:bg-white/70">
          취소
        </button>
        <button
          type="button"
          disabled={!valid}
          onClick={save}
          className="rounded-full bg-[var(--accent)] px-4 py-1 text-sm font-semibold text-white disabled:opacity-40"
        >
          저장
        </button>
      </div>
    </div>
  );
}
