import { useEffect, useRef, useState, type CSSProperties, type PointerEvent as ReactPointerEvent, type ReactNode } from "react";
import {
  clockLabel,
  DAY_NAMES,
  durationOf,
  hourRangeOf,
  loadTimetable,
  minutesToTime,
  pointAt,
  saveTimetable,
  slicePath,
  type RoutineKind,
  type RoutineSlot,
  type TimetableData,
  type WeekBlock,
} from "../lib/timetable";
import { PALETTE, TAG_COLORS } from "../lib/tagColors";

/** ⑤ 시간표 — 위: 평일·주말 동그라미 일과표, 아래: 일~토 주간 시간표 */
export function Timetable() {
  const [data, setData] = useState<TimetableData>(loadTimetable);

  useEffect(() => saveTimetable(data), [data]);

  const setSlots = (kind: RoutineKind, slots: RoutineSlot[]) => setData((d) => ({ ...d, [kind]: slots }));

  return (
    <section aria-label="시간표" className="mx-auto flex max-w-[1200px] flex-col gap-6">
      <div className="grid gap-6 lg:grid-cols-2">
        <RoutineCard title="평일 하루 일과" slots={data.weekday} onChange={(s) => setSlots("weekday", s)} />
        <RoutineCard title="주말 하루 일과" slots={data.weekend} onChange={(s) => setSlots("weekend", s)} />
      </div>
      <WeekTable blocks={data.blocks} onChange={(blocks) => setData((d) => ({ ...d, blocks }))} />
    </section>
  );
}

/** 아직 안 쓴 색부터 고른다 */
function nextColor(items: RoutineSlot[]) {
  return TAG_COLORS.find((c) => c !== "gray" && !items.some((s) => s.color === c)) ?? TAG_COLORS[items.length % 7];
}

/**
 * 칸 하나의 이름·색을 정하는 흐름 (동그라미·주간표 공통).
 * 드래그로 막 만든 칸은 저장하기 전까지 items 에 없고, 고치는 중인 칸은 고친 모습으로 보여 준다.
 */
function useSlotEditor<T extends RoutineSlot>(items: T[], onChange: (items: T[]) => void) {
  const [editing, setEditing] = useState<T | null>(null);
  const isNew = editing !== null && !items.some((s) => s.id === editing.id);
  const shown = [...items.map((s) => (s.id === editing?.id ? editing : s)), ...(isNew && editing ? [editing] : [])];

  return {
    editing,
    setEditing,
    isNew,
    shown,
    save: () => {
      if (!editing) return;
      const slot = { ...editing, label: editing.label.trim() };
      onChange(isNew ? [...items, slot] : items.map((s) => (s.id === slot.id ? slot : s)));
      setEditing(null);
    },
    remove: (id: string) => {
      onChange(items.filter((s) => s.id !== id));
      setEditing(null);
    },
    cancel: () => setEditing(null),
  };
}

// ── 동그라미 일과표 ──

function RoutineCard({ title, slots, onChange }: { title: string; slots: RoutineSlot[]; onChange: (slots: RoutineSlot[]) => void }) {
  const ed = useSlotEditor(slots, onChange);

  return (
    <div className="flex flex-col rounded-2xl border border-brand-100 bg-white p-5 shadow-sm">
      <h2 className="mb-2 text-lg font-bold text-brand-500">{title}</h2>

      <div className="relative flex justify-center">
        <RoutineClock
          slots={[...ed.shown].sort((a, b) => a.start - b.start)}
          activeId={ed.editing?.id ?? null}
          onPick={ed.setEditing}
          onCreate={(start, end) => ed.setEditing({ id: crypto.randomUUID(), start, end, label: "", color: nextColor(slots) })}
        />
        {ed.editing && (
          <SlotForm
            key={ed.editing.id}
            heading={`${minutesToTime(ed.editing.start)} ~ ${minutesToTime(ed.editing.end)}`}
            slot={ed.editing}
            isNew={ed.isNew}
            onChange={ed.setEditing}
            onSave={ed.save}
            onRemove={ed.remove}
            onCancel={ed.cancel}
            className="top-[calc(100%-4px)] left-1/2 -translate-x-1/2"
          />
        )}
      </div>
    </div>
  );
}

