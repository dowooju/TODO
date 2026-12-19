/**
 * 기간 일정 막대 — 날짜 숫자 바로 밑에 칸 끝에서 끝까지 굵은 막대를 긋고,
 * 끝나는 날 칸의 막대 위에 제목을 적는다.
 *
 * 한 주(한 줄) 단위로 그린다. 주를 넘어가는 일정은 그 줄 끝까지 긋고 다음 줄 처음부터 이어서 긋는다.
 * 지금 보는 달이 아닌 날짜(앞뒤 달의 흐린 칸)에는 그리지 않는다.
 */
import { useLayoutEffect, useRef, useState, type CSSProperties } from "react";
import { paletteOf } from "../lib/tagColors";
import type { Period, Tag } from "../types";

/** 태그 없는 기간 일정의 막대 색 (다이어리 펜 같은 남색) */
export const PERIOD_INK = "#34477d";

/**
 * 줄(lane)마다 위 12px 는 제목, 2px 띄우고 막대.
 * 첫 줄은 날짜 숫자(칸 위 4~28px) 바로 밑에 바짝 붙이고, 둘째 줄부터는 18px 간격.
 */
const LABEL_H = 12;
const BAR_GAP = 2;
const BAR_H = 4;
const laneTop = (lane: number) => (lane === 0 ? 14 : 17 + lane * 18);
const barTop = (lane: number) => laneTop(lane) + LABEL_H + BAR_GAP;
/** 이번 줄에 기간 일정이 n줄 있을 때 칸 내용(할 일 목록)을 얼마나 내려야 하는지 (원래 내용은 30px 에서 시작) */
export const contentOffset = (lanes: number) => (lanes ? Math.max(0, barTop(lanes - 1) + BAR_H + 3 - 30) : 0);

export interface Segment {
  period: Period;
  /** 이 줄에서 시작/끝 칸 (0=일 ~ 6=토) */
  from: number;
  to: number;
  /** 일정의 진짜 시작/끝이 여기 보이는지 (막대 끝을 둥글게) */
  isStart: boolean;
  isEnd: boolean;
  /** 제목을 여기 적는지: 진짜 끝, 또는 이 달 안에서 보이는 마지막 날 */
  labelHere: boolean;
  lane: number;
  preview?: boolean;
}

/** 끄는 중에 보여주는 임시 기간 일정 */
export const PREVIEW_ID = "__preview__";

/**
 * 한 주(7일 키)에 걸친 기간 일정을 겹치지 않게 줄(lane)에 나눠 담는다.
 * monthFirst~monthLast 밖의 날짜는 잘라낸다 (끄는 중인 미리보기는 자르지 않는다).
 */
export function layoutWeek(
  weekKeys: string[],
  periods: Period[],
  monthFirst: string,
  monthLast: string,
): { segments: Segment[]; lanes: number } {
  const segs: Segment[] = [];
  for (const p of periods) {
    const preview = p.id === PREVIEW_ID;
    const first = preview || weekKeys[0] > monthFirst ? weekKeys[0] : monthFirst;
    const last = preview || weekKeys[6] < monthLast ? weekKeys[6] : monthLast;
    if (p.startDate > last || p.endDate < first) continue;
    const start = p.startDate < first ? first : p.startDate;
    const end = p.endDate > last ? last : p.endDate;
    segs.push({
      period: p,
      from: weekKeys.indexOf(start),
      to: weekKeys.indexOf(end),
      isStart: p.startDate >= first,
      isEnd: p.endDate <= last,
      // 이 달 안에서 끝나지 않으면 이 달의 마지막 날에 제목을 적는다
      labelHere: p.endDate <= last || (!preview && last === monthLast),
      lane: 0,
      preview,
    });
  }
  // 먼저 시작하는 것, 같으면 긴 것부터 위 줄에
  segs.sort((a, b) => a.from - b.from || b.to - b.from - (a.to - a.from));

  const laneEnds: number[] = [];
  for (const s of segs) {
    let lane = laneEnds.findIndex((end) => end < s.from);
    if (lane === -1) lane = laneEnds.length;
    laneEnds[lane] = s.to;
    s.lane = lane;
  }
  return { segments: segs, lanes: laneEnds.length };
}

