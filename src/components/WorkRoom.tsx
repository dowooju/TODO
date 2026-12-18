import { useLayoutEffect, useRef, useState, type MouseEvent as ReactMouseEvent, type PointerEvent as ReactPointerEvent } from "react";
import { changedItems, clampRect, GRID_COLS, gridRows, MAX_SPAN, placeCard, type GridItem, type GridRect } from "../lib/grid";
import { dayLabel, todayKey } from "../lib/dates";
import { cardColors, daysSince, freshness, lastWorkLabel } from "../lib/freshness";
import { PALETTE } from "../lib/tagColors";
import {
  archivedProjects,
  dashboardProjects,
  layoutOf,
  lastWorkDateOf,
  linksOfProject,
  nextTaskOf,
  progressOf,
  notesOfProject,
  tasksOfProject,
  useApp,
} from "../store";
import type { Project } from "../types";
import { Archive } from "./Archive";
import { LinkIcon, linkTitle } from "./LinkIcon";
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
              style={{ ...style, fontSize: cardFontSize(rect, cell) }}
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
              {/* 2x2 이상: 링크 아이콘. 카드 버튼 안에 버튼을 넣을 수 없어 카드 위에 겹쳐 둔다 */}
              {rect.w >= 2 && rect.h >= 2 && !dragging && <CardLinks projectId={p.id} />}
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

/** 카드에 보여줄 링크 아이콘 수 */
const CARD_LINKS = 5;

/** 2x2 이상 카드의 오른쪽 위 링크 아이콘. 누르면 바로 브라우저로 연다 (F-51) */
function CardLinks({ projectId }: { projectId: string }) {
  const { projectLinks, openLink } = useApp();
  const links = linksOfProject(projectLinks, projectId).slice(0, CARD_LINKS);
  if (links.length === 0) return null;
  return (
    <span className="absolute right-[0.85em] top-[0.85em] flex gap-[0.25em]" aria-label="링크">
      {links.map((l) => (
        <button
          key={l.id}
          type="button"
          title={linkTitle(l.name, l.url)}
          aria-label={`${linkTitle(l.name, l.url)} 열기`}
          onClick={() => openLink(l.url)}
          className="rounded-full bg-white/80 p-[0.25em] shadow-sm hover:bg-white"
        >
          <LinkIcon url={l.url} className="h-[1.1em] w-[1.1em]" />
        </button>
      ))}
    </span>
  );
}

function cellStyle(r: GridRect, cell: number) {
  return { left: r.x * cell + GAP, top: r.y * cell + GAP, width: r.w * cell - GAP * 2, height: r.h * cell - GAP * 2 };
}

/** 1x1 카드 글자 크기의 범위 (px). 창이 아주 넓어도 이 이상 커지지 않는다 */
const CARD_FONT_MIN = 13;
const CARD_FONT_MAX = 15;

/**
 * 카드의 글자 크기 (px). 카드 안의 글자·여백은 모두 em 이라 이 값 하나로 함께 커진다.
 * 1x1 은 한 칸 너비의 10% 를 13~15px 안으로 맞춘 값이고, 큰 카드는 조금만 더 키운다:
 * 짧은 변이 한 칸 늘 때마다 12%, 긴 변은 한 칸에 3% (3x3 은 1x1 의 1.24배, 최대 18.6px).
 * 너무 키우면 부담스러워서 "조금 더 눈에 띄는" 정도로만 둔다.
 */
export function cardFontSize(size: GridRect, cell: number): number {
  const short = Math.min(size.w, size.h);
  const long = Math.max(size.w, size.h);
  const base = Math.min(CARD_FONT_MAX, Math.max(CARD_FONT_MIN, cell * 0.1));
  const scale = 1 + 0.12 * (short - 1) + 0.03 * (long - short);
  return Math.round(base * scale * 10) / 10;
}

/** 안 끝난 하위 할 일을 카드에 몇 개까지 보여줄지 ("다음 할 일" 다음부터).
 * 3x3 은 최근 작업 기록 자리가 있어 2개, 기록 없이 세로 3칸인 2x3 은 5개, 나머지는 3개 */
const moreTasksFor = (size: GridRect) => (size.h === 3 ? (size.w === 3 ? 2 : 5) : 3);

