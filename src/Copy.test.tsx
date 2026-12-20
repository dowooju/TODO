import { render, screen, waitFor, within } from "@testing-library/react";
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
    panelProjectId: null,
    notice: null,
  });
});

const tasks = () => mockBackend.call<Task[]>("list_tasks");
const notes = () => mockBackend.call<ProjectNote[]>("list_project_notes");

const paused: Project = { ...project, id: "p2", name: "운영체제 공부", tagId: "tag-study", status: "paused", gridX: 1 };
const done: Project = { ...project, id: "p3", name: "끝난 프로젝트", status: "done", gridX: 2 };

function renderCalendar() {
  mockBackend.reset({
    projects: [project, paused, done],
    projectTasks: [sub("s1", "뭐 구상하기", 1), { ...sub("s2", "OSD 붙이기", 2), done: true }, sub("s3", "CRUSH map 확인", 3)],
  });
  useApp.setState({ tab: "calendar", view: "week", selectedDate: "2026-12-23" });
  const user = userEvent.setup();
  render(<App />);
  return user;
}

describe("내 달력의 업무 방 할 일 패널 (F-42, F-42a)", () => {
  it("진행 중·보류 프로젝트를 남은 할 일 수와 함께 보여주고, 누르면 끝나지 않은 할 일만 펼친다", async () => {
    const user = renderCalendar();
    const panel = await screen.findByRole("complementary", { name: "업무 방 할 일" });
    await within(panel).findByRole("button", { name: /Ceph 프로젝트/ });
    expect(within(panel).getAllByRole("button").map((b) => b.textContent)).toEqual(["▸Ceph 프로젝트2", "▸운영체제 공부보류0"]);

    await user.click(within(panel).getByRole("button", { name: /Ceph 프로젝트/ }));
    const list = within(panel).getByRole("list", { name: "Ceph 프로젝트 남은 할 일" });
    expect(within(list).getAllByRole("listitem").map((li) => li.textContent)).toEqual(["뭐 구상하기", "CRUSH map 확인"]);

    // 다른 프로젝트를 누르면 그것만 펼친다. 다시 누르면 접힌다
    await user.click(within(panel).getByRole("button", { name: /운영체제 공부/ }));
    expect(within(panel).queryByRole("list", { name: "Ceph 프로젝트 남은 할 일" })).not.toBeInTheDocument();
    await user.click(within(panel).getByRole("button", { name: /운영체제 공부/ }));
    expect(within(panel).queryByRole("list", { name: /남은 할 일$/ })).not.toBeInTheDocument();
  });

  it("태그로 걸러 보는 중이면 그 태그의 프로젝트만 보인다", async () => {
    useApp.setState({ tagFilter: "tag-study" });
    renderCalendar();
    const panel = await screen.findByRole("complementary", { name: "업무 방 할 일" });
    await within(panel).findByRole("button", { name: /운영체제 공부/ });
    expect(within(panel).queryByRole("button", { name: /Ceph/ })).not.toBeInTheDocument();
  });

  it("업무 방에는 Ctrl+C 복사나 달력에 복사 버튼이 없다", async () => {
    const user = userEvent.setup();
    render(<App />);
    const list = await screen.findByRole("list", { name: "하위 할 일 목록" });
    await user.click(within(list).getByRole("button", { name: "뭐 구상하기" }));
    await user.keyboard("{Control>}c{/Control}");
    expect(screen.queryByRole("button", { name: /달력에 복사/ })).not.toBeInTheDocument();
    expect(screen.queryByText(/복사했어요/)).not.toBeInTheDocument();
  });

  it("놓은 날짜로 복사하면 프로젝트 알약과 함께 생기고, 원본은 그대로 남는다", async () => {
    const user = renderCalendar();
    await screen.findByRole("complementary", { name: "업무 방 할 일" });
    await useApp.getState().copyProjectTaskTo("s1", "2026-12-23");

    expect((await tasks())[0]).toMatchObject({ title: "뭐 구상하기", date: "2026-12-23", tagId: "tag-job", projectId: "p1" });
    expect(await screen.findByText('12월 23일에 "뭐 구상하기" 추가했어요')).toBeInTheDocument();
    const item = await screen.findByRole("button", { name: "뭐 구상하기 상세 보기" });
    expect(within(item).getByText("Ceph 프로젝트")).toBeInTheDocument();

    // 달력에서 체크해도 업무 방의 원본은 체크되지 않는다 (F-43)
    await user.click(within(item).getByRole("checkbox", { name: "뭐 구상하기 완료" }));
    await waitFor(async () => expect((await tasks())[0].done).toBe(true));
    const subs = await mockBackend.call<ProjectTask[]>("list_project_tasks");
    expect(subs.find((t) => t.id === "s1")?.done).toBe(false);

    // 상세의 프로젝트 이름을 누르면 업무 방의 그 프로젝트로
    await user.click(item);
    await user.click(screen.getByRole("button", { name: "Ceph 프로젝트 ›" }));
    expect(useApp.getState()).toMatchObject({ tab: "work", openProjectId: "p1" });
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
