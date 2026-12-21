import { create } from "zustand";
import { startOfMonth } from "date-fns";
import { api } from "./api";
import { fromKey, todayKey } from "./lib/dates";
import { localDateKey } from "./lib/freshness";
import type { GridItem } from "./lib/grid";
import type {
  GoogleEvent,
  GoogleStatus,
  Period,
  PeriodInput,
  Project,
  ProjectInput,
  ProjectLink,
  ProjectNote,
  ProjectStatus,
  ProjectTask,
  Settings,
  Tag,
  TagInput,
  Task,
  TaskInput,
} from "./types";

/** 할 일 추가/수정 폼 상태 */
export type FormState = { mode: "create"; date: string | null } | { mode: "edit"; taskId: string } | null;

/** 기간 일정 추가/수정 창 상태 */
/** 프로젝트 추가/수정 창 상태 */
export type ProjectFormState = { mode: "create" } | { mode: "edit"; projectId: string } | null;

export type PeriodFormState =
  | { mode: "create"; startDate: string; endDate: string }
  | { mode: "edit"; periodId: string }
  | null;

interface AppState {
  // ── 데이터 (Rust 가 원본, 여기는 화면용 사본) ──
  tasks: Task[];
  tags: Tag[];
  /** 구글 캘린더 일정 (표시용) */
  googleEvents: GoogleEvent[];
  /** 기간 일정 */
  periods: Period[];
  /** 날짜별 체크리스트 순서 (할 일 + 구글 일정) */
  dayOrders: Record<string, string[]>;
  /** 업무 방 프로젝트 */
  projects: Project[];
  /** 모든 프로젝트의 하위 할 일 (프로젝트별 순서대로) */
  projectTasks: ProjectTask[];
  /** 모든 프로젝트의 작업 기록 (최신이 위) */
  projectNotes: ProjectNote[];
  /** 모든 프로젝트의 링크 (프로젝트별 순서대로) */
  projectLinks: ProjectLink[];
  settings: Settings;
  loaded: boolean;
  error: string | null;
  /** 잠깐 보여주는 안내 (복사했어요 등) */
  notice: string | null;
  /** 내 달력의 "업무 방 할 일" 패널에서 펼쳐 둔 프로젝트 (F-42a) */
  panelProjectId: string | null;

  // ── 화면 상태 ──
  /** 상단 탭: 내 달력 / 업무 방 (F-32) / 시간표 */
  tab: "calendar" | "work" | "timetable";
  /** 업무 방에서 열어 둔 프로젝트 상세. null 이면 대시보드 */
  openProjectId: string | null;
  /** 업무 방에서 보관함(완료한 프로젝트)을 보고 있는지 */
  archiveOpen: boolean;
  view: "month" | "week";
  /** 월간 달력에 보이는 달 (1일) */
  month: Date;
  /** 주간 화면에서 선택한 날짜 YYYY-MM-DD */
  selectedDate: string;
  /** 오른쪽 상세 패널에 열린 할 일 */
  detailId: string | null;
  /** 태그 필터 (F-18) */
  tagFilter: string | null;
  form: FormState;
  periodForm: PeriodFormState;
  projectForm: ProjectFormState;

  /** 구글 연동 상태. null 이면 아직 확인 전 */
  google: GoogleStatus | null;
  /** 클라이언트 ID 가 없는 개발 빌드에서 로그인을 건너뛰었는지 */
  googleSkipped: boolean;
  loadGoogle: () => Promise<void>;
  skipGoogle: () => void;

  load: () => Promise<void>;
  showError: (e: unknown) => void;
  clearError: () => void;
  showNotice: (text: string | null) => void;

  openMonth: (month?: Date) => void;
  /** "내 달력" 탭을 눌렀을 때 (F-32a) */
  pressCalendarTab: () => void;
  openWork: () => void;
  openTimetable: () => void;
  openProject: (id: string | null) => void;
  openArchive: (open: boolean) => void;
  openDay: (dateKey: string) => void;
  openDetail: (id: string | null) => void;
  setTagFilter: (tagId: string | null) => void;
  openForm: (form: FormState) => void;
  openPeriodForm: (form: PeriodFormState) => void;
  /** 기간 일정을 누를 때: 마감 주간이면 그 프로젝트로, 아니면 수정 창 (F-54) */
  openPeriod: (id: string) => void;
  openProjectForm: (form: ProjectFormState) => void;