/**
 * 프로젝트 카드. 크기에 따라 보여주는 내용이 늘어난다 (④ 업무 방).
 * - 1x1: [태그], 이름, 마지막 작업 날짜
 * - 한 줄 높이(2x1, 3x1)는 세로가 좁아 [태그] 이름, 다음 할 일, 진행률·날짜를 한 줄씩만 쓴다
 * - 가로나 세로 2칸 이상: + 다음 할 일, 진행률, 마감일
 * - 2x2 이상: + 한 줄 목표, 안 끝난 하위 할 일 몇 개, 링크 아이콘
 * - 3x3: + 가장 최근 작업 기록
 * 카드 색은 태그 색이고, 마지막 작업 날짜가 오래될수록 연해진다 (F-48). 태그가 없으면 회색.
 * 글자 크기는 바깥 li 의 font-size(cardFontSize)를 따른다.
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
  const { tags, projectTasks, projectNotes, projectLinks, openProject } = useApp();
  const tag = tags.find((t) => t.id === project.tagId);
  const tasks = tasksOfProject(projectTasks, project.id);
  const next = nextTaskOf(tasks);
  const palette = tag ? PALETTE[tag.color] ?? PALETTE.gray : PALETTE.gray;
  const today = todayKey();
  const lastWork = lastWorkDateOf(project, projectNotes);
  const colors = cardColors(palette, freshness(daysSince(lastWork, today)));
  const showNext = size.w >= 2 || size.h >= 2;
  const showMore = size.w >= 2 && size.h >= 2;
  /** 한 줄 높이(2x1, 3x1): 세로가 좁아 줄마다 한 줄씩만 쓴다 */
  const flat = size.h === 1 && size.w >= 2;
  /** 가로 한 칸(1x2, 1x3): 마지막 작업 날짜와 마감일을 한 줄에 못 넣어 두 줄로 쓴다 */
  const narrow = size.w === 1;
  // 오른쪽 위 링크 아이콘(CardLinks)에 글자가 가리지 않게 비워 둘 너비
  const linkRoom = showMore ? `${Math.min(linksOfProject(projectLinks, project.id).length, CARD_LINKS) * 1.85}em` : 0;
  const latestNote = size.w === 3 && size.h === 3 ? notesOfProject(projectNotes, project.id)[0] : undefined;
  const more = showMore ? tasks.filter((t) => !t.done && t !== next).slice(0, moreTasksFor(size)) : [];
  const { done, total } = progressOf(tasks);
  const nextTitle = next ? next.title : <span className="font-normal text-gray-400">다음 할 일을 정해보세요</span>;
  const lastWorkText = (
    <span className="truncate" title="마지막 작업 날짜">
      {lastWorkLabel(lastWork, today)}
    </span>
  );
  const progress = total > 0 && (
    <span className="flex min-w-0 flex-1 items-center gap-[0.5em]">
      <span
        role="progressbar"
        aria-label="진행률"
        aria-valuenow={Math.round((done / total) * 100)}
        aria-valuemin={0}
        aria-valuemax={100}
        className="h-[0.4em] min-w-0 flex-1 overflow-hidden rounded-full bg-black/10"
      >
        <span className="block h-full rounded-full bg-[#e0789b]" style={{ width: `${(done / total) * 100}%` }} />
      </span>
      <span className="shrink-0">
        {done}/{total}
      </span>
    </span>
  );
  const badges = (
    <>
      {project.status === "paused" && (
        <span className="shrink-0 rounded-full bg-white/80 px-[0.55em] py-[0.1em] text-[0.78em] font-semibold text-gray-500">
          보류
        </span>
      )}
      {tag && (
        <span className="shrink-0 text-[0.85em] font-bold" style={{ color: palette.text }}>
          [{tag.name}]
        </span>
      )}
    </>
  );
  const small = "text-[0.85em] text-gray-500";

  return (
    <button
      type="button"
      aria-label={`${project.name} 열기`}
      onPointerDown={onPointerDown}
      onClickCapture={onClickCapture}
      onClick={() => openProject(project.id)}
      className={`flex h-full w-full touch-none flex-col overflow-hidden rounded-xl border text-left leading-snug transition-shadow ${
        flat ? "px-[0.85em] py-[0.7em]" : "p-[0.85em]"
      } ${dragging ? "cursor-grabbing shadow-lg" : "shadow-sm hover:shadow-md"}`}
      style={{ background: colors.bg, borderColor: colors.border }}
    >
      {flat ? (
        // 한 줄 높이: [태그] 이름 / 다음 할 일 / 진행률·날짜, 모두 한 줄씩
        <span className="flex min-w-0 shrink-0 items-center gap-[0.4em]">
          {badges}
          <span className="truncate text-[1.07em] font-bold text-gray-800">{project.name}</span>
        </span>
      ) : (
        <>
          {(tag || project.status === "paused") && (
            <span
              className="flex min-w-0 shrink-0 flex-wrap items-center gap-x-[0.4em] gap-y-[0.15em]"
              style={{ paddingRight: linkRoom }}
            >
              {badges}
            </span>
          )}
          <span
            className={`mt-[0.15em] shrink-0 text-[1.07em] font-bold text-gray-800 ${
              showNext && !narrow ? "line-clamp-1" : "line-clamp-2"
            }`}
            style={{ paddingRight: linkRoom }}
          >
            {project.name}
          </span>
        </>
      )}
      {showMore && project.goal && <span className={`mt-[0.15em] line-clamp-1 shrink-0 ${small}`}>{project.goal}</span>}

      {showNext &&
        (flat ? (
          <span className="mt-[0.3em] flex min-w-0 shrink-0 items-baseline gap-[0.4em]">
            <span className="shrink-0 text-[0.78em] font-semibold text-gray-500">다음</span>
            <span className="truncate font-semibold text-gray-800">{nextTitle}</span>
          </span>
        ) : (
          <>
            <span className="mt-[0.6em] shrink-0 text-[0.78em] font-semibold text-gray-500">다음 할 일</span>
            <span className="line-clamp-2 shrink-0 text-[1.07em] font-semibold text-gray-800">{nextTitle}</span>
          </>
        ))}
      {more.length > 0 && (
        // 자리가 모자라면 줄 중간에서 자르지 않고, 들어가는 줄까지만 보인다
        // (세로 방향 flex-wrap: 넘치는 줄은 옆 열로 넘어가 overflow 로 가려진다)
        <ul
          className="mt-[0.4em] flex min-h-0 shrink flex-col flex-wrap gap-y-[0.15em] overflow-hidden"
          aria-label={`${project.name} 남은 할 일`}
        >
          {/* 높이 0 인 첫 줄: flex-wrap 은 첫 항목을 늘 남기므로, 진짜 첫 줄도 안 들어가면 숨겨지게 한다 */}
          <li aria-hidden className="-mb-[0.15em] h-0 w-full" />
          {more.map((t) => (
            <li key={t.id} className="flex w-full items-baseline gap-[0.4em] text-[0.85em] text-gray-600">
              <span className="shrink-0 text-gray-400">·</span>
              <span className="truncate">{t.title}</span>
            </li>
          ))}
        </ul>
      )}

      {latestNote && (
        <span className="mt-[0.6em] shrink-0 rounded-lg bg-white/60 px-[0.7em] py-[0.45em]" title="가장 최근 작업 기록">
          <span className="block text-[0.78em] font-semibold text-gray-500">최근 작업 기록 · {dayLabel(latestNote.date)}</span>
          <span className="line-clamp-2 whitespace-pre-line text-[0.85em] text-gray-700">{latestNote.body}</span>
        </span>
      )}

      <span className="min-h-0 flex-1" />
      {flat ? (
        // 진행률 막대와 날짜를 한 줄에
        <span className={`flex shrink-0 items-center gap-[0.6em] pr-[0.9em] ${small}`}>
          {progress || <span className="flex-1" />}
          {lastWorkText}
          {size.w === 3 && project.deadline && <span className="shrink-0">마감 {project.deadline}</span>}
        </span>
      ) : (
        <>
          {showNext && progress && <span className={`flex shrink-0 ${small}`}>{progress}</span>}
          {narrow && showNext && project.deadline && <span className={`mt-[0.15em] shrink-0 ${small}`}>마감 {project.deadline}</span>}
          <span className={`mt-[0.15em] flex shrink-0 items-baseline justify-between gap-[0.6em] pr-[0.9em] ${small}`}>
            {lastWorkText}
            {!narrow && showNext && project.deadline && <span className="shrink-0">마감 {project.deadline}</span>}
          </span>
        </>
      )}
    </button>
  );
}
