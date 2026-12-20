import { useLayoutEffect, useRef, useState, type MouseEvent as ReactMouseEvent, type PointerEvent as ReactPointerEvent } from "react";
import { changedItems, clampRect, GRID_COLS, gridRows, MAX_SPAN, placeCard, type GridItem, type GridRect } from "../lib/grid";
import { todayKey } from "../lib/dates";
import { cardColors, daysSince, freshness, lastWorkLabel } from "../lib/freshness";
import { PALETTE } from "../lib/tagColors";
import {
  archivedProjects,
  dashboardProjects,
  layoutOf,
  lastWorkDateOf,
  nextTaskOf,
  progressOf,
  tasksOfProject,
  useApp,
} from "../store";
import type { Project } from "../types";
import { Archive } from "./Archive";
import { ProjectDetail } from "./ProjectDetail";

/** ④ 업무 방 — 프로젝트 대시보드 */
export function WorkRoom() {
  const { projects: all, openProjectId, archiveOpen, openProjectForm, openArchive } = useApp();
  if (openProjectId) return <ProjectDetail projectId={openProjectId} />;
  if (archiveOpen) return <Archive />;
  const projects = dashboardProjects(all);
  const archivedCount = archivedProjects(all).length;

  return (
    <section aria-label="업무 방" className="flex h-full flex-col">
      <div className="mb-3 flex items-center justify-end gap-2">
        <button
          type="button"
          onClick={() => openArchive(true)}
          className="rounded-full border border-brand-300 bg-white px-4 py-1.5 text-sm font-semibold text-brand-500 hover:bg-brand-50"
        >
          보관함{archivedCount > 0 && ` ${archivedCount}`}
        </button>
        <button
          type="button"
          onClick={() => openProjectForm({ mode: "create" })}
          className="rounded-full bg-brand-400 px-4 py-1.5 text-sm font-semibold text-white hover:bg-brand-500"
        >
          + 프로젝트 추가
        </button>
      </div>

      {projects.length === 0 ? (
        <div className="flex flex-1 flex-col items-center justify-center text-center text-sm leading-6 text-gray-400">
          진행 중인 프로젝트를 여기에 모아 둬요.
          <br />
          "+ 프로젝트 추가"로 첫 프로젝트를 만들어 보세요!
        </div>
      ) : (
        <Dashboard projects={projects} />
      )}
    </section>
  );
}

/** 끌기로 보지 않는 움직임 (px). 이보다 적게 움직이고 떼면 "살짝 누르기"로 상세를 연다 (F-59) */
const DRAG_THRESHOLD = 5;
/** 끄는 중 포인터가 이만큼 위·아래 가장자리에 가까우면 저절로 스크롤한다 (px) */
const AUTO_SCROLL_EDGE = 40;
/** 칸 안쪽 여백 = 카드 사이 간격의 절반 (px) */
const GAP = 6;
/** jsdom 처럼 너비를 잴 수 없을 때 쓰는 너비 */
const FALLBACK_WIDTH = 840;

interface Drag {
  id: string;
  mode: "move" | "resize";
  pointerId: number;
  startX: number;
  startY: number;
  startScroll: number;
  orig: GridRect;
  moved: boolean;
  /** 끄는 동안의 원래 배치 (밀어내기는 언제나 여기서부터 계산) */
  base: GridItem[];
}

/**
 * 가로 6칸 고정 격자 (F-57~F-62). 칸 크기 = 너비 ÷ 6 인 정사각형이라
 * 창 크기를 바꿔도 카드의 위치와 크기(칸 수)는 그대로다.
 */