  createTask: (input: TaskInput) => Promise<void>;
  updateTask: (id: string, input: TaskInput) => Promise<void>;
  toggleDone: (id: string) => Promise<void>;
  moveTask: (id: string, date: string | null) => Promise<void>;
  deleteTask: (id: string) => Promise<void>;
  /** 같은 묶음 안의 새 순서 */
  reorderTasks: (ids: string[]) => Promise<void>;
  /** 그날 체크리스트(할 일 + 구글 일정)의 새 순서 */
  setDayOrder: (date: string, ids: string[]) => Promise<void>;
  createPeriod: (input: PeriodInput) => Promise<void>;
  updatePeriod: (id: string, input: PeriodInput) => Promise<void>;
  deletePeriod: (id: string) => Promise<void>;
  saveSettings: (s: Settings) => Promise<void>;

  createProject: (input: ProjectInput) => Promise<void>;
  updateProject: (id: string, input: ProjectInput) => Promise<void>;
  setProjectMemo: (id: string, memo: string) => Promise<void>;
  setProjectStatus: (id: string, status: ProjectStatus) => Promise<void>;
  /** 대시보드에서 옮기거나 크기를 바꾼 카드들의 새 자리 */
  setProjectLayout: (items: GridItem[]) => Promise<void>;
  deleteProject: (id: string) => Promise<void>;
  createProjectTask: (projectId: string, title: string) => Promise<void>;
  renameProjectTask: (id: string, title: string) => Promise<void>;
  toggleProjectTask: (id: string) => Promise<void>;
  deleteProjectTask: (id: string) => Promise<void>;
  /** 한 프로젝트 안의 새 순서 */
  reorderProjectTasks: (ids: string[]) => Promise<void>;
  /** "업무 방 할 일" 패널에서 프로젝트를 펼치거나 접는다 */
  togglePanelProject: (id: string) => void;
  /** 하위 할 일을 그 날짜의 할 일로 복사한다 (F-42, 달력으로 끌어다 놓기) */
  copyProjectTaskTo: (id: string, date: string) => Promise<void>;
  createProjectNote: (projectId: string, date: string, body: string) => Promise<void>;
  updateProjectNote: (id: string, date: string, body: string) => Promise<void>;
  deleteProjectNote: (id: string) => Promise<void>;
  createProjectLink: (projectId: string, name: string, url: string) => Promise<void>;
  updateProjectLink: (id: string, name: string, url: string) => Promise<void>;
  deleteProjectLink: (id: string) => Promise<void>;
  /** 한 프로젝트 안의 새 순서 */
  reorderProjectLinks: (ids: string[]) => Promise<void>;
  openLink: (url: string) => Promise<void>;

  createTag: (input: TagInput) => Promise<void>;
  updateTag: (id: string, input: TagInput) => Promise<void>;
  deleteTag: (id: string) => Promise<void>;
  reorderTags: (ids: string[]) => Promise<void>;
}

