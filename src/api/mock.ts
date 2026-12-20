/**
 * 브라우저 전용 mock 백엔드. Rust 쪽 repo.rs 와 같은 규칙을 흉내 낸다.
 * 실제 앱(Tauri)에서는 쓰이지 않는다.
 */
import { todayKey } from "../lib/dates";
import { firstFit, GRID_COLS, MAX_SPAN, type GridItem } from "../lib/grid";
import type { GoogleEvent, GoogleStatus, Period, PeriodInput, Project, ProjectInput, ProjectLink, ProjectNote, ProjectTask, Settings, Tag, Task, TaskInput } from "../types";

interface MockData {
  tasks: Task[];
  tags: Tag[];
  settings: Settings;
  autostart?: boolean;
  google?: GoogleStatus;
  googleEvents?: GoogleEvent[];
  periods?: Period[];
  dayOrders?: Record<string, string[]>;
  projects?: Project[];
  projectTasks?: ProjectTask[];
  projectNotes?: ProjectNote[];
  projectLinks?: ProjectLink[];
}

const STORAGE_KEY = "todo-calendar-mock";

const defaultTags: Tag[] = [
  { id: "tag-study", name: "공부", color: "purple", sortOrder: 1 },
  { id: "tag-life", name: "생활", color: "yellow", sortOrder: 2 },
  { id: "tag-job", name: "취업", color: "sky", sortOrder: 3 },
  { id: "tag-hw", name: "과제", color: "orange", sortOrder: 4 },
  { id: "tag-health", name: "운동", color: "green", sortOrder: 5 },
];

function fresh(): MockData {
  return { tasks: [], tags: structuredClone(defaultTags), settings: { notificationsEnabled: true } };
}

function load(): MockData {
  try {
    const raw = globalThis.localStorage?.getItem(STORAGE_KEY);
    if (raw) return JSON.parse(raw) as MockData;
  } catch {
    /* 손상된 데이터는 무시 */
  }
  return fresh();
}

let data = load();
const listeners = new Set<() => void>();

function save() {
  try {
    globalThis.localStorage?.setItem(STORAGE_KEY, JSON.stringify(data));
  } catch {
    /* 저장 실패는 무시 (테스트 환경 등) */
  }
  listeners.forEach((l) => l());
}

const now = () => new Date().toISOString();
const uuid = () => globalThis.crypto?.randomUUID?.() ?? Math.random().toString(36).slice(2);

function normalize(input: TaskInput) {
  const title = input.title.trim();
  if (!title) throw "제목을 입력해 주세요.";
  const date = input.date || null;
  return {
    title,
    description: input.description ?? "",
    date,
    dueTime: date ? input.dueTime || null : null,
    tagId: input.tagId || null,
  };
}

function getTask(id: string): Task {
  const t = data.tasks.find((x) => x.id === id);
  if (!t) throw `항목을 찾을 수 없습니다: 할 일 ${id}`;
  return t;
}

function normalizePeriod(input: PeriodInput) {
  const title = input.title.trim();
  if (!title) throw "제목을 입력해 주세요.";
  const [startDate, endDate] =
    input.startDate <= input.endDate ? [input.startDate, input.endDate] : [input.endDate, input.startDate];
  return { title, startDate, endDate, tagId: input.tagId || null };
}

function getPeriod(id: string): Period {
  const p = (data.periods ??= []).find((x) => x.id === id);
  if (!p) throw `항목을 찾을 수 없습니다: 기간 일정 ${id}`;
  return p;
}

/** 마감 주간은 프로젝트에서만 바꾼다 (F-54) */
function ensureNotDeadlineWeek(p: Period) {
  if (p.projectId) throw "마감 주간은 프로젝트의 마감일에서 바꿔 주세요.";
}

const localKey = (d: Date) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;

/** 프로젝트의 마감 주간을 지금 상태에 맞춘다 (Rust deadlines::sync_deadline_week 와 같은 규칙, F-53~F-55) */
function syncDeadlineWeek(projectId: string) {
  const project = getProject(projectId);
  const periods = (data.periods ??= []);
  const today = localKey(new Date());
  if (project.status === "done") {
    data.periods = periods.filter((p) => p.projectId !== projectId || p.endDate < today);
    return;
  }
  if (!project.deadline) {
    data.periods = periods.filter((p) => p.projectId !== projectId);
    return;
  }
  const [y, m, d] = project.deadline.split("-").map(Number);
  const fields = {
    title: `${project.name} 마감 주간`,
    startDate: localKey(new Date(y, m - 1, d - 6)),
    endDate: project.deadline,
    tagId: project.tagId,
    updatedAt: now(),
  };
  const [keep, ...extra] = periods.filter((p) => p.projectId === projectId);
  if (keep) Object.assign(keep, fields);
  else periods.push({ id: uuid(), ...fields, projectId, createdAt: fields.updatedAt });
  data.periods = data.periods.filter((p) => !extra.includes(p));
}