/**
 * 한 점에서 다른 칸에 닿기까지 비어 있는 시간 (분).
 * before: 반시계 방향(앞 칸의 끝까지), after: 시계 방향(다음 칸의 시작까지). 칸이 없으면 한 바퀴
 */
function freeAround(slots: RoutineSlot[], minute: number) {
  let before = 1440;
  let after = 1440;
  for (const s of slots) {
    after = Math.min(after, (s.start - minute + 1440) % 1440);
    before = Math.min(before, (minute - (s.end % 1440) + 1440) % 1440);
  }
  return { before, after };
}

const SIZE = 320;
const C = SIZE / 2;
const R = 128;
/** 드래그로 고르는 시간 단위 (분) */
const SNAP = 30;

function RoutineClock({
  slots,
  activeId,
  onPick,
  onCreate,
}: {
  slots: RoutineSlot[];
  activeId: string | null;
  onPick: (slot: RoutineSlot) => void;
  onCreate: (start: number, end: number) => void;
}) {
  // 드래그: 누른 곳(anchor)에서 시계 방향(+)·반대 방향(-)으로 얼마나 돌았는지(total) 모은다
  // 다른 칸과 겹치지 않게, 누른 곳이 든 빈 구간(min~max) 안에서만 늘어난다
  const drag = useRef<{ anchor: number; last: number; total: number; min: number; max: number; slotId: string | null } | null>(null);
  const [preview, setPreview] = useState<{ start: number; end: number } | null>(null);

  const minuteAt = (e: ReactPointerEvent<SVGSVGElement>) => {
    const r = e.currentTarget.getBoundingClientRect();
    const x = ((e.clientX - r.left) / r.width) * SIZE - C;
    const y = ((e.clientY - r.top) / r.height) * SIZE - C;
    const a = Math.atan2(y, x) + Math.PI / 2;
    return { minute: (((a / (Math.PI * 2)) * 1440) % 1440 + 1440) % 1440, dist: Math.hypot(x, y) };
  };

  /** 드래그한 범위를 30분 단위로 맞춘 칸. 너무 짧으면 null */
  const rangeOf = (d: { anchor: number; total: number; min: number; max: number }) => {
    const t = Math.max(d.min, Math.min(d.max, d.total));
    const a = Math.round(Math.min(d.anchor, d.anchor + t) / SNAP) * SNAP;
    const b = Math.round(Math.max(d.anchor, d.anchor + t) / SNAP) * SNAP;
    if (b - a < SNAP) return null;
    const start = ((a % 1440) + 1440) % 1440;
    return { start, end: b - a >= 1440 ? start : (start + (b - a)) % 1440 };
  };

  return (
    <svg
      viewBox={`0 0 ${SIZE} ${SIZE}`}
      className="w-[440px] max-w-full shrink-0 cursor-crosshair touch-none"
      role="img"
      aria-label="하루 일과 동그라미. 드래그해서 시간을 고르세요"
      onPointerDown={(e) => {
        const { minute, dist } = minuteAt(e);
        if (dist > R + 10 || e.button !== 0) return;
        e.currentTarget.setPointerCapture(e.pointerId);
        const slotId = (e.target as Element).closest("[data-slot]")?.getAttribute("data-slot") ?? null;
        // 이미 있는 칸 위에서 누르면 새 칸을 만들지 않는다 (살짝 누르기로 고치기만)
        const inSlot = slotId !== null || slots.some((s) => (minute - s.start + 1440) % 1440 < durationOf(s));
        const { before, after } = freeAround(slots, minute);
        drag.current = { anchor: minute, last: minute, total: 0, min: inSlot ? 0 : -before, max: inSlot ? 0 : after, slotId };
      }}
      onPointerMove={(e) => {
        const d = drag.current;
        if (!d) return;
        const { minute } = minuteAt(e);
        // 한 번에 반 바퀴 넘게 건너뛰지 않는다고 보고, 자정을 지나도 이어서 센다
        let delta = minute - d.last;
        if (delta > 720) delta -= 1440;
        if (delta < -720) delta += 1440;
        // 겹치기 직전에서 멈춘다. total 은 실제 움직임을 따라가고, 칸은 막힌 곳까지만
        d.total = Math.max(-1440, Math.min(1440, d.total + delta));
        d.last = minute;
        setPreview(Math.abs(d.total) >= 10 ? rangeOf(d) : null);
      }}
      onPointerUp={() => {
        const d = drag.current;
        drag.current = null;
        setPreview(null);
        if (!d) return;
        if (Math.abs(d.total) < 10) {
          // 살짝 누르기: 그 칸의 이름·색 고치기
          const slot = slots.find((s) => s.id === d.slotId);
          if (slot) onPick(slot);
          return;
        }
        const range = rangeOf(d);
        if (range) onCreate(range.start, range.end);
      }}
      onPointerCancel={() => {
        drag.current = null;
        setPreview(null);
      }}
    >
      <circle cx={C} cy={C} r={R} fill="#fafafa" stroke="#e5e5e5" />

      {slots.map((s) => {
        const p = PALETTE[s.color];
        return (
          <path
            key={s.id}
            data-slot={s.id}
            d={slicePath(C, C, R, s)}
            fill={p.bg}
            stroke={activeId === s.id ? p.text : p.border}
            strokeWidth={activeId === s.id ? 2.5 : 1}
            className="cursor-pointer hover:brightness-95"
          >
            <title>
              {s.label} {minutesToTime(s.start)}~{minutesToTime(s.end)}
            </title>
          </path>
        );
      })}

      {/* 드래그 중인 범위 */}
      {preview && (
        <path
          d={slicePath(C, C, R, preview)}
          fill="rgba(224,120,155,0.22)"
          stroke="#d1608a"
          strokeWidth={2}
          strokeDasharray="5 4"
          className="pointer-events-none"
        />
      )}

      {/* 칸 이름: 30분보다 짧은 칸은 이름을 쓰지 않는다 */}
      {slots.map((s) => {
        const d = durationOf(s);
        if (d < 30 || !s.label) return null;
        const mid = s.start + d / 2;
        const [x, y] = d >= 1440 ? [C, C - R * 0.5] : pointAt(C, C, R * (d < 90 ? 0.74 : 0.62), mid);
        return (
          <text
            key={s.id}
            x={x}
            y={y}
            textAnchor="middle"
            dominantBaseline="central"
            fontSize={d < 90 ? 10 : 12.5}
            fontWeight={700}
            fill={PALETTE[s.color].text}
            className="pointer-events-none"
          >
            {s.label.length > 6 ? `${s.label.slice(0, 6)}…` : s.label}
          </text>
        );
      })}

      {/* 시간 눈금과 숫자 (0~23시) */}
      {Array.from({ length: 24 }, (_, h) => {
        const [x1, y1] = pointAt(C, C, R, h * 60);
        const [x2, y2] = pointAt(C, C, R + (h % 3 === 0 ? 7 : 4), h * 60);
        const [tx, ty] = pointAt(C, C, R + 18, h * 60);
        return (
          <g key={h} className="pointer-events-none">
            <line x1={x1} y1={y1} x2={x2} y2={y2} stroke="#bbb" strokeWidth={h % 3 === 0 ? 1.5 : 1} />
            <text
              x={tx}
              y={ty}
              textAnchor="middle"
              dominantBaseline="central"
              fontSize={h % 3 === 0 ? 12 : 9.5}
              fontWeight={h % 3 === 0 ? 700 : 400}
              fill={h % 3 === 0 ? "#888" : "#bbb"}
            >
              {h}
            </text>
          </g>
        );
      })}

      {/* 드래그 중인 시간 */}
      {preview && (
        <g className="pointer-events-none">
          <rect x={C - 58} y={C - 13} width={116} height={26} rx={13} fill="#fff" stroke="#f0c4d4" />
          <text x={C} y={C} textAnchor="middle" dominantBaseline="central" fontSize={13} fontWeight={700} fill="#b84a73">
            {minutesToTime(preview.start)} ~ {minutesToTime(preview.end)}
          </text>
        </g>
      )}
    </svg>
  );
}