export const useApp = create<AppState>((set, get) => {
  /** 백엔드 호출 후 목록을 다시 불러온다. 실패하면 오류 토스트를 띄운다. */
  const mutate = async (fn: () => Promise<unknown>) => {
    try {
      await fn();
    } catch (e) {
      get().showError(e);
    }
    await get().load();
  };

  return {
    tasks: [],
    tags: [],
    googleEvents: [],
    periods: [],
    dayOrders: {},
    projects: [],
    projectTasks: [],
    projectNotes: [],
    projectLinks: [],
    settings: { notificationsEnabled: true },
    loaded: false,
    error: null,
    notice: null,
    panelProjectId: null,

    tab: "calendar",
    openProjectId: null,
    archiveOpen: false,
    view: "month",
    month: startOfMonth(new Date()),
    selectedDate: todayKey(),
    detailId: null,
    tagFilter: null,
    form: null,
    periodForm: null,
    projectForm: null,

    google: null,
    googleSkipped: globalThis.localStorage?.getItem("google-skip") === "1",
    loadGoogle: async () => {
      try {
        set({ google: await api.googleStatus() });
      } catch (e) {
        get().showError(e);
        set({ google: { configured: false, loggedIn: false, account: null } });
      }
    },
    skipGoogle: () => {
      globalThis.localStorage?.setItem("google-skip", "1");
      set({ googleSkipped: true });
    },

    load: async () => {
      try {
        const [tasks, tags, settings, googleEvents, periods, dayOrderList, projects, projectTasks, projectNotes, projectLinks] = await Promise.all([
          api.listTasks(),
          api.listTags(),
          api.getSettings(),
          api.listGoogleEvents(),
          api.listPeriods(),
          api.listDayOrders(),
          api.listProjects(),
          api.listProjectTasks(),
          api.listProjectNotes(),
          api.listProjectLinks(),
        ]);
        const { detailId, tagFilter, openProjectId } = get();
        set({
          tasks,
          tags,
          settings,
          googleEvents,
          periods,
          projects,
          projectTasks,
          projectNotes,
          projectLinks,
          dayOrders: Object.fromEntries(dayOrderList.map((o) => [o.date, o.ids])),
          loaded: true,
          // 지워진 항목/태그를 가리키고 있으면 닫는다 (예: 구글 캘린더에서 삭제됨)
          detailId: detailId && tasks.some((t) => t.id === detailId) ? detailId : null,
          tagFilter: tagFilter && tags.some((t) => t.id === tagFilter) ? tagFilter : null,
          openProjectId: openProjectId && projects.some((p) => p.id === openProjectId) ? openProjectId : null,
        });
      } catch (e) {
        get().showError(e);
      }
    },
    showError: (e) => set({ error: typeof e === "string" ? e : e instanceof Error ? e.message : String(e) }),
    clearError: () => set({ error: null }),
    showNotice: (notice) => set({ notice }),

    openMonth: (month) =>
      set((s) => ({ view: "month", month: month ?? startOfMonth(fromKey(s.selectedDate)), detailId: null })),
    pressCalendarTab: () =>
      set((s) => {
        // 주간 화면 → 보던 주의 달. 월간 화면에서 한 번 더, 또는 업무 방에서 → 오늘이 있는 달 (초기 화면)
        if (s.tab === "calendar" && s.view === "week") {
          return { view: "month", month: startOfMonth(fromKey(s.selectedDate)), detailId: null };
        }
        return { tab: "calendar", view: "month", month: startOfMonth(new Date()), selectedDate: todayKey(), detailId: null };
      }),
    // 업무 방 탭을 누르면 언제나 대시보드부터 보여준다
    openWork: () => set({ tab: "work", openProjectId: null, archiveOpen: false, detailId: null }),
    openTimetable: () => set({ tab: "timetable", detailId: null }),
    // 보관함에서 연 프로젝트는 닫으면 보관함으로 돌아간다
    openProject: (id) => set({ tab: "work", openProjectId: id }),
    openArchive: (archiveOpen) => set({ tab: "work", archiveOpen, openProjectId: null }),
    openDay: (dateKey) =>
      set((s) => ({
        tab: "calendar",
        view: "week",
        selectedDate: dateKey,
        // 다른 날짜로 가면 상세는 닫는다
        detailId: s.selectedDate === dateKey ? s.detailId : null,
      })),
    openDetail: (id) => set({ detailId: id }),
    setTagFilter: (tagId) => set({ tagFilter: tagId }),
    openForm: (form) => set({ form }),
    openPeriodForm: (periodForm) => set({ periodForm }),
    openPeriod: (id) => {
      const period = get().periods.find((p) => p.id === id);
      if (period?.projectId) get().openProject(period.projectId);
      else set({ periodForm: { mode: "edit", periodId: id } });
    },
    openProjectForm: (projectForm) => set({ projectForm }),

    createTask: (input) => mutate(() => api.createTask(input)),
    updateTask: (id, input) => mutate(() => api.updateTask(id, input)),
    toggleDone: (id) => {
      const task = get().tasks.find((t) => t.id === id);
      if (!task) return Promise.resolve();
      // 체크박스가 바로 반응하도록 먼저 화면을 바꾼다
      set((s) => ({ tasks: s.tasks.map((t) => (t.id === id ? { ...t, done: !t.done } : t)) }));
      return mutate(() => api.setTaskDone(id, !task.done));
    },
    moveTask: (id, date) => {
      set((s) => ({
        tasks: s.tasks.map((t) => (t.id === id ? { ...t, date, dueTime: date ? t.dueTime : null } : t)),
      }));
      return mutate(() => api.setTaskDate(id, date));
    },
    deleteTask: (id) => {
      set((s) => ({ detailId: s.detailId === id ? null : s.detailId }));
      return mutate(() => api.deleteTask(id));
    },
    reorderTasks: (ids) => {
      // 끌어 놓자마자 순서가 바뀌어 보이도록 먼저 화면을 바꾼다
      set((s) => {
        const byId = new Map(s.tasks.map((t) => [t.id, t]));
        const orders = ids.map((id) => byId.get(id)?.sortOrder ?? 0).sort((a, b) => a - b);
        const next = new Map(ids.map((id, i) => [id, orders[i]]));
        return {
          tasks: s.tasks
            .map((t) => (next.has(t.id) ? { ...t, sortOrder: next.get(t.id)! } : t))
            .sort((a, b) => a.sortOrder - b.sortOrder),
        };
      });
      return mutate(() => api.reorderTasks(ids));
    },
    setDayOrder: (date, ids) => {
      set((s) => ({ dayOrders: { ...s.dayOrders, [date]: ids } }));
      return mutate(() => api.setDayOrder(date, ids));
    },
    createPeriod: (input) => mutate(() => api.createPeriod(input)),
    updatePeriod: (id, input) => mutate(() => api.updatePeriod(id, input)),
    deletePeriod: (id) => mutate(() => api.deletePeriod(id)),
    saveSettings: (settings) => mutate(() => api.saveSettings(settings)),

    createProject: (input) => mutate(() => api.createProject(input)),
    updateProject: (id, input) => mutate(() => api.updateProject(id, input)),
    setProjectMemo: (id, memo) => {
      // 쓰는 중에 저장되므로 화면은 바로 바꿔 두고, 실패했을 때만 다시 불러온다
      set((s) => ({ projects: s.projects.map((p) => (p.id === id ? { ...p, memo } : p)) }));
      return api.setProjectMemo(id, memo).then(
        () => undefined,
        async (e) => {
          get().showError(e);
          await get().load();
        },
      );
    },
    setProjectStatus: (id, status) => mutate(() => api.setProjectStatus(id, status)),
    setProjectLayout: (items) => {
      if (items.length === 0) return Promise.resolve();
      // 놓은 자리에 바로 보이도록 먼저 바꾼다
      const next = new Map(items.map((it) => [it.id, it]));
      set((s) => ({
        projects: s.projects.map((p) => {
          const it = next.get(p.id);
          return it ? { ...p, gridX: it.x, gridY: it.y, gridW: it.w, gridH: it.h } : p;
        }),
      }));
      return mutate(() => api.setProjectLayout(items));
    },
    deleteProject: (id) => mutate(() => api.deleteProject(id)),
    createProjectTask: (projectId, title) => mutate(() => api.createProjectTask(projectId, title)),
    renameProjectTask: (id, title) => mutate(() => api.renameProjectTask(id, title)),
    toggleProjectTask: (id) => {
      const task = get().projectTasks.find((t) => t.id === id);
      if (!task) return Promise.resolve();
      // 체크박스가 바로 반응하도록 먼저 화면을 바꾼다
      set((s) => ({ projectTasks: s.projectTasks.map((t) => (t.id === id ? { ...t, done: !t.done } : t)) }));
      return mutate(() => api.setProjectTaskDone(id, !task.done));
    },
    togglePanelProject: (id) => set((s) => ({ panelProjectId: s.panelProjectId === id ? null : id })),
    copyProjectTaskTo: async (id, date) => {
      const task = get().projectTasks.find((t) => t.id === id);
      if (!task) return;
      await mutate(() => api.copyProjectTask(id, date));
      const [, m, d] = date.split("-").map(Number);
      set({ notice: `${m}월 ${d}일에 "${task.title}" 추가했어요` });
    },
    deleteProjectTask: (id) => mutate(() => api.deleteProjectTask(id)),
    reorderProjectTasks: (ids) => {
      // 끌어 놓은 순서가 바로 보이도록 먼저 바꾼다
      const order = new Map(ids.map((id, i) => [id, i + 1]));
      set((s) => ({
        projectTasks: s.projectTasks.map((t) => (order.has(t.id) ? { ...t, sortOrder: order.get(t.id)! } : t)),
      }));
      return mutate(() => api.reorderProjectTasks(ids));
    },
    createProjectNote: (projectId, date, body) => mutate(() => api.createProjectNote(projectId, date, body)),
    updateProjectNote: (id, date, body) => mutate(() => api.updateProjectNote(id, date, body)),
    deleteProjectNote: (id) => mutate(() => api.deleteProjectNote(id)),
    createProjectLink: (projectId, name, url) => mutate(() => api.createProjectLink(projectId, name, url)),
    updateProjectLink: (id, name, url) => mutate(() => api.updateProjectLink(id, name, url)),
    deleteProjectLink: (id) => mutate(() => api.deleteProjectLink(id)),
    reorderProjectLinks: (ids) => {
      const order = new Map(ids.map((id, i) => [id, i + 1]));
      set((s) => ({
        projectLinks: s.projectLinks.map((l) => (order.has(l.id) ? { ...l, sortOrder: order.get(l.id)! } : l)),
      }));
      return mutate(() => api.reorderProjectLinks(ids));
    },
    openLink: (url) => api.openLink(url).catch((e) => get().showError(e)),

    createTag: (input) => mutate(() => api.createTag(input)),
    updateTag: (id, input) => mutate(() => api.updateTag(id, input)),
    deleteTag: (id) => mutate(() => api.deleteTag(id)),
    reorderTags: (ids) => {
      set((s) => {
        const rank = new Map(ids.map((id, i) => [id, i + 1]));
        return {
          tags: s.tags
            .map((t) => (rank.has(t.id) ? { ...t, sortOrder: rank.get(t.id)! } : t))
            .sort((a, b) => a.sortOrder - b.sortOrder),
        };
      });
      return mutate(() => api.reorderTags(ids));
    },
  };
});