function normalizeProject(input: ProjectInput) {
  const name = input.name.trim();
  if (!name) throw "프로젝트 이름을 입력해 주세요.";
  return { name, tagId: input.tagId || null, goal: (input.goal ?? "").trim(), deadline: input.deadline || null };
}

function getProject(id: string): Project {
  const p = (data.projects ??= []).find((x) => x.id === id);
  if (!p) throw `항목을 찾을 수 없습니다: 프로젝트 ${id}`;
  return p;
}

/** 대시보드에 놓인 카드(진행 중·보류)의 자리 */
function dashboardRects(except?: string) {
  return (data.projects ?? [])
    .filter((p) => p.status !== "done" && p.id !== except && p.gridX != null)
    .map((p) => ({ x: p.gridX, y: p.gridY, w: p.gridW, h: p.gridH }));
}

/** 격자 칸이 생기기 전에 저장된 mock 데이터는 1x1 로 빈칸에 채운다 (Rust 마이그레이션 v10 과 같은 결과) */
function placeUnplaced() {
  for (const p of [...(data.projects ?? [])].sort((a, b) => a.sortOrder - b.sortOrder)) {
    if (p.gridX != null) continue;
    const { x, y } = firstFit(dashboardRects(), 1, 1);
    Object.assign(p, { gridX: x, gridY: y, gridW: 1, gridH: 1 });
  }
}

function getNote(id: string): ProjectNote {
  const n = (data.projectNotes ??= []).find((x) => x.id === id);
  if (!n) throw `항목을 찾을 수 없습니다: 작업 기록 ${id}`;
  return n;
}

function getLink(id: string): ProjectLink {
  const l = (data.projectLinks ??= []).find((x) => x.id === id);
  if (!l) throw `항목을 찾을 수 없습니다: 링크 ${id}`;
  return l;
}

function noteFields(date: string, body: string) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date ?? "")) throw "작업 기록의 날짜를 골라 주세요.";
  const text = body.replace(/^[\r\n]+|[\r\n]+$/g, "").trimEnd();
  if (!text.trim()) throw "작업 기록 내용을 입력해 주세요.";
  return { date, body: text };
}

/** Rust notes_links::normalize_url 과 같은 규칙 */
function linkUrl(url: string) {
  const u = url.trim();
  const rest = u.toLowerCase().replace(/^https?:\/\//, "");
  if (rest === u.toLowerCase() || !rest || rest.startsWith("/") || /\s/.test(u)) throw "주소는 http:// 또는 https:// 로 시작해야 해요.";
  return u;
}

function getProjectTask(id: string): ProjectTask {
  const t = (data.projectTasks ??= []).find((x) => x.id === id);
  if (!t) throw `항목을 찾을 수 없습니다: 하위 할 일 ${id}`;
  return t;
}

/** 자동 기록 줄을 기억하는 할 일 (Rust tasks.auto_note_id / auto_note_line) */
type AutoTask = Task & { autoNoteId?: string | null; autoNoteLine?: string | null };

/** Rust copies::on_done_changed 와 같은 규칙 (F-46a, F-46b) */
function autoNote(t: AutoTask, done: boolean, today: string) {
  if (!t.projectId) return;
  const notes = (data.projectNotes ??= []);
  if (done) {
    if (t.autoNoteId) return;
    const line = `✅ ${t.title}`;
    const ts = now();
    const existing = notes
      .filter((n) => n.projectId === t.projectId && n.date === today)
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt))[0];
    let id: string;
    if (existing) {
      Object.assign(existing, { body: `${existing.body}\n${line}`, updatedAt: ts });
      id = existing.id;
    } else {
      id = uuid();
      notes.push({ id, projectId: t.projectId, date: today, body: line, createdAt: ts, updatedAt: ts });
    }
    Object.assign(t, { autoNoteId: id, autoNoteLine: line });
    return;
  }
  const { autoNoteId, autoNoteLine } = t;
  Object.assign(t, { autoNoteId: null, autoNoteLine: null });
  const note = notes.find((n) => n.id === autoNoteId);
  if (!note || !autoNoteLine) return;
  const lines = note.body.split("\n");
  const pos = lines.lastIndexOf(autoNoteLine);
  if (pos < 0) return; // 사용자가 고친 줄은 그대로 둔다
  lines.splice(pos, 1);
  const rest = lines.join("\n");
  if (rest.trim()) Object.assign(note, { body: rest, updatedAt: now() });
  else data.projectNotes = notes.filter((n) => n !== note);
}

