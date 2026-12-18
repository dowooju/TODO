import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it } from "vitest";
import App from "./App";
import { mockBackend } from "./api/mock";
import { todayKey } from "./lib/dates";
import { useApp } from "./store";
import type { Project, ProjectNote, ProjectTask, Task } from "./types";

const project: Project = {
  id: "p1",
  name: "Ceph 프로젝트",
  tagId: "tag-job",
  goal: "",
  memo: "",
  status: "active",
  deadline: null,
  sortOrder: 1,
  completedAt: null,
  createdAt: "",
  updatedAt: "",
  gridX: 0,
  gridY: 0,
  gridW: 1,
  gridH: 1,
};
const sub = (id: string, title: string, sortOrder: number): ProjectTask => ({
  id,
  projectId: "p1",
  title,
  done: false,
  sortOrder,
  createdAt: "",
  updatedAt: "",
});

beforeEach(() => {
  mockBackend.reset({ projects: [project], projectTasks: [sub("s1", "뭐 구상하기", 1), sub("s2", "OSD 붙이기", 2)] });
  useApp.setState({
    tab: "work",
    openProjectId: "p1",
    archiveOpen: false,
    view: "month",
    month: new Date(2026, 11, 1),
    detailId: null,
    tagFilter: null,
    form: null,
    periodForm: null,
    projectForm: null,
    selectedDate: "2026-12-23",
    googleSkipped: true,
    clipboard: null,
    notice: null,
  });
});

const tasks = () => mockBackend.call<Task[]>("list_tasks");
const notes = () => mockBackend.call<ProjectNote[]>("list_project_notes");

async function copyFirstSubtask() {
  const user = userEvent.setup();
  render(<App />);
  const list = await screen.findByRole("list", { name: "하위 할 일 목록" });
  await user.click(within(list).getByRole("button", { name: "뭐 구상하기" }));
  await user.keyboard("{Control>}c{/Control}");
  expect(await screen.findByText(/복사했어요|붙여넣었어요/)).toHaveTextContent('"뭐 구상하기" 복사했어요');
  return user;
}

describe("프로젝트 할 일을 달력으로 복사 (F-42~F-45)", () => {
  it("Ctrl+C 로 복사하고, 주간 화면에서 Ctrl+V 하면 보고 있는 날짜에 프로젝트 알약과 함께 생긴다", async () => {
    const user = await copyFirstSubtask();
    useApp.setState({ tab: "calendar", view: "week", selectedDate: "2026-12-23" });
    await user.keyboard("{Control>}v{/Control}");

    await waitFor(async () => expect(await tasks()).toHaveLength(1));
    const [copy] = await tasks();
    expect(copy).toMatchObject({ title: "뭐 구상하기", date: "2026-12-23", tagId: "tag-job", projectId: "p1" });
    const item = await screen.findByRole("button", { name: "뭐 구상하기 상세 보기" });
    expect(within(item).getByText("Ceph 프로젝트")).toBeInTheDocument();
    // 원본은 프로젝트에 그대로
    expect(await mockBackend.call<ProjectTask[]>("list_project_tasks")).toHaveLength(2);

    // 상세의 프로젝트 이름을 누르면 업무 방의 그 프로젝트로
    await user.click(item);
    await user.click(screen.getByRole("button", { name: "Ceph 프로젝트 ›" }));
    expect(useApp.getState()).toMatchObject({ tab: "work", openProjectId: "p1" });
  });

  it("월간 화면에서는 마우스가 올라간 날짜 칸에, 없으면 오늘에 붙여넣는다. 같은 항목을 여러 번 붙일 수 있다", async () => {
    const user = await copyFirstSubtask();
    useApp.setState({ tab: "calendar", view: "month" });
    fireEvent.pointerEnter(await screen.findByRole("button", { name: /^2026-12-10 할 일/ }));
    await user.keyboard("{Control>}v{/Control}");
    await waitFor(async () => expect((await tasks()).map((t) => t.date)).toEqual(["2026-12-10"]));

    fireEvent.pointerLeave(screen.getByRole("button", { name: /^2026-12-10 할 일/ }));
    await user.keyboard("{Control>}v{/Control}");
    await waitFor(async () => expect((await tasks()).map((t) => t.date)).toEqual(["2026-12-10", todayKey()]));
  });

  it("입력칸에서 누른 Ctrl+V 나, 복사해 둔 게 없을 때는 아무것도 붙이지 않는다", async () => {
    const user = userEvent.setup();
    render(<App />);
    await screen.findByRole("list", { name: "하위 할 일 목록" });
    useApp.setState({ tab: "calendar", view: "week" });
    await user.keyboard("{Control>}v{/Control}");
    expect(await tasks()).toHaveLength(0);
  });

  it("하위 할 일의 달력 버튼으로 날짜를 골라 복사한다", async () => {
    const user = userEvent.setup();
    render(<App />);
    await user.click(await screen.findByRole("button", { name: "OSD 붙이기 달력에 복사" }));
    const input = screen.getByLabelText("OSD 붙이기 복사할 날짜");
    fireEvent.change(input, { target: { value: "2026-12-24" } });
    await user.click(screen.getByRole("button", { name: "복사" }));
    await waitFor(async () => expect(await tasks()).toHaveLength(1));
    expect((await tasks())[0]).toMatchObject({ title: "OSD 붙이기", date: "2026-12-24", projectId: "p1" });
    expect(await screen.findByText(/복사했어요|붙여넣었어요/)).toHaveTextContent('12월 24일에 "OSD 붙이기" 붙여넣었어요');
  });

  it("프로젝트를 지워도 복사본은 남고 프로젝트 표시만 없어진다 (F-38)", async () => {
    await mockBackend.call("copy_project_task", { projectTaskId: "s1", date: "2026-12-23" });
    await mockBackend.call("delete_project", { id: "p1" });
    const [copy] = await tasks();
    expect(copy).toMatchObject({ title: "뭐 구상하기", projectId: null });
  });
});