// ── 파생 데이터 헬퍼 ──

export function filterByTag(tasks: Task[], tagFilter: string | null) {
  return tagFilter ? tasks.filter((t) => t.tagId === tagFilter) : tasks;
}

/** 날짜별 할 일 (생성 순서 유지) */
export function tasksByDate(tasks: Task[]): Map<string, Task[]> {
  const map = new Map<string, Task[]>();
  for (const t of tasks) {
    if (!t.date) continue;
    const list = map.get(t.date) ?? [];
    list.push(t);
    map.set(t.date, list);
  }
  return map;
}

/** 그 날짜에 걸친 구글 일정 (여러 날 일정 포함). 종일 일정이 먼저, 그다음 시작 시각 순 */
export function googleEventsOn(events: GoogleEvent[], dateKey: string): GoogleEvent[] {
  return events
    .filter((e) => e.startDate <= dateKey && dateKey <= e.endDate)
    .sort((a, b) => (a.startTime ?? "").localeCompare(b.startTime ?? ""));
}

/** "언젠가 할 일": 날짜 없는 할 일을 태그 순서대로 묶고, 태그 없는 항목은 마지막 (F-17) */
export function somedayTasks(tasks: Task[], tags: Tag[]): Task[] {
  const order = new Map(tags.map((t, i) => [t.id, i]));
  const rank = (t: Task) => (t.tagId != null && order.has(t.tagId) ? order.get(t.tagId)! : tags.length);
  return tasks.filter((t) => !t.date).sort((a, b) => rank(a) - rank(b) || a.sortOrder - b.sortOrder);
}