/** 드래그로 고른 칸(또는 누른 칸)의 이름·색을 정하는 작은 창. 위치는 className 으로 정한다 */
function SlotForm<T extends RoutineSlot>({
  heading,
  slot,
  isNew,
  onChange,
  onSave,
  onRemove,
  onCancel,
  className = "",
  style,
}: {
  heading: string;
  slot: T;
  isNew: boolean;
  onChange: (slot: T) => void;
  onSave: () => void;
  onRemove: (id: string) => void;
  onCancel: () => void;
  className?: string;
  style?: CSSProperties;
}) {
  const input = useRef<HTMLInputElement>(null);
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        onSave();
      }}
      onKeyDown={(e) => e.key === "Escape" && onCancel()}
      onPointerDown={(e) => e.stopPropagation()}
      style={style}
      className={`absolute z-10 flex w-[260px] flex-col gap-2 rounded-xl border border-brand-200 bg-white p-3 shadow-lg ${className}`}
    >
      <div className="text-xs font-semibold tabular-nums text-brand-500">{heading}</div>
      <input
        ref={input}
        autoFocus
        aria-label="일과 이름"
        placeholder="무엇을 하나요? (예: 공부)"
        value={slot.label}
        onChange={(e) => onChange({ ...slot, label: e.target.value })}
        className="rounded-md border border-brand-200 bg-white px-2 py-1 text-sm outline-none focus:border-brand-400"
      />
      <div className="flex gap-1.5" role="radiogroup" aria-label="색">
        {TAG_COLORS.map((c) => (
          <button
            key={c}
            type="button"
            role="radio"
            aria-checked={slot.color === c}
            aria-label={PALETTE[c].label}
            onClick={() => {
              onChange({ ...slot, color: c });
              // 색을 고른 뒤에도 Enter 로 바로 저장할 수 있게
              input.current?.focus();
            }}
            className={`h-5 w-5 rounded-full border-2 ${slot.color === c ? "scale-110" : ""}`}
            style={{ background: PALETTE[c].bg, borderColor: slot.color === c ? PALETTE[c].text : PALETTE[c].border }}
          />
        ))}
      </div>
      <div className="flex gap-1.5">
        <button type="submit" className="rounded-full bg-brand-400 px-3 py-1 text-xs font-semibold text-white hover:bg-brand-500">
          저장
        </button>
        <button type="button" onClick={onCancel} className="rounded-full px-3 py-1 text-xs font-semibold text-gray-500 hover:bg-gray-100">
          취소
        </button>
        {!isNew && (
          <button
            type="button"
            onClick={() => onRemove(slot.id)}
            className="ml-auto rounded-full px-3 py-1 text-xs font-semibold text-red-400 hover:bg-red-50"
          >
            지우기
          </button>
        )}
      </div>
    </form>
  );
}

