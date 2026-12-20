export interface Task {
  id: string;
  title: string;
  description: string;
  /** YYYY-MM-DD. null 이면 "언젠가 할 일" */
  date: string | null;
  /** HH:MM */
  dueTime: string | null;
  tagId: string | null;
  done: boolean;
  sortOrder: number;
  createdAt: string;
  updatedAt: string;
  /** 프로젝트에서 복사해 온 할 일이면 그 프로젝트 (F-43). 프로젝트를 지우면 null */
  projectId?: string | null;
}

export interface TaskInput {
  title: string;
  description: string;
  date: string | null;
  dueTime: string | null;
  tagId: string | null;
}

export type TagColor = "purple" | "yellow" | "sky" | "orange" | "green" | "pink" | "teal" | "gray";

export interface Tag {
  id: string;
  name: string;
  color: TagColor;
  sortOrder: number;
}

export interface TagInput {
  name: string;
  color: TagColor;
}

/** 달력에 함께 보여주는 구글 캘린더 일정 (읽기 전용) */
export interface GoogleEvent {
  id: string;
  summary: string;
  startDate: string;
  /** 이 날짜까지 포함 */
  endDate: string;
  startTime: string | null;
  endTime: string | null;
  htmlLink: string | null;
}

/** 어떤 날짜의 체크리스트 순서 (할 일 ID / "gcal:" + 구글 일정 ID) */
export interface DayOrder {
  date: string;
  ids: string[];
}

/** 기간 일정: 월간 달력에서 날짜 밑에 선을 그어 표시하는 여러 날짜 일정 */
export interface Period {
  id: string;
  title: string;
  startDate: string;
  /** 이 날짜까지 포함 */
  endDate: string;
  tagId: string | null;
  /** 프로젝트 마감 주간이면 그 프로젝트 (F-53). 달력에서 고치거나 지울 수 없다 */
  projectId?: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface PeriodInput {
  title: string;
  startDate: string;
  endDate: string;
  tagId: string | null;
}

export type ProjectStatus = "active" | "paused" | "done";

/** 업무 방의 프로젝트 (F-34) */
export interface Project {
  id: string;
  name: string;
  tagId: string | null;
  /** 한 줄 목표 */
  goal: string;
  /** 자유 메모 (F-63) */
  memo: string;
  /** 진행 중 / 보류 / 완료(보관함) */
  status: ProjectStatus;
  /** YYYY-MM-DD */
  deadline: string | null;
  sortOrder: number;
  completedAt: string | null;
  createdAt: string;
  updatedAt: string;
  /** 대시보드 격자 위치·크기 (F-57~F-62). 가로 6칸, 크기는 1~3칸 */
  gridX: number;
  gridY: number;
  gridW: number;
  gridH: number;
}

export interface ProjectInput {
  name: string;
  tagId: string | null;
  goal: string;
  deadline: string | null;
}

/** 프로젝트의 하위 할 일 (F-39). 날짜·시간이 없다 */
export interface ProjectTask {
  id: string;
  projectId: string;
  title: string;
  done: boolean;
  sortOrder: number;
  createdAt: string;
  updatedAt: string;
}

/** 프로젝트의 작업 기록 한 개 (F-46) */
export interface ProjectNote {
  id: string;
  projectId: string;
  /** YYYY-MM-DD */
  date: string;
  /** 여러 줄 */
  body: string;
  createdAt: string;
  updatedAt: string;
}

/** 프로젝트의 링크 한 개 (F-49) */
export interface ProjectLink {
  id: string;
  projectId: string;
  /** 비어 있으면 주소를 보여준다 */
  name: string;
  /** http:// 또는 https:// */
  url: string;
  sortOrder: number;
  createdAt: string;
  updatedAt: string;
}

export interface GoogleStatus {
  /** OAuth 클라이언트 ID 가 들어간 채로 빌드됐는지 */
  configured: boolean;
  loggedIn: boolean;
  account: string | null;
  /** 마지막으로 동기화에 성공한 시각 (ISO) */
  lastSyncAt?: string | null;
  /** 마지막 동기화 오류. 성공하면 비워진다 */
  lastError?: string | null;
  /** 아직 구글로 보내지 못한 변경 수 */
  pending?: number;
}

export interface Settings {
  notificationsEnabled: boolean;
}
