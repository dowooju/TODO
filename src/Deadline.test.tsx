import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it } from "vitest";
import App from "./App";
import { mockBackend } from "./api/mock";
import { useApp } from "./store";
import type { Period, Project } from "./types";

const periods = () => mockBackend.call<Period[]>("list_periods");
const input = (deadline: string | null, name = "Ceph 프로젝트") => ({ name, tagId: "tag-job", goal: "", deadline });

beforeEach(() => {
  mockBackend.reset();
  useApp.setState({
    tab: "calendar",
    openProjectId: null,
    archiveOpen: false,
    view: "month",
    month: new Date(2030, 11, 1),
    detailId: null,
    tagFilter: null,
    form: null,
    periodForm: null,
    projectForm: null,
    googleSkipped: true,
    panelProjectId: null,
    notice: null,
  });
});

describe("프로젝트 마감 주간 (F-53~F-55)", () => {
  it("마감일을 넣으면 마감일 6일 전부터 7일 동안 태그 색 기간 일정이 생기고, 바꾸면 따라가고, 지우면 사라진다", async () => {
    const p = await mockBackend.call<Project>("create_project", { input: input("2030-12-31") });
    expect(await periods()).toMatchObject([
      { title: "Ceph 프로젝트 마감 주간", startDate: "2030-12-25", endDate: "2030-12-31", tagId: "tag-job", projectId: p.id },
    ]);

    await mockBackend.call("update_project", { id: p.id, input: input("2031-01-03", "Ceph") });
    expect(await periods()).toMatchObject([{ title: "Ceph 마감 주간", startDate: "2030-12-28", endDate: "2031-01-03" }]);

    await mockBackend.call("update_project", { id: p.id, input: input(null, "Ceph") });
    expect(await periods()).toHaveLength(0);
  });

  it("완료하면 아직 안 지난 마감 주간은 지우고, 지난 것은 남긴다. 프로젝트를 지우면 함께 지운다", async () => {
    const upcoming = await mockBackend.call<Project>("create_project", { input: input("2999-12-31", "다가오는") });
    const past = await mockBackend.call<Project>("create_project", { input: input("2000-01-10", "지난") });
    await mockBackend.call("set_project_status", { id: upcoming.id, status: "done" });
    await mockBackend.call("set_project_status", { id: past.id, status: "done" });
    expect((await periods()).map((x) => x.title)).toEqual(["지난 마감 주간"]);

    await mockBackend.call("delete_project", { id: past.id });
    expect(await periods()).toHaveLength(0);
  });

  it("달력에서 고치거나 지울 수 없고, 누르면 그 프로젝트로 간다", async () => {
    const p = await mockBackend.call<Project>("create_project", { input: input("2030-12-31") });
    const [week] = await periods();
    await expect(mockBackend.call("delete_period", { id: week.id })).rejects.toMatch("프로젝트의 마감일");
    await expect(
      mockBackend.call("update_period", { id: week.id, input: { title: "x", startDate: "2030-12-01", endDate: "2030-12-02", tagId: null } }),
    ).rejects.toMatch("프로젝트의 마감일");

    const user = userEvent.setup();
    render(<App />);
    await user.click(await screen.findByRole("button", { name: /^기간 일정 Ceph 프로젝트 마감 주간/ }));
    await waitFor(() => expect(useApp.getState()).toMatchObject({ tab: "work", openProjectId: p.id, periodForm: null }));
  });
});