// ── 주간 시간표 ──

/** 한 시간의 높이 (px) */
const HOUR_PX = 40;
/** 수정 화면은 적어도 이 시각부터 보여 준다 */
const EDIT_FROM = 6;
/** 시각 숫자 칸 너비 (px) */
const LABEL_PX = 48;

/** 이름·색을 정하고 있는 블록들. 여러 요일에 걸쳐 끌면 요일마다 하나씩 생기고 이름·색을 함께 정한다 */
interface WeekEditing {
  blocks: WeekBlock[];
  isNew: boolean;
}

/** 드래그로 고른 범위: 요일들과 시간 */
interface WeekRange {
  days: number[];
  start: number;
  end: number;
}

/** "월요일", "월~수요일", "월·수요일" */
function daysLabel(days: number[]) {
  if (days.length === 1) return `${DAY_NAMES[days[0]]}요일`;
  const contiguous = days[days.length - 1] - days[0] + 1 === days.length;
  return contiguous ? `${DAY_NAMES[days[0]]}~${DAY_NAMES[days[days.length - 1]]}요일` : `${days.map((d) => DAY_NAMES[d]).join("·")}요일`;
}

/**
 * 보기 전용 주간표. "수정하기"를 누르면 표를 드래그해 블록을 만든다.
 * 위아래로 끌면 시간, 옆으로 끌면 요일이 늘어난다 (월 9시 → 수 12시: 월·화·수 9~12시)
 */