/** 그 날짜에 걸친 기간 일정 */
export function periodsOn(periods: Period[], dateKey: string): Period[] {
  return periods.filter((p) => p.startDate <= dateKey && dateKey <= p.endDate);
}

// ── 날짜별 체크리스트 (할 일 + 구글 일정) ──

export type DayItem = { kind: "task"; id: string; task: Task } | { kind: "event"; id: string; event: GoogleEvent };

/** 체크리스트·드래그에서 쓰는 구글 일정 ID (할 일 ID 와 겹치지 않게) */
export const gcalId = (eventId: string) => `gcal:${eventId}`;

/**
 * 그날 보여줄 순서. 사용자가 정한 순서(order)가 있으면 그대로,
 * 순서를 정한 뒤 새로 생긴 항목은 기본 순서(구글 일정 → 할 일)대로 뒤에 붙는다.
 */
export function dayItems(tasks: Task[], events: GoogleEvent[], order: string[] | undefined): DayItem[] {
  const items: DayItem[] = [
    ...events.map((e) => ({ kind: "event" as const, id: gcalId(e.id), event: e })),
    ...tasks.map((t) => ({ kind: "task" as const, id: t.id, task: t })),
  ];
  if (!order?.length) return items;
  const pos = new Map(order.map((id, i) => [id, i]));
  const rank = (id: string, i: number) => pos.get(id) ?? order.length + i;
  return items
    .map((item, i) => ({ item, r: rank(item.id, i) }))
    .sort((a, b) => a.r - b.r)
    .map((x) => x.item);
}