function taskTitle(title: string) {
  const t = title.trim();
  if (!t) throw "제목을 입력해 주세요.";
  return t;
}

type Handler = (args: Record<string, any>) => unknown;

const handlers: Record<string, Handler> = {
  list_tasks: () => [...data.tasks].sort((a, b) => a.sortOrder - b.sortOrder),
  create_task: ({ input }) => {
    const ts = now();
    const task: Task = {
      id: uuid(),
      ...normalize(input),
      done: false,
      sortOrder: Math.max(0, ...data.tasks.map((t) => t.sortOrder)) + 1,
      createdAt: ts,
      updatedAt: ts,
    };
    data.tasks.push(task);
    return task;
  },
  update_task: ({ id, input }) => Object.assign(getTask(id), normalize(input), { updatedAt: now() }),
  set_task_done: ({ id, done }) => {
    const t = getTask(id);
    if (t.done !== done) autoNote(t as AutoTask, done, todayKey());
    return Object.assign(t, { done, updatedAt: now() });
  },
  copy_project_task: ({ projectTaskId, date }) => {
    const source = getProjectTask(projectTaskId);
    const project = getProject(source.projectId);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date ?? "")) throw "붙여넣을 날짜가 없습니다.";
    const task = handlers.create_task({
      input: { title: source.title, description: "", date, dueTime: null, tagId: project.tagId },
    }) as Task;
    task.projectId = project.id;
    return task;
  },
  set_task_date: ({ id, date }) => {
    const t = getTask(id);
    return Object.assign(t, { date: date || null, dueTime: date ? t.dueTime : null, updatedAt: now() });
  },
  delete_task: ({ id }) => {
    data.tasks = data.tasks.filter((t) => t.id !== id);
  },
  reorder_tasks: ({ ids }) => {
    const group = (ids as string[]).map(getTask);
    const orders = group.map((t) => t.sortOrder).sort((a, b) => a - b);
    group.forEach((t, i) => (t.sortOrder = orders[i]));
  },
  list_day_orders: () => Object.entries(data.dayOrders ?? {}).map(([date, ids]) => ({ date, ids })),
  set_day_order: ({ date, ids }) => {
    (data.dayOrders ??= {})[date] = [...new Set(ids as string[])];
  },
  list_periods: () =>
    [...(data.periods ?? [])].sort(
      (a, b) => a.startDate.localeCompare(b.startDate) || b.endDate.localeCompare(a.endDate),
    ),
  create_period: ({ input }) => {
    const ts = now();
    const period: Period = { id: uuid(), ...normalizePeriod(input), createdAt: ts, updatedAt: ts };
    (data.periods ??= []).push(period);
    return period;
  },
  update_period: ({ id, input }) => {
    const p = getPeriod(id);
    ensureNotDeadlineWeek(p);
    return Object.assign(p, normalizePeriod(input), { updatedAt: now() });
  },
  delete_period: ({ id }) => {
    const p = (data.periods ?? []).find((x) => x.id === id);
    if (p) ensureNotDeadlineWeek(p);
    data.periods = (data.periods ?? []).filter((p) => p.id !== id);
  },
  list_projects: () => {
    placeUnplaced();
    return [...(data.projects ?? [])].map((p) => ({ ...p, memo: p.memo ?? "" })).sort((a, b) => a.sortOrder - b.sortOrder);
  },
  create_project: ({ input }) => {
    const ts = now();
    const list = (data.projects ??= []);
    const { x, y } = firstFit(dashboardRects(), 1, 1);
    const project: Project = {
      id: uuid(),
      ...normalizeProject(input),
      memo: "",
      status: "active",
      sortOrder: Math.max(0, ...list.map((p) => p.sortOrder)) + 1,
      completedAt: null,
      createdAt: ts,
      updatedAt: ts,
      gridX: x,
      gridY: y,
      gridW: 1,
      gridH: 1,
    };
    list.push(project);
    syncDeadlineWeek(project.id);
    return project;
  },
  update_project: ({ id, input }) => {
    const p = Object.assign(getProject(id), normalizeProject(input), { updatedAt: now() });
    syncDeadlineWeek(id);
    return p;
  },
  set_project_memo: ({ id, memo }) => Object.assign(getProject(id), { memo, updatedAt: now() }),
  set_project_status: ({ id, status }) => {
    const p = getProject(id);
    if (p.status === status) return p;
    const ts = now();
    const wasDone = p.status === "done";
    Object.assign(p, { status, completedAt: status === "done" ? ts : null, updatedAt: ts });
    // 보관함에서 되돌리면 원래 크기로, 처음 나오는 빈자리에 (F-62)
    if (wasDone) {
      const { x, y } = firstFit(dashboardRects(p.id), p.gridW, p.gridH);
      Object.assign(p, { gridX: x, gridY: y });
    }
    syncDeadlineWeek(id);
    return p;
  },
  set_project_layout: ({ items }) => {
    for (const it of items as GridItem[]) {
      const ok = it.w >= 1 && it.w <= MAX_SPAN && it.h >= 1 && it.h <= MAX_SPAN && it.x >= 0 && it.y >= 0 && it.x + it.w <= GRID_COLS;
      if (!ok) throw `카드 자리가 격자를 벗어났습니다: ${it.id}`;
      Object.assign(getProject(it.id), { gridX: it.x, gridY: it.y, gridW: it.w, gridH: it.h });
    }
  },
  delete_project: ({ id }) => {
    getProject(id);
    data.projects = (data.projects ?? []).filter((p) => p.id !== id);
    // 달력에 복사해 둔 할 일은 남기고 프로젝트 표시만 없앤다 (F-38)
    data.tasks.forEach((t) => t.projectId === id && (t.projectId = null));
    data.projectTasks = (data.projectTasks ?? []).filter((t) => t.projectId !== id);
    data.projectNotes = (data.projectNotes ?? []).filter((n) => n.projectId !== id);
    data.projectLinks = (data.projectLinks ?? []).filter((l) => l.projectId !== id);
    data.periods = (data.periods ?? []).filter((p) => p.projectId !== id);
  },
  list_project_notes: () =>
    [...(data.projectNotes ?? [])].sort((a, b) => b.date.localeCompare(a.date) || b.createdAt.localeCompare(a.createdAt)),
  create_project_note: ({ projectId, date, body }) => {
    getProject(projectId);
    const ts = now();
    const note: ProjectNote = { id: uuid(), projectId, ...noteFields(date, body), createdAt: ts, updatedAt: ts };
    (data.projectNotes ??= []).push(note);
    return note;
  },
  update_project_note: ({ id, date, body }) => Object.assign(getNote(id), noteFields(date, body), { updatedAt: now() }),
  delete_project_note: ({ id }) => {
    getNote(id);
    data.projectNotes = (data.projectNotes ?? []).filter((n) => n.id !== id);
  },
  list_project_links: () =>
    [...(data.projectLinks ?? [])].sort((a, b) => a.projectId.localeCompare(b.projectId) || a.sortOrder - b.sortOrder),
  create_project_link: ({ projectId, name, url }) => {
    getProject(projectId);
    const list = (data.projectLinks ??= []);
    const ts = now();
    const link: ProjectLink = {
      id: uuid(),
      projectId,
      name: name.trim(),
      url: linkUrl(url),
      sortOrder: Math.max(0, ...list.filter((l) => l.projectId === projectId).map((l) => l.sortOrder)) + 1,
      createdAt: ts,
      updatedAt: ts,
    };
    list.push(link);
    return link;
  },
  update_project_link: ({ id, name, url }) => Object.assign(getLink(id), { name: name.trim(), url: linkUrl(url), updatedAt: now() }),
  delete_project_link: ({ id }) => {
    getLink(id);
    data.projectLinks = (data.projectLinks ?? []).filter((l) => l.id !== id);
  },
  reorder_project_links: ({ ids }) => {
    (ids as string[]).forEach((id, i) => (getLink(id).sortOrder = i + 1));
  },
  // 브라우저 미리보기에서는 새 탭으로 연다
  open_link: ({ url }) => {
    globalThis.open?.(linkUrl(url), "_blank", "noopener");
  },
  list_project_tasks: () =>
    [...(data.projectTasks ?? [])].sort((a, b) => a.projectId.localeCompare(b.projectId) || a.sortOrder - b.sortOrder),
  create_project_task: ({ projectId, title }) => {
    getProject(projectId);
    const list = (data.projectTasks ??= []);
    const ts = now();
    const task: ProjectTask = {
      id: uuid(),
      projectId,
      title: taskTitle(title),
      done: false,
      sortOrder: Math.max(0, ...list.filter((t) => t.projectId === projectId).map((t) => t.sortOrder)) + 1,
      createdAt: ts,
      updatedAt: ts,
    };
    list.push(task);
    return task;
  },
  rename_project_task: ({ id, title }) => Object.assign(getProjectTask(id), { title: taskTitle(title), updatedAt: now() }),
  set_project_task_done: ({ id, done }) => Object.assign(getProjectTask(id), { done, updatedAt: now() }),
  delete_project_task: ({ id }) => {
    getProjectTask(id);
    data.projectTasks = (data.projectTasks ?? []).filter((t) => t.id !== id);
  },
  reorder_project_tasks: ({ ids }) => {
    (ids as string[]).forEach((id, i) => (getProjectTask(id).sortOrder = i + 1));
  },
  reorder_tags: ({ ids }) => {
    (ids as string[]).forEach((id, i) => {
      const tag = data.tags.find((t) => t.id === id);
      if (tag) tag.sortOrder = i + 1;
    });
  },
  list_tags: () => [...data.tags].sort((a, b) => a.sortOrder - b.sortOrder),
  create_tag: ({ input }) => {
    if (!input.name.trim()) throw "태그 이름을 입력해 주세요.";
    const tag: Tag = {
      id: uuid(),
      name: input.name.trim(),
      color: input.color,
      sortOrder: Math.max(0, ...data.tags.map((t) => t.sortOrder)) + 1,
    };
    data.tags.push(tag);
    return tag;
  },
  update_tag: ({ id, input }) => {
    const tag = data.tags.find((t) => t.id === id);
    if (!tag) throw `항목을 찾을 수 없습니다: 태그 ${id}`;
    return Object.assign(tag, { name: input.name.trim(), color: input.color });
  },
  delete_tag: ({ id }) => {
    data.tags = data.tags.filter((t) => t.id !== id);
    data.tasks.forEach((t) => {
      if (t.tagId === id) t.tagId = null;
    });
    data.periods?.forEach((p) => {
      if (p.tagId === id) p.tagId = null;
    });
    data.projects?.forEach((p) => {
      if (p.tagId === id) p.tagId = null;
    });
  },
  get_settings: () => data.settings,
  save_settings: ({ settings }) => (data.settings = settings),
  get_autostart: () => data.autostart ?? true,
  set_autostart: ({ enabled }) => (data.autostart = enabled),
  // 브라우저 미리보기에서는 구글 연동이 설정되지 않은 상태로 본다
  google_status: () => data.google ?? { configured: false, loggedIn: false, account: null },
  google_login: () => (data.google = { configured: true, loggedIn: true, account: "me@example.com" }),
  google_logout: () => (data.google = { configured: true, loggedIn: false, account: null }),
  google_sync_now: () => undefined,
  list_google_events: () => data.googleEvents ?? [],
};

const READ_ONLY = new Set(["list_tasks", "list_tags", "get_settings", "get_autostart", "google_status", "list_google_events", "list_periods", "list_day_orders", "list_projects", "list_project_tasks", "list_project_notes", "list_project_links", "open_link"]);

export const mockBackend = {
  async call<T>(cmd: string, args: Record<string, unknown> = {}): Promise<T> {
    const handler = handlers[cmd];
    if (!handler) throw `mock 에서 지원하지 않는 명령: ${cmd}`;
    const result = structuredClone(handler(args)) as T;
    if (!READ_ONLY.has(cmd)) save();
    return result;
  },
  async subscribe(handler: () => void) {
    listeners.add(handler);
    return () => listeners.delete(handler);
  },
  /** 테스트용 초기화 */
  reset(seed?: Partial<MockData>) {
    data = { ...fresh(), ...seed };
    save();
  },
};