const pct = (cols: number) => `${(cols / 7) * 100}%`;
const md = (k: string) => `${Number(k.slice(5, 7))}/${Number(k.slice(8))}`;
export const periodRange = (p: Period) => `${md(p.startDate)} ~ ${md(p.endDate)}`;
export const periodInk = (tag: Tag | undefined) => (tag ? paletteOf(tag).text : PERIOD_INK);

export function PeriodLines({
  segments,
  tagMap,
  weekIndex,
  onOpen,
}: {
  segments: Segment[];
  tagMap: Map<string, Tag>;
  weekIndex: number;
  onOpen: (id: string) => void;
}) {
  return (
    <div className="pointer-events-none absolute inset-0 z-[1]">
      {segments.map((s) => (
        <PeriodSegment
          key={`${s.period.id}-${weekIndex}`}
          seg={s}
          tag={s.period.tagId ? tagMap.get(s.period.tagId) : undefined}
          onOpen={onOpen}
        />
      ))}
    </div>
  );
}

function PeriodSegment({ seg, tag, onOpen }: { seg: Segment; tag: Tag | undefined; onOpen: (id: string) => void }) {
  const ink = seg.preview ? "#e0789b" : periodInk(tag);
  const top = laneTop(seg.lane);
  const { title } = seg.period;
  const range = periodRange(seg.period);

  // 제목: 막대가 끝나는 칸에서 막대 위, 오른쪽 끝에 맞춰 적는다.
  // 첫 줄은 날짜 숫자와 같은 높이라 숫자 자리(왼쪽 28px)는 비워 둔다
  const labelStyle: CSSProperties =
    seg.lane === 0
      ? { left: `calc(${pct(seg.to)} + 28px)`, width: `calc(${pct(1)} - 32px)` }
      : { left: `calc(${pct(seg.from)} + 4px)`, width: `calc(${pct(seg.to - seg.from + 1)} - 8px)` };

  return (
    <>
      {/* 칸 끝에서 끝까지. 진짜 시작/끝만 둥글게, 다음 줄로 이어지는 쪽은 각지게 */}
      <div
        className="absolute"
        style={{
          left: pct(seg.from),
          width: pct(seg.to - seg.from + 1),
          top: barTop(seg.lane),
          height: BAR_H,
          background: seg.preview ? undefined : ink,
          backgroundImage: seg.preview ? `repeating-linear-gradient(90deg, ${ink} 0 6px, transparent 6px 10px)` : undefined,
          opacity: seg.preview ? 1 : 0.85,
          borderTopLeftRadius: seg.isStart ? BAR_H : 0,
          borderBottomLeftRadius: seg.isStart ? BAR_H : 0,
          borderTopRightRadius: seg.isEnd ? BAR_H : 0,
          borderBottomRightRadius: seg.isEnd ? BAR_H : 0,
        }}
      />
      {seg.labelHere && (
        <div className="absolute flex justify-end" style={{ ...labelStyle, top, height: LABEL_H }}>
          <button
            type="button"
            title={`${title} (${range}) — ${seg.period.projectId ? "눌러서 프로젝트 보기" : "눌러서 수정"}`}
            aria-label={`기간 일정 ${title} ${range}`}
            disabled={seg.preview}
            onPointerDown={(e) => e.stopPropagation()}
            onClick={(e) => {
              e.stopPropagation();
              onOpen(seg.period.id);
            }}
            className="pointer-events-auto max-w-full overflow-hidden text-[11px] leading-3 font-semibold whitespace-nowrap hover:underline"
            style={{ color: ink }}
          >
            <FadeIfCut text={title} />
          </button>
        </div>
      )}
    </>
  );
}

/** 칸에 다 들어가면 그대로, 넘칠 때만 잘리는 끝 글자를 흐리게 한다 */
export function FadeIfCut({ text, className = "block" }: { text: string; className?: string }) {
  const ref = useRef<HTMLSpanElement>(null);
  const [cut, setCut] = useState(false);
  useLayoutEffect(() => {
    const el = ref.current?.parentElement;
    if (!el) return;
    const check = () => setCut(el.scrollWidth > el.clientWidth + 1);
    check();
    if (typeof ResizeObserver === "undefined") return;
    const ro = new ResizeObserver(check);
    ro.observe(el);
    return () => ro.disconnect();
  }, [text]);
  const mask = cut ? "linear-gradient(to right, black calc(100% - 1.2em), transparent)" : undefined;
  return (
    <span ref={ref} className={className} style={{ maskImage: mask, WebkitMaskImage: mask }}>
      {text}
    </span>
  );
}