/** 그날 전체(필터 없이) 순서 ID 목록 */
export function fullDayOrder(date: string, s: Pick<AppState, "tasks" | "googleEvents" | "dayOrders">): string[] {
  return dayItems(
    s.tasks.filter((t) => t.date === date),
    googleEventsOn(s.googleEvents, date),
    s.dayOrders[date],
  ).map((x) => x.id);
}

// ───────────────────────── 업무 방 ─────────────────────────

/** 대시보드에 보일 프로젝트: 진행 중과 보류 (F-36). 완료는 보관함으로. 격자에서 위→아래, 왼→오른 순서 */
export function dashboardProjects(projects: Project[]): Project[] {
  return projects
    .filter((p) => p.status !== "done")
    .sort((a, b) => a.gridY - b.gridY || a.gridX - b.gridX || a.sortOrder - b.sortOrder);
}

/** 대시보드 카드들의 격자 자리 */
export function layoutOf(projects: Project[]): GridItem[] {
  return projects.map((p) => ({ id: p.id, x: p.gridX, y: p.gridY, w: p.gridW, h: p.gridH }));
}

/** 보관함: 완료한 프로젝트, 최근에 완료한 것부터 (F-37) */
export function archivedProjects(projects: Project[]): Project[] {
  return projects
    .filter((p) => p.status === "done")
    .sort((a, b) => (b.completedAt ?? "").localeCompare(a.completedAt ?? ""));
}

/** 한 프로젝트의 작업 기록. 최신이 위 (F-46) */
export function notesOfProject(notes: ProjectNote[], projectId: string): ProjectNote[] {
  return notes
    .filter((n) => n.projectId === projectId)
    .sort((a, b) => b.date.localeCompare(a.date) || b.createdAt.localeCompare(a.createdAt));
}

/** 마지막 작업 날짜 (F-47) = 가장 최근 작업 기록의 날짜, 기록이 없으면 프로젝트를 만든 날 */
export function lastWorkDateOf(project: Project, notes: ProjectNote[]): string {
  return notesOfProject(notes, project.id)[0]?.date ?? localDateKey(project.createdAt);
}

/** 한 프로젝트의 링크 (순서대로) */
export function linksOfProject(links: ProjectLink[], projectId: string): ProjectLink[] {
  return links.filter((l) => l.projectId === projectId).sort((a, b) => a.sortOrder - b.sortOrder);
}

/** 한 프로젝트의 하위 할 일 (순서대로) */
export function tasksOfProject(projectTasks: ProjectTask[], projectId: string): ProjectTask[] {
  return projectTasks.filter((t) => t.projectId === projectId).sort((a, b) => a.sortOrder - b.sortOrder);
}

/** 다음 할 일: 순서상 맨 위의 안 끝난 하위 할 일 (F-40) */
export function nextTaskOf(tasks: ProjectTask[]): ProjectTask | undefined {
  return tasks.find((t) => !t.done);
}

/** 진행률: 완료한 수 / 전체 수 (F-41) */
export function progressOf(tasks: ProjectTask[]): { done: number; total: number } {
  return { done: tasks.filter((t) => t.done).length, total: tasks.length };
}

/** 내 달력 "업무 방 할 일" 패널의 프로젝트: 대시보드와 같은 것·같은 순서, 태그로 걸러 보는 중이면 그 태그만 (F-42a) */
export function panelProjects(projects: Project[], tagFilter: string | null): Project[] {
  const shown = dashboardProjects(projects);
  return tagFilter ? shown.filter((p) => p.tagId === tagFilter) : shown;
}

/** 아직 안 끝난 하위 할 일 (순서대로). 끝낸 것은 패널에 보이지 않는다 (F-42a) */
export function remainingTasksOf(projectTasks: ProjectTask[], projectId: string): ProjectTask[] {
  return tasksOfProject(projectTasks, projectId).filter((t) => !t.done);
}
