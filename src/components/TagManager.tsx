import { DndContext, PointerSensor, closestCenter, useSensor, useSensors, type DragEndEvent } from "@dnd-kit/core";
import { SortableContext, arrayMove, useSortable, verticalListSortingStrategy } from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import { useState } from "react";
import { PALETTE, TAG_COLORS } from "../lib/tagColors";
import { useApp } from "../store";
import type { Tag, TagColor } from "../types";
import { Modal, btnPrimary } from "./common";

/** 태그 만들기 / 이름·색 바꾸기 / 지우기 (F-15) / 순서 바꾸기 (언젠가 할 일 묶음 순서) */
export function TagManager({ onClose }: { onClose: () => void }) {
  const { tags, tasks, createTag, reorderTags } = useApp();
  const sensors = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 4 } }));
  const onDragEnd = ({ active, over }: DragEndEvent) => {
    if (!over || active.id === over.id) return;
    const ids = tags.map((t) => t.id);
    reorderTags(arrayMove(ids, ids.indexOf(String(active.id)), ids.indexOf(String(over.id))));
  };
  const [name, setName] = useState("");
  const [color, setColor] = useState<TagColor>("pink");

  const add = async () => {
    if (!name.trim()) return;
    await createTag({ name, color });
    setName("");
  };

  return (
    <Modal title="태그 관리" onClose={onClose}>
      <DndContext sensors={sensors} collisionDetection={closestCenter} onDragEnd={onDragEnd}>
        <SortableContext items={tags.map((t) => t.id)} strategy={verticalListSortingStrategy}>
          <ul className="max-h-72 space-y-2 overflow-x-hidden overflow-y-auto">
            {tags.map((t) => (
              <TagRow key={t.id} tag={t} count={tasks.filter((x) => x.tagId === t.id).length} />
            ))}
          </ul>
        </SortableContext>
      </DndContext>

      <div className="mt-5 border-t border-gray-100 pt-4">
        <p className="mb-2 text-xs font-semibold text-gray-500">새 태그</p>
        <div className="flex gap-2">
          <input
            aria-label="새 태그 이름"
            className="min-w-0 flex-1 rounded-lg border border-gray-200 px-3 py-2 text-sm outline-none focus:border-brand-300"
            placeholder="예: 독서"
            value={name}
            maxLength={10}
            onChange={(e) => setName(e.target.value)}
            onKeyDown={(e) => e.key === "Enter" && !e.nativeEvent.isComposing && add()}
          />
          <button type="button" className={btnPrimary} onClick={add} disabled={!name.trim()}>
            추가
          </button>
        </div>
        <ColorPicker value={color} onChange={setColor} />
      </div>
    </Modal>
  );
}

function TagRow({ tag, count }: { tag: Tag; count: number }) {
  const { updateTag, deleteTag } = useApp();
  const [name, setName] = useState(tag.name);
  const [picking, setPicking] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const p = PALETTE[tag.color];
  const { setNodeRef, setActivatorNodeRef, listeners, attributes, transform, transition, isDragging } = useSortable({
    id: tag.id,
  });

  const saveName = () => {
    if (name.trim() && name.trim() !== tag.name) updateTag(tag.id, { name, color: tag.color });
    else setName(tag.name);
  };

  return (
    <li
      ref={setNodeRef}
      className={`rounded-lg border px-3 py-2 ${isDragging ? "relative z-10 shadow-lg" : ""}`}
      style={{ background: p.bg, borderColor: p.border, transform: CSS.Translate.toString(transform), transition }}
    >
      <div className="flex items-center gap-2">
        <button
          type="button"
          ref={setActivatorNodeRef}
          {...listeners}
          {...attributes}
          aria-label={`${tag.name} 순서 바꾸기`}
          title="끌어서 순서 바꾸기"
          className="-ml-1 cursor-grab touch-none px-0.5 text-gray-400 hover:text-gray-700 active:cursor-grabbing"
        >
          ⠿
        </button>
        <button
          type="button"
          aria-label={`${tag.name} 색 바꾸기`}
          className="h-5 w-5 shrink-0 rounded-full border-2 border-white shadow"
          style={{ background: p.text }}
          onClick={() => setPicking((v) => !v)}
        />
        <input
          aria-label={`${tag.name} 이름`}
          className="min-w-0 flex-1 bg-transparent text-sm font-bold outline-none"
          style={{ color: p.text }}
          value={name}
          maxLength={10}
          onChange={(e) => setName(e.target.value)}
          onBlur={saveName}
          onKeyDown={(e) => e.key === "Enter" && !e.nativeEvent.isComposing && (e.target as HTMLInputElement).blur()}
        />
        {confirming ? (
          <span className="flex gap-1 text-xs">
            <button type="button" className="font-semibold text-red-500" onClick={() => deleteTag(tag.id)}>
              삭제
            </button>
            <button type="button" className="text-gray-500" onClick={() => setConfirming(false)}>
              취소
            </button>
          </span>
        ) : (
          <button type="button" aria-label={`${tag.name} 삭제`} className="text-gray-400 hover:text-red-500" onClick={() => setConfirming(true)}>
            ✕
          </button>
        )}
      </div>
      {confirming && count > 0 && (
        <p className="mt-1 text-xs text-gray-500">할 일 {count}개는 지워지지 않고 태그만 없어져요.</p>
      )}
      {picking && (
        <ColorPicker
          value={tag.color}
          onChange={(c) => {
            updateTag(tag.id, { name: tag.name, color: c });
            setPicking(false);
          }}
        />
      )}
    </li>
  );
}

function ColorPicker({ value, onChange }: { value: TagColor; onChange: (c: TagColor) => void }) {
  return (
    <div className="mt-2 flex flex-wrap gap-1.5" role="radiogroup" aria-label="태그 색">
      {TAG_COLORS.map((c) => (
        <button
          key={c}
          type="button"
          role="radio"
          aria-checked={value === c}
          aria-label={PALETTE[c].label}
          title={PALETTE[c].label}
          onClick={() => onChange(c)}
          className="h-7 w-7 rounded-full border-2"
          style={{
            background: PALETTE[c].bg,
            borderColor: value === c ? PALETTE[c].text : PALETTE[c].border,
          }}
        />
      ))}
    </div>
  );
}