describe("복사한 할 일을 완료하면 작업 기록에 자동으로 남긴다 (F-46a, F-46b)", () => {
  it("완료하면 오늘 기록 끝에 ✅ 제목이 붙고, 완료를 취소하면 그 줄만 지운다", async () => {
    const today = todayKey();
    mockBackend.reset({
      projects: [project],
      projectTasks: [sub("s1", "뭐 구상하기", 1)],
      projectNotes: [{ id: "n1", projectId: "p1", date: today, body: "OSD 붙임", createdAt: "", updatedAt: "" }],
    });
    const copy = await mockBackend.call<Task>("copy_project_task", { projectTaskId: "s1", date: "2026-12-01" });
    useApp.setState({ tab: "calendar", view: "week", selectedDate: "2026-12-01" });
    const user = userEvent.setup();
    render(<App />);

    await user.click(await screen.findByRole("checkbox", { name: "뭐 구상하기 완료" }));
    await waitFor(async () => expect((await notes())[0].body).toBe("OSD 붙임\n✅ 뭐 구상하기"));

    await user.click(screen.getByRole("checkbox", { name: "뭐 구상하기 완료" }));
    await waitFor(async () => expect((await notes())[0].body).toBe("OSD 붙임"));
    expect((await tasks()).find((t) => t.id === copy.id)?.done).toBe(false);
  });

  it("그날 기록이 없으면 새로 만들고, 취소해서 비면 기록도 지운다. 고친 줄은 남긴다", async () => {
    const copy = await mockBackend.call<Task>("copy_project_task", { projectTaskId: "s1", date: "2026-12-01" });
    await mockBackend.call("set_task_done", { id: copy.id, done: true });
    expect((await notes()).map((n) => [n.date, n.body])).toEqual([[todayKey(), "✅ 뭐 구상하기"]]);
    await mockBackend.call("set_task_done", { id: copy.id, done: false });
    expect(await notes()).toHaveLength(0);

    await mockBackend.call("set_task_done", { id: copy.id, done: true });
    const [note] = await notes();
    await mockBackend.call("update_project_note", { id: note.id, date: note.date, body: "✅ 뭐 구상하기 (오래 걸림)" });
    await mockBackend.call("set_task_done", { id: copy.id, done: false });
    expect((await notes())[0].body).toBe("✅ 뭐 구상하기 (오래 걸림)");
  });
});