function WeekTable({ blocks, onChange }: { blocks: WeekBlock[]; onChange: (blocks: WeekBlock[]) => void }) {
  const [editMode, setEditMode] = useState(false);
  const [editing, setEditing] = useState<WeekEditing | null>(null);
  const [preview, setPreview] = useState<WeekRange | null>(null);
  const body = useRef<HTMLDivElement>(null);
  const drag = useRef<{ day: number; minute: number; x: number; y: number; moved: boolean; blockId: string | null } | null>(null);

  // 보기: 블록이 있는 시간만. 수정: 하루 끝(24시)까지, 시작은 6시나 그보다 이른 블록부터
  const range = hourRangeOf(blocks);
  const [from, to] = editMode ? [Math.min(EDIT_FROM, range?.[0] ?? EDIT_FROM), 24] : (range ?? [0, 0]);
  const hours = Array.from({ length: to - from }, (_, i) => from + i);

  // 그리는 블록: 고치는 중인 블록은 고친 모습으로, 새로 만드는 블록은 저장 전에도 보여 준다
  const editIds = new Set(editing?.blocks.map((b) => b.id));
  const shown = [
    ...blocks.map((b) => editing?.blocks.find((e) => e.id === b.id) ?? b),
    ...(editing?.isNew ? editing.blocks : []),
  ];
  const first = editing?.blocks[0] ?? null;

  const toggle = () => {
    setEditing(null);
    setEditMode((v) => !v);
  };
  const save = () => {
    if (!editing) return;
    const saved = editing.blocks.map((b) => ({ ...b, label: b.label.trim() }));
    onChange(editing.isNew ? [...blocks, ...saved] : blocks.map((b) => saved.find((s) => s.id === b.id) ?? b));
    setEditing(null);
  };
  const remove = (id: string) => {
    onChange(blocks.filter((b) => b.id !== id));
    setEditing(null);
  };

  /** 누른 곳의 요일과 시각(30분 단위로 내림). 시각 숫자 칸이면 day 는 -1 */
  const pointAtGrid = (e: ReactPointerEvent<HTMLDivElement>) => {
    const r = body.current!.getBoundingClientRect();
    const x = e.clientX - r.left - LABEL_PX;
    const day = x < 0 ? -1 : Math.min(6, Math.floor(x / ((r.width - LABEL_PX) / 7)));
    const m = from * 60 + Math.floor((((e.clientY - r.top) / HOUR_PX) * 60) / SNAP) * SNAP;
    return { day, minute: Math.max(from * 60, Math.min(to * 60 - SNAP, m)) };
  };

  /**
   * 누른 곳(요일 anchorDay, 시각 anchor)에서 (curDay, cur)까지 끈 범위.
   * 다른 블록과 겹치지 않게 이웃 블록에 닿는 곳에서 멈춘다. 누른 시각에 이미 블록이 있는 요일은 건너뛰고,
   * 누른 칸 자체가 블록이면 null (살짝 누르기로 고치기만)
   */
  const rangeOf = (anchorDay: number, anchor: number, curDay: number, cur: number, blockId: string | null): WeekRange | null => {
    const covered = (day: number) => blocks.some((b) => b.day === day && b.start <= anchor && anchor < b.end);
    if (blockId !== null || covered(anchorDay)) return null;
    const days: number[] = [];
    for (let d = Math.min(anchorDay, curDay); d <= Math.max(anchorDay, curDay); d++) if (!covered(d)) days.push(d);
    const mine = blocks.filter((b) => days.includes(b.day));
    const lo = Math.max(from * 60, ...mine.filter((b) => b.end <= anchor).map((b) => b.end));
    const hi = Math.min(to * 60, ...mine.filter((b) => b.start > anchor).map((b) => b.start));
    const c = Math.max(lo, Math.min(hi - SNAP, cur));
    return { days, start: Math.min(anchor, c), end: Math.max(anchor, c) + SNAP };
  };

  return (
    <div className="rounded-2xl border border-brand-100 bg-white p-5 shadow-sm">
      <div className="mb-3 flex items-center gap-2">
        <h2 className="text-lg font-bold text-brand-500">일주일 시간표</h2>
        {editMode && <span className="text-sm text-gray-400">드래그해서 시간을 골라요 · 옆으로 끌면 여러 요일에 한 번에</span>}
        <button
          type="button"
          onClick={toggle}
          className={`ml-auto rounded-full px-4 py-1 text-sm font-semibold ${
            editMode ? "bg-brand-400 text-white hover:bg-brand-500" : "border border-brand-300 text-brand-500 hover:bg-brand-50"
          }`}
        >
          {editMode ? "완료" : "수정하기"}
        </button>
      </div>

      {!editMode && !range ? (
        <p className="py-10 text-center text-sm leading-6 text-gray-400">
          "수정하기"를 누르고 드래그해서
          <br />
          일주일 시간표를 채워 보세요!
        </p>
      ) : (
        <>
          <div className="grid grid-cols-[48px_repeat(7,minmax(0,1fr))]">
            <div />
            {DAY_NAMES.map((d, i) => (
              <div
                key={d}
                className={`mx-0.5 mb-1 rounded-lg py-2 text-center text-base font-bold ${
                  i === 0 ? "bg-[#fde2e9] text-sunday" : i === 6 ? "bg-[#e3ecfb] text-saturday" : "bg-brand-100 text-brand-600"
                }`}
              >
                {d}
              </div>
            ))}
          </div>

          <div
            ref={body}
            className={`grid grid-cols-[48px_repeat(7,minmax(0,1fr))] ${editMode ? "cursor-crosshair touch-none" : ""}`}
            onPointerDown={(e) => {
              if (!editMode || e.button !== 0) return;
              const p = pointAtGrid(e);
              if (p.day < 0) return;
              e.currentTarget.setPointerCapture(e.pointerId);
              const blockId = (e.target as Element).closest("[data-block]")?.getAttribute("data-block") ?? null;
              drag.current = { ...p, x: e.clientX, y: e.clientY, moved: false, blockId };
            }}
            onPointerMove={(e) => {
              const d = drag.current;
              if (!d) return;
              if (Math.hypot(e.clientX - d.x, e.clientY - d.y) > 4) d.moved = true;
              if (!d.moved) return;
              const p = pointAtGrid(e);
              setPreview(rangeOf(d.day, d.minute, Math.max(0, p.day), p.minute, d.blockId));
            }}
            onPointerUp={(e) => {
              const d = drag.current;
              drag.current = null;
              setPreview(null);
              if (!d) return;
              if (!d.moved) {
                // 살짝 누르기: 블록이면 고치기
                const block = blocks.find((b) => b.id === d.blockId);
                if (block) setEditing({ blocks: [block], isNew: false });
                return;
              }
              const p = pointAtGrid(e);
              const r = rangeOf(d.day, d.minute, Math.max(0, p.day), p.minute, d.blockId);
              if (!r) return;
              const color = nextColor(blocks);
              setEditing({
                isNew: true,
                blocks: r.days.map((day) => ({ id: crypto.randomUUID(), day, start: r.start, end: r.end, label: "", color })),
              });
            }}
            onPointerCancel={() => {
              drag.current = null;
              setPreview(null);
            }}
          >
            {/* 시각 숫자: 각 줄의 윗선에 맞춘다 */}
            <div className="relative" style={{ height: hours.length * HOUR_PX }}>
              {[...hours, to].map((h, i) => (
                <span
                  key={h}
                  className={`absolute right-2 -translate-y-1/2 tabular-nums ${
                    // 0·6·12·18·24시는 진하게
                    h % 6 === 0 ? "text-sm font-bold text-gray-700" : "text-xs text-gray-400"
                  }`}
                  style={{ top: i * HOUR_PX }}
                >
                  {h}시
                </span>
              ))}
            </div>

            {DAY_NAMES.map((_, day) => (
              <DayColumn
                key={day}
                from={from}
                to={to}
                editMode={editMode}
                blocks={shown.filter((b) => b.day === day)}
                activeIds={editIds}
                preview={preview?.days.includes(day) ? preview : null}
              >
                {first && editing && first.day === day && (
                  <SlotForm
                    key={first.id}
                    heading={`${daysLabel(editing.blocks.map((b) => b.day))} ${clockLabel(first.start)} ~ ${clockLabel(first.end)}`}
                    slot={first}
                    isNew={editing.isNew}
                    // 이름·색은 함께 고른 요일 모두에 똑같이
                    onChange={(s) =>
                      setEditing({ ...editing, blocks: editing.blocks.map((b) => ({ ...b, label: s.label, color: s.color })) })
                    }
                    onSave={save}
                    onRemove={remove}
                    onCancel={() => setEditing(null)}
                    // 블록 바로 밑에 띄우되, 표 아래쪽이면 블록 위로. 오른쪽 요일은 오른쪽 끝에 맞춘다
                    className={day <= 3 ? "left-0" : "right-0"}
                    style={
                      first.end > (to - 4) * 60
                        ? { bottom: ((to * 60 - first.start) / 60) * HOUR_PX + 4 }
                        : { top: ((first.end - from * 60) / 60) * HOUR_PX + 4 }
                    }
                  />
                )}
              </DayColumn>
            ))}
          </div>
        </>
      )}
    </div>
  );
}

