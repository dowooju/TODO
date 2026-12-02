import { useState, type FormEvent } from "react";
import { paletteOf } from "../lib/tagColors";
import { useApp } from "../store";
import type { PeriodInput } from "../types";
import { Modal, btnOutline, btnPrimary } from "./common";
import { TagChip } from "./TaskFormModal";

/** 기간 일정 추가 / 수정 / 삭제 */
export function PeriodFormModal() {
  const { periodForm, periods, openPeriodForm } = useApp();
  if (!periodForm) return null;
  const existing = periodForm.mode === "edit" ? periods.find((p) => p.id === periodForm.periodId) : undefined;
  if (periodForm.mode === "edit" && !existing) return null;

  const initial: PeriodInput = existing
    ? { title: existing.title, startDate: existing.startDate, endDate: existing.endDate, tagId: existing.tagId }
    : {
        title: "",
        startDate: periodForm.mode === "create" ? periodForm.startDate : "",
        endDate: periodForm.mode === "create" ? periodForm.endDate : "",
        tagId: null,
      };

  return <PeriodForm key={existing?.id ?? "new"} initial={initial} editingId={existing?.id} onClose={() => openPeriodForm(null)} />;
}

function PeriodForm({ initial, editingId, onClose }: { initial: PeriodInput; editingId?: string; onClose: () => void }) {
  const { tags, createPeriod, updatePeriod, deletePeriod } = useApp();
  const [v, setV] = useState<PeriodInput>(initial);
  const [confirming, setConfirming] = useState(false);
  const patch = (p: Partial<PeriodInput>) => setV((prev) => ({ ...prev, ...p }));
  const valid = v.title.trim() && v.startDate && v.endDate;

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (!valid) return;
    onClose();
    if (editingId) await updatePeriod(editingId, v);
    else await createPeriod(v);
  };

  const label = "mb-1 block text-xs font-semibold text-gray-500";
  const field =
    "w-full rounded-lg border border-gray-200 px-3 py-2 text-sm outline-none focus:border-brand-300 focus:ring-2 focus:ring-brand-100";

  return (
    <Modal title={editingId ? "기간 일정 수정" : "기간 일정 추가"} onClose={onClose}>
      <form onSubmit={submit} className="space-y-4" autoComplete="off">
        <div>
          <label className={label} htmlFor="period-title">
            제목 <span className="text-brand-400">*</span>
          </label>
          <input
            id="period-title"
            autoFocus
            autoComplete="off"
            className={field}
            value={v.title}
            onChange={(e) => patch({ title: e.target.value })}
            placeholder="예: 연주 휴가, 할머니댁"
          />
        </div>

        <div className="flex items-end gap-2">
          <div className="flex-1">
            <label className={label} htmlFor="period-start">
              시작
            </label>
            <input id="period-start" type="date" className={field} value={v.startDate} onChange={(e) => patch({ startDate: e.target.value })} />
          </div>
          <span className="pb-2 text-gray-400">~</span>
          <div className="flex-1">
            <label className={label} htmlFor="period-end">
              끝
            </label>
            <input id="period-end" type="date" className={field} value={v.endDate} onChange={(e) => patch({ endDate: e.target.value })} />
          </div>
        </div>

        <div>
          <span className={label}>
            태그 <span className="font-normal text-gray-400">(선 색이 태그 색으로 바뀌어요)</span>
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
                <span className="text-gray-500">삭제할까요?</span>
                <button
                  type="button"
                  className="font-semibold text-red-500"
                  onClick={() => {
                    onClose();
                    deletePeriod(editingId);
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