function Dashboard({ projects }: { projects: Project[] }) {
  const setProjectLayout = useApp((s) => s.setProjectLayout);
  const scrollRef = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(0);
  const drag = useRef<Drag | null>(null);
  /** 끄는 중 보여줄 배치 (놓기 전 미리보기) */
  const [preview, setPreview] = useState<GridItem[] | null>(null);
  /** 끄는 중인 카드의 실제 픽셀 위치 (포인터를 그대로 따라간다) */
  const [ghost, setGhost] = useState<{ id: string; left: number; top: number; width: number; height: number } | null>(null);
  /** 방금 끌기가 끝났으면 뒤따라오는 click 은 상세를 열지 않는다 */
  const justDragged = useRef(false);

  useLayoutEffect(() => {
    const el = scrollRef.current;
    if (!el) return;
    const measure = () => setWidth(el.clientWidth);
    measure();
    if (typeof ResizeObserver === "undefined") return;
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const cell = (width || FALLBACK_WIDTH) / GRID_COLS;
  const layout = layoutOf(projects);
  const shown = preview ?? layout;
  const rectOf = new Map(shown.map((it) => [it.id, it]));
  const rows = gridRows(shown);

  const begin = (e: ReactPointerEvent, project: Project, mode: Drag["mode"]) => {
    if (e.button !== 0) return;
    // 지난 끌기 뒤에 click 이 오지 않았을 수도 있으니 (카드 밖에서 뗀 경우) 여기서 풀어 둔다
    justDragged.current = false;
    const orig = rectOf.get(project.id);
    if (!orig) return;
    (e.currentTarget as Element).setPointerCapture?.(e.pointerId);
    drag.current = {
      id: project.id,
      mode,
      pointerId: e.pointerId,
      startX: e.clientX,
      startY: e.clientY,
      startScroll: scrollRef.current?.scrollTop ?? 0,
      orig,
      moved: false,
      base: layout,
    };
    if (mode === "resize") e.stopPropagation();
  };

  const move = (e: ReactPointerEvent) => {
    const d = drag.current;
    if (!d || e.pointerId !== d.pointerId) return;
    const scroller = scrollRef.current;
    const dx = e.clientX - d.startX;
    const dy = e.clientY - d.startY + ((scroller?.scrollTop ?? 0) - d.startScroll);
    if (!d.moved && Math.hypot(dx, dy) < DRAG_THRESHOLD) return;
    d.moved = true;

    const { orig } = d;
    let to: GridRect;
    let px: { left: number; top: number; width: number; height: number };
    if (d.mode === "move") {
      to = { ...orig, x: orig.x + dx / cell, y: orig.y + dy / cell };
      px = { left: orig.x * cell + dx, top: orig.y * cell + dy, width: orig.w * cell, height: orig.h * cell };
    } else {
      // 크기 바꾸기: 왼쪽 위 모서리는 그대로, 오른쪽 끝을 넘지 않게
      const w = Math.min(GRID_COLS - orig.x, Math.max(1, Math.min(MAX_SPAN, orig.w + dx / cell)));
      const h = Math.max(1, Math.min(MAX_SPAN, orig.h + dy / cell));
      to = { ...orig, w, h };
      px = { left: orig.x * cell, top: orig.y * cell, width: w * cell, height: h * cell };
    }
    setPreview(placeCard(d.base, d.id, clampRect(to)));
    setGhost({ id: d.id, ...px });

    // 위·아래 가장자리 가까이 끌면 저절로 스크롤
    if (scroller) {
      const box = scroller.getBoundingClientRect();
      if (e.clientY > box.bottom - AUTO_SCROLL_EDGE) scroller.scrollTop += 12;
      else if (e.clientY < box.top + AUTO_SCROLL_EDGE) scroller.scrollTop -= 12;
    }
  };

  const end = (e: ReactPointerEvent, cancel = false) => {
    const d = drag.current;
    if (!d || e.pointerId !== d.pointerId) return;
    drag.current = null;
    if (d.moved) {
      justDragged.current = true;
      if (!cancel && preview) void setProjectLayout(changedItems(d.base, preview));
    }
    setPreview(null);
    setGhost(null);
  };

  return (
    <div ref={scrollRef} className="min-h-0 flex-1 overflow-y-auto [scrollbar-gutter:stable]">
      <ul
        aria-label="프로젝트 목록"
        className="relative select-none"
        style={{ height: rows * cell }}
        onPointerMove={move}
        onPointerUp={(e) => end(e)}
        onPointerCancel={(e) => end(e, true)}
      >
        {/* 끄는 중: 카드가 놓일 자리 */}
        {ghost && rectOf.get(ghost.id) && (
          <li
            aria-hidden
            className="pointer-events-none absolute rounded-xl border-2 border-dashed border-brand-300 bg-brand-50/60"
            style={cellStyle(rectOf.get(ghost.id)!, cell)}
          />
        )}
        {projects.map((p) => {
          const rect = rectOf.get(p.id)!;
          const dragging = ghost?.id === p.id;
          const style = dragging
            ? { left: ghost.left + GAP, top: ghost.top + GAP, width: ghost.width - GAP * 2, height: ghost.height - GAP * 2 }
            : cellStyle(rect, cell);
          return (
            <li
              key={p.id}
              className={`absolute ${dragging ? "z-20 cursor-grabbing" : "z-10 transition-[left,top,width,height] duration-150"}`}
              style={style}
            >
              <ProjectCard
                project={p}
                size={rect}
                dragging={dragging}
                onPointerDown={(e) => begin(e, p, "move")}
                onClickCapture={(e) => {
                  if (justDragged.current) {
                    justDragged.current = false;
                    e.preventDefault();
                    e.stopPropagation();
                  }
                }}
              />
              {/* 오른쪽 아래 손잡이를 끌어 크기를 바꾼다 (F-59) */}
              <span
                aria-hidden
                title="끌어서 크기 바꾸기"
                onPointerDown={(e) => begin(e, p, "resize")}
                className="absolute bottom-0 right-0 flex h-5 w-5 cursor-nwse-resize items-end justify-end p-1 text-gray-400/80 hover:text-gray-600"
              >
                <svg viewBox="0 0 8 8" className="h-2.5 w-2.5" fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round">
                  <path d="M7 2 L2 7 M7 5 L5 7" />
                </svg>
              </span>
            </li>
          );
        })}
      </ul>
    </div>
  );
}

function cellStyle(r: GridRect, cell: number) {
  return { left: r.x * cell + GAP, top: r.y * cell + GAP, width: r.w * cell - GAP * 2, height: r.h * cell - GAP * 2 };
}

/** 카드 크기별 제목·날짜 숫자 글자 크기 (px). 그 밖의 작은 글자(태그, "일 전")는 12px 그대로 */
export function cardType(size: { w: number; h: number }): { title: number; stamp: number } {
  const key = `${size.w}x${size.h}`;
  const table: Record<string, { title: number; stamp: number }> = {
    "1x1": { title: 15, stamp: 15 },
    "2x1": { title: 18, stamp: 24 },
    "3x1": { title: 20, stamp: 26 },
    "1x2": { title: 18, stamp: 26 },
    "1x3": { title: 18, stamp: 28 },
    "2x2": { title: 22, stamp: 30 },
    "3x2": { title: 24, stamp: 32 },
    "2x3": { title: 24, stamp: 32 },
    "3x3": { title: 30, stamp: 44 },
  };
  return table[key] ?? table["1x1"];
}

/** "3일 전" → { num: "3", unit: "일 전" }, "오늘" → { num: "오늘", unit: "" } */
function splitLabel(label: string): { num: string; unit: string } {
  const m = label.match(/^(\d+)(.*)$/);
  return m ? { num: m[1], unit: m[2].trim() } : { num: label, unit: "" };
}

/**
 * 프로젝트 카드 (④ 업무 방). "이 일을 하고 있다"를 떠올리게 하는 게 목적이라 글자를 줄이고 제목을 크게 쓴다.
 * - 모든 크기: 태그 이름, 제목, 오른쪽 아래 마지막 작업 날짜 도장 (숫자를 크게). 1x1 은 태그 이름 없이 "1일" 처럼 짧게
 * - 3x2, 2x3: + 날짜 도장 옆에 얇은 진행률 막대
 * - 3x3: + 날짜 도장 옆에 다음 할 일 한 줄과 진행률 막대 (둘을 합친 높이가 날짜 도장과 같다)
 * - 한 줄 높이(2x1, 3x1)는 제목 왼쪽, 날짜 도장 오른쪽
 * 카드 색은 태그 색이고, 마지막 작업 날짜가 오래될수록 연해진다 (F-48). 태그가 없으면 회색.
 * 제목은 띄어쓰기에서만 줄을 바꾼다 (한 단어가 카드보다 길 때만 단어 중간에서 끊는다).
 */
function ProjectCard({
  project,
  size,
  dragging,
  onPointerDown,
  onClickCapture,
}: {
  project: Project;
  size: GridRect;
  dragging: boolean;
  onPointerDown: (e: ReactPointerEvent) => void;
  onClickCapture: (e: ReactMouseEvent) => void;
}) {
  const { tags, projectTasks, projectNotes, openProject } = useApp();
  const tag = tags.find((t) => t.id === project.tagId);
  const tasks = tasksOfProject(projectTasks, project.id);
  const palette = tag ? PALETTE[tag.color] ?? PALETTE.gray : PALETTE.gray;
  const today = todayKey();
  const lastWork = lastWorkDateOf(project, projectNotes);
  const colors = cardColors(palette, freshness(daysSince(lastWork, today)));
  const type = cardType(size);
  const label = lastWorkLabel(lastWork, today);
  const { num, unit } = splitLabel(label);
  const tiny = size.w === 1 && size.h === 1;
  const flat = size.h === 1 && size.w >= 2;
  const big = size.w === 3 && size.h === 3;
  const showProgress = big || (size.w >= 2 && size.h >= 2 && size.w !== size.h);
  const { done, total } = progressOf(tasks);
  const next = big ? nextTaskOf(tasks) : undefined;
  const accent = tag ? palette.text : "#6b7280";

  const stamp = tiny ? (
    // 1x1 은 자리가 없어 "1일", "2달" 처럼 한 줄로
    <span className="shrink-0 self-end font-semibold leading-none" style={{ color: accent, fontSize: type.stamp }} title="마지막 작업 날짜">
      {num}
      {unit.replace(" 전", "")}
    </span>
  ) : (
    <span className="mr-1 flex shrink-0 flex-col items-end leading-none" style={{ color: accent }} title="마지막 작업 날짜">
      <span className="font-bold" style={{ fontSize: type.stamp }}>
        {num}
      </span>
      {unit && <span className="mt-0.5 text-xs font-semibold">{unit}</span>}
    </span>
  );
  const progress = total > 0 && (
    <span
      role="progressbar"
      aria-label="진행률"
      aria-valuenow={Math.round((done / total) * 100)}
      aria-valuemin={0}
      aria-valuemax={100}
      title={`진행률 ${done}/${total}`}
      className="block h-1.5 w-full overflow-hidden rounded-full bg-black/10"
    >
      <span className="block h-full rounded-full" style={{ width: `${(done / total) * 100}%`, background: accent }} />
    </span>
  );
  const head = (tag || project.status === "paused") && (
    <span className="flex shrink-0 items-center gap-1.5 text-xs font-semibold">
      {tag && <span style={{ color: accent }}>{tag.name}</span>}
      {project.status === "paused" && <span className="rounded-full bg-white/80 px-1.5 py-px text-[11px] text-gray-500">보류</span>}
    </span>
  );
  const title = (
    <span
      className={`font-bold leading-tight text-gray-800 [overflow-wrap:anywhere] [word-break:keep-all] ${
        flat || tiny ? "line-clamp-2" : "line-clamp-3"
      }`}
      style={{ fontSize: type.title }}
    >
      {project.name}
    </span>
  );

  return (
    <button
      type="button"
      aria-label={`${project.name} 열기`}
      onPointerDown={onPointerDown}
      onClickCapture={onClickCapture}
      onClick={() => openProject(project.id)}
      className={`flex h-full w-full touch-none overflow-hidden rounded-xl border text-left transition-shadow ${
        tiny ? "p-2.5" : big ? "p-4" : "p-3.5"
      } ${flat ? "flex-row items-center gap-3" : "flex-col"} ${dragging ? "cursor-grabbing shadow-lg" : "shadow-sm hover:shadow-md"}`}
      style={{ background: colors.bg, borderColor: colors.border }}
    >
      {flat ? (
        <>
          <span className="flex min-w-0 flex-1 flex-col gap-0.5">
            {head}
            {title}
          </span>
          {stamp}
        </>
      ) : (
        <>
          {/* 1x1 은 태그 이름 없이 (카드 색이 태그 색), 보류 표시만 */}
          {tiny ? project.status === "paused" && <span className="mb-0.5 text-[11px] font-semibold text-gray-500">보류</span> : head}
          <span className={tiny ? "" : "mt-1"}>{title}</span>
          <span className="min-h-0 flex-1" />
          <span className="flex shrink-0 items-stretch gap-4">
            {showProgress && (
              // 3x3: 다음 할 일(위)과 진행률(아래)을 날짜 도장 높이에 맞춰 위아래로 벌린다
              <span className={`flex min-w-0 flex-1 flex-col ${big ? "justify-between" : "justify-end pb-1"}`}>
                {big && (
                  <span className="truncate text-base font-semibold text-gray-700" title="다음 할 일">
                    {next ? `→ ${next.title}` : <span className="font-normal text-gray-400">다음 할 일을 정해보세요</span>}
                  </span>
                )}
                {progress || <span />}
              </span>
            )}
            {!showProgress && <span className="flex-1" />}
            {stamp}
          </span>
        </>
      )}
    </button>
  );
}