function DayColumn({
  from,
  to,
  editMode,
  blocks,
  activeIds,
  preview,
  children,
}: {
  from: number;
  to: number;
  editMode: boolean;
  blocks: WeekBlock[];
  activeIds: Set<string>;
  /** 이 요일에 걸친 드래그 범위 */
  preview: { start: number; end: number } | null;
  children?: ReactNode;
}) {
  const top = (m: number) => ((m - from * 60) / 60) * HOUR_PX;

  return (
    <div
      className="relative border-l border-gray-100"
      style={{
        height: (to - from) * HOUR_PX,
        // 한 시간마다 가는 줄, 6시간마다(0·6·12·18시) 진한 줄
        // (줄 하나짜리 무늬를 정해진 크기로 되풀이해야 칸 높이와 상관없이 제자리에 그려진다)
        backgroundImage: "linear-gradient(#c9c9c9 0 1.5px, transparent 1.5px), linear-gradient(#f0f0f0 0 1px, transparent 1px)",
        backgroundSize: `100% ${HOUR_PX * 6}px, 100% ${HOUR_PX}px`,
        backgroundPosition: `0 ${((6 - (from % 6)) % 6) * HOUR_PX}px, 0 0`,
      }}
    >
      {blocks.map((b) => {
        const p = PALETTE[b.color];
        const h = ((b.end - b.start) / 60) * HOUR_PX;
        const active = activeIds.has(b.id);
        return (
          <div
            key={b.id}
            data-block={b.id}
            title={`${b.label} ${clockLabel(b.start)}~${clockLabel(b.end)}`}
            className={`absolute inset-x-0.5 overflow-hidden rounded-md border px-1.5 py-0.5 text-center ${editMode ? "cursor-pointer" : ""}`}
            style={{
              top: top(b.start) + 1,
              height: h - 2,
              background: p.bg,
              borderColor: active ? p.text : p.border,
              borderWidth: active ? 2 : 1,
              color: p.text,
            }}
          >
            <div className="truncate text-sm font-bold leading-5">{b.label}</div>
            {h >= 56 && (
              <div className="text-[11px] tabular-nums opacity-75">
                {clockLabel(b.start)}~{clockLabel(b.end)}
              </div>
            )}
          </div>
        );
      })}

      {preview && (
        <div
          className="pointer-events-none absolute inset-x-0.5 flex items-center justify-center rounded-md border-2 border-dashed border-brand-500 bg-brand-200/40 text-xs font-bold tabular-nums text-brand-600"
          style={{ top: top(preview.start), height: ((preview.end - preview.start) / 60) * HOUR_PX }}
        >
          {clockLabel(preview.start)}~{clockLabel(preview.end)}
        </div>
      )}

      {children}
    </div>
  );
}
