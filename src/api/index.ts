/**
 * Rust 백엔드 호출 모음.
 *
 * Tauri 창 안에서는 invoke 로 Rust 명령을 부르고, 일반 브라우저(`npm run dev` 로 화면만 띄울 때)나
 * 테스트에서는 localStorage 기반 mock 으로 동작한다.
 */
import { invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import type {
  DayOrder,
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
} from "../types";
import type { GridItem } from "../lib/grid";
import { mockBackend } from "./mock";

export const isTauri = typeof window !== "undefined" && "__TAURI_INTERNALS__" in window;

function call<T>(cmd: string, args?: Record<string, unknown>): Promise<T> {
  return isTauri ? invoke<T>(cmd, args) : mockBackend.call<T>(cmd, args);
}

export const api = {
  listTasks: () => call<Task[]>("list_tasks"),
  createTask: (input: TaskInput) => call<Task>("create_task", { input }),
  updateTask: (id: string, input: TaskInput) => call<Task>("update_task", { id, input }),
  setTaskDone: (id: string, done: boolean) => call<Task>("set_task_done", { id, done }),
  /** 하위 할 일을 달력의 그 날짜로 복사 (F-42) */
  copyProjectTask: (projectTaskId: string, date: string) => call<Task>("copy_project_task", { projectTaskId, date }),
  setTaskDate: (id: string, date: string | null) => call<Task>("set_task_date", { id, date }),
  deleteTask: (id: string) => call<void>("delete_task", { id }),
  reorderTasks: (ids: string[]) => call<void>("reorder_tasks", { ids }),
  listDayOrders: () => call<DayOrder[]>("list_day_orders"),
  setDayOrder: (date: string, ids: string[]) => call<void>("set_day_order", { date, ids }),

  listPeriods: () => call<Period[]>("list_periods"),
  createPeriod: (input: PeriodInput) => call<Period>("create_period", { input }),
  updatePeriod: (id: string, input: PeriodInput) => call<Period>("update_period", { id, input }),
  deletePeriod: (id: string) => call<void>("delete_period", { id }),

  listProjects: () => call<Project[]>("list_projects"),
  createProject: (input: ProjectInput) => call<Project>("create_project", { input }),
  updateProject: (id: string, input: ProjectInput) => call<Project>("update_project", { id, input }),
  setProjectMemo: (id: string, memo: string) => call<Project>("set_project_memo", { id, memo }),
  setProjectStatus: (id: string, status: ProjectStatus) => call<Project>("set_project_status", { id, status }),
  setProjectLayout: (items: GridItem[]) => call<void>("set_project_layout", { items }),
  deleteProject: (id: string) => call<void>("delete_project", { id }),
  listProjectTasks: () => call<ProjectTask[]>("list_project_tasks"),
  createProjectTask: (projectId: string, title: string) => call<ProjectTask>("create_project_task", { projectId, title }),
  renameProjectTask: (id: string, title: string) => call<ProjectTask>("rename_project_task", { id, title }),
  setProjectTaskDone: (id: string, done: boolean) => call<ProjectTask>("set_project_task_done", { id, done }),
  deleteProjectTask: (id: string) => call<void>("delete_project_task", { id }),
  reorderProjectTasks: (ids: string[]) => call<void>("reorder_project_tasks", { ids }),
  listProjectNotes: () => call<ProjectNote[]>("list_project_notes"),
  createProjectNote: (projectId: string, date: string, body: string) =>
    call<ProjectNote>("create_project_note", { projectId, date, body }),
  updateProjectNote: (id: string, date: string, body: string) => call<ProjectNote>("update_project_note", { id, date, body }),
  deleteProjectNote: (id: string) => call<void>("delete_project_note", { id }),
  listProjectLinks: () => call<ProjectLink[]>("list_project_links"),
  createProjectLink: (projectId: string, name: string, url: string) =>
    call<ProjectLink>("create_project_link", { projectId, name, url }),
  updateProjectLink: (id: string, name: string, url: string) => call<ProjectLink>("update_project_link", { id, name, url }),
  deleteProjectLink: (id: string) => call<void>("delete_project_link", { id }),
  reorderProjectLinks: (ids: string[]) => call<void>("reorder_project_links", { ids }),
  /** 기본 브라우저로 연다 (F-51) */
  openLink: (url: string) => call<void>("open_link", { url }),

  listGoogleEvents: () => call<GoogleEvent[]>("list_google_events"),

  listTags: () => call<Tag[]>("list_tags"),
  createTag: (input: TagInput) => call<Tag>("create_tag", { input }),
  updateTag: (id: string, input: TagInput) => call<Tag>("update_tag", { id, input }),
  deleteTag: (id: string) => call<void>("delete_tag", { id }),
  reorderTags: (ids: string[]) => call<void>("reorder_tags", { ids }),

  getSettings: () => call<Settings>("get_settings"),
  saveSettings: (settings: Settings) => call<Settings>("save_settings", { settings }),

  getAutostart: () => call<boolean>("get_autostart"),
  setAutostart: (enabled: boolean) => call<boolean>("set_autostart", { enabled }),

  googleStatus: () => call<GoogleStatus>("google_status"),
  googleLogin: () => call<GoogleStatus>("google_login"),
  googleLogout: () => call<GoogleStatus>("google_logout"),
  googleSyncNow: () => call<void>("google_sync_now"),
};

/** 구글 로그인 상태나 동기화 상태가 바뀌었을 때 */
export async function onGoogleAuthChanged(handler: () => void): Promise<() => void> {
  if (!isTauri) return () => {};
  const offs = await Promise.all([listen("google-auth-changed", handler), listen("sync-status", handler)]);
  return () => offs.forEach((off) => off());
}

/** 백엔드에서 데이터가 바뀌었을 때(다른 창, 동기화 등) 알림을 받는다 */
export async function onDataChanged(handler: () => void): Promise<() => void> {
  if (isTauri) return listen("data-changed", handler);
  return mockBackend.subscribe(handler);
}
