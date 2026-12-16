import { startOfMonth } from "date-fns";
import { describe, expect, it } from "vitest";
import { googleEventsOn, nextTaskOf, progressOf, somedayTasks, tasksByDate, tasksOfProject, useApp } from "./store";
import type { ProjectTask, Tag, Task } from "./types";

const tag = (id: string, sortOrder: number): Tag => ({ id, name: id, color: "purple", sortOrder });
const task = (id: string, sortOrder: number, extra: Partial<Task> = {}): Task => ({
  id,
  title: id,
  description: "",
  date: null,
  dueTime: null,
  tagId: null,
  done: false,
  sortOrder,
  createdAt: "",
  updatedAt: "",
  ...extra,
});

describe("somedayTasks", () => {
  it("날짜 없는 할 일만, 태그 순서로 묶고 태그 없는 항목은 마지막에 둔다 (F-17)", () => {
    const tags = [tag("study", 1), tag("life", 2)];
    const tasks = [
      task("a", 1, { tagId: "life" }),
      task("b", 2),
      task("c", 3, { tagId: "study" }),
      task("d", 4, { tagId: "life" }),
      task("e", 5, { date: "2026-11-24", tagId: "study" }),
    ];
    expect(somedayTasks(tasks, tags).map((t) => t.id)).toEqual(["c", "a", "d", "b"]);
  });

  it("완료해도 자리가 바뀌지 않는다 (F-10)", () => {
    const tasks = [task("a", 1, { done: true }), task("b", 2)];
    expect(somedayTasks(tasks, []).map((t) => t.id)).toEqual(["a", "b"]);
  });
});

describe("tasksByDate", () => {
  it("날짜별로 묶는다", () => {
    const map = tasksByDate([task("a", 1, { date: "2026-11-24" }), task("b", 2), task("c", 3, { date: "2026-11-24" })]);
    expect(map.get("2026-11-24")?.map((t) => t.id)).toEqual(["a", "c"]);
    expect(map.size).toBe(1);
  });
});

describe("googleEventsOn", () => {
  it("여러 날 일정은 걸친 날짜마다 나오고, 종일 일정이 먼저 온다", () => {
    const ev = (id: string, startDate: string, endDate: string, startTime: string | null = null) => ({
      id,
      summary: id,
      startDate,
      endDate,
      startTime,
      endTime: null,
      htmlLink: null,
    });
    const events = [ev("회의", "2026-11-28", "2026-11-28", "14:00"), ev("여행", "2026-11-27", "2026-11-29")];
    expect(googleEventsOn(events, "2026-11-28").map((e) => e.id)).toEqual(["여행", "회의"]);
    expect(googleEventsOn(events, "2026-11-30")).toEqual([]);
  });
});

describe("내 달력 탭 (F-32a)", () => {
  const thisMonth = startOfMonth(new Date());

  it("주간 화면에서 누르면 보던 주의 달로 돌아간다", () => {
    useApp.setState({ tab: "calendar", view: "week", selectedDate: "2025-11-20", month: thisMonth });
    useApp.getState().pressCalendarTab();
    const s = useApp.getState();
    expect(s.view).toBe("month");
    expect(s.month).toEqual(new Date(2025, 10, 1));
  });

  it("월간 화면에서 한 번 더 누르면 오늘이 있는 달로 간다", () => {
    useApp.setState({ tab: "calendar", view: "month", month: new Date(2025, 10, 1) });
    useApp.getState().pressCalendarTab();
    expect(useApp.getState().month).toEqual(thisMonth);
  });

  it("업무 방에서 누르면 초기 화면(오늘이 있는 달의 월간 화면)으로 간다", () => {
    useApp.setState({ tab: "work", view: "week", selectedDate: "2025-11-20", month: new Date(2025, 10, 1) });
    useApp.getState().pressCalendarTab();
    const s = useApp.getState();
    expect(s.tab).toBe("calendar");
    expect(s.view).toBe("month");
    expect(s.month).toEqual(thisMonth);
  });
});

describe("하위 할 일", () => {
  const pt = (id: string, projectId: string, sortOrder: number, done = false): ProjectTask => ({
    id,
    projectId,
    title: id,
    done,
    sortOrder,
    createdAt: "",
    updatedAt: "",
  });

  it("다음 할 일은 순서상 맨 위의 안 끝난 항목이다 (F-40)", () => {
    const all = [pt("c", "p", 3), pt("a", "p", 1, true), pt("x", "q", 1), pt("b", "p", 2)];
    const tasks = tasksOfProject(all, "p");
    expect(tasks.map((t) => t.id)).toEqual(["a", "b", "c"]);
    expect(nextTaskOf(tasks)?.id).toBe("b");
    expect(nextTaskOf([pt("a", "p", 1, true)])).toBeUndefined();
  });

  it("진행률은 완료한 수 / 전체 수 (F-41)", () => {
    expect(progressOf([pt("a", "p", 1, true), pt("b", "p", 2), pt("c", "p", 3, true)])).toEqual({ done: 2, total: 3 });
  });
});
