import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it } from "vitest";
import App from "./App";
import { mockBackend } from "./api/mock";
import { useApp } from "./store";
import { todayKey } from "./lib/dates";
import type { Project } from "./types";

const project = (id: string, name: string, extra: Partial<Project> = {}): Project => ({
  id,
  name,
  tagId: null,
  goal: "",
  memo: "",
  status: "active",
  deadline: null,
  sortOrder: 1,
  completedAt: null,
  createdAt: "",
  updatedAt: "",
  ...extra,
});

beforeEach(() => {
  mockBackend.reset();
  useApp.setState({
    tab: "calendar",
    openProjectId: null,
    archiveOpen: false,
    view: "month",
    detailId: null,
    tagFilter: null,
    form: null,
    periodForm: null,
    projectForm: null,
    selectedDate: todayKey(),
    googleSkipped: true,
  });
});

async function openWorkRoom() {
  const user = userEvent.setup();
  render(<App />);
  await user.click(await screen.findByRole("tab", { name: "업무 방" }));
  return user;
}

describe("업무 방", () => {
  it("프로젝트를 만들면 태그와 함께 카드로 보인다 (F-34, F-35)", async () => {
    const user = await openWorkRoom();
    await user.click(screen.getByRole("button", { name: "+ 프로젝트 추가" }));
    const dialog = screen.getByRole("dialog", { name: "프로젝트 추가" });
    await user.type(within(dialog).getByLabelText(/이름/), "Ceph 프로젝트");
    await user.type(within(dialog).getByLabelText("한 줄 목표"), "클러스터 구축");
    await user.click(within(dialog).getByRole("radio", { name: "취업" }));
    await user.click(within(dialog).getByRole("button", { name: "추가" }));

    const list = await screen.findByRole("list", { name: "프로젝트 목록" });
    expect(within(list).getByText("Ceph 프로젝트")).toBeInTheDocument();
    expect(within(list).getByText("[취업]")).toBeInTheDocument();
  });

  it("이름 없이는 추가할 수 없다", async () => {
    const user = await openWorkRoom();
    await user.click(screen.getByRole("button", { name: "+ 프로젝트 추가" }));
    expect(within(screen.getByRole("dialog")).getByRole("button", { name: "추가" })).toBeDisabled();
  });

  it("카드를 누르면 상세가 열리고, 돌아가기·업무 방 탭으로 대시보드에 돌아온다", async () => {
    mockBackend.reset({
      projects: [
        {
          id: "p1",
          name: "Ceph 프로젝트",
          tagId: "tag-job",
          goal: "클러스터 구축",
          memo: "",
          status: "active",
          deadline: "2027-01-31",
          sortOrder: 1,
          completedAt: null,
          createdAt: "",
          updatedAt: "",
        },
      ],
    });
    const user = await openWorkRoom();
    await user.click(await screen.findByRole("button", { name: "Ceph 프로젝트 열기" }));
    const detail = screen.getByRole("region", { name: "Ceph 프로젝트 상세" });
    expect(within(detail).getByText("마감일 2027-01-31 (일)")).toBeInTheDocument();
    expect(within(detail).getByRole("region", { name: "하위 할 일" })).toBeInTheDocument();

    await user.click(within(detail).getByRole("button", { name: "업무 방으로 돌아가기" }));
    expect(screen.getByRole("list", { name: "프로젝트 목록" })).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Ceph 프로젝트 열기" }));
    await user.click(screen.getByRole("tab", { name: "업무 방" }));
    expect(screen.getByRole("list", { name: "프로젝트 목록" })).toBeInTheDocument();
  });

  it("상세에서 프로젝트를 지우면 대시보드로 돌아간다 (F-38)", async () => {
    mockBackend.reset({
      projects: [
        { id: "p1", name: "A", tagId: null, goal: "", memo: "", status: "active", deadline: null, sortOrder: 1, completedAt: null, createdAt: "", updatedAt: "" },
      ],
    });
    const user = await openWorkRoom();
    await user.click(await screen.findByRole("button", { name: "A 열기" }));
    await user.click(screen.getByRole("button", { name: "수정" }));
    const dialog = screen.getByRole("dialog", { name: "프로젝트 수정" });
    await user.click(within(dialog).getByRole("button", { name: "삭제" }));
    await user.click(within(dialog).getByRole("button", { name: "삭제" }));
    expect(await screen.findByText(/첫 프로젝트를 만들어 보세요/)).toBeInTheDocument();
  });

  it("하위 할 일을 추가·완료하면 다음 할 일과 진행률이 바뀐다 (F-39~F-41)", async () => {
    mockBackend.reset({
      projects: [
        { id: "p1", name: "Ceph", tagId: null, goal: "", memo: "", status: "active", deadline: null, sortOrder: 1, completedAt: null, createdAt: "", updatedAt: "" },
      ],
    });
    const user = await openWorkRoom();
    expect(await screen.findByText("다음 할 일을 정해보세요")).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Ceph 열기" }));
    const input = screen.getByRole("textbox", { name: "새 하위 할 일" });
    await user.type(input, "뭐 구상하기{Enter}");
    await user.type(input, "OSD 붙이기{Enter}");
    const list = await screen.findByRole("list", { name: "하위 할 일 목록" });
    await within(list).findByText("OSD 붙이기");
    expect(within(list).getByText("다음 할 일")).toBeInTheDocument();

    await user.click(within(list).getByRole("checkbox", { name: "뭐 구상하기 완료" }));
    // 완료해도 자리는 그대로, 다음 할 일은 두 번째 항목으로
    const titles = within(list).getAllByRole("checkbox").map((el) => el.getAttribute("aria-label"));
    expect(titles).toEqual(["뭐 구상하기 완료", "OSD 붙이기 완료"]);
    expect(screen.getByRole("progressbar", { name: "진행률" })).toHaveAttribute("aria-valuenow", "50");

    await user.click(screen.getByRole("button", { name: "업무 방으로 돌아가기" }));
    expect(await screen.findByText("OSD 붙이기")).toBeInTheDocument();
    expect(screen.getByText("1/2")).toBeInTheDocument();
  });

  it("하위 할 일 제목을 더블 클릭해 고치고, 지울 수 있다", async () => {
    mockBackend.reset({
      projects: [
        { id: "p1", name: "A", tagId: null, goal: "", memo: "", status: "active", deadline: null, sortOrder: 1, completedAt: null, createdAt: "", updatedAt: "" },
      ],
      projectTasks: [{ id: "t1", projectId: "p1", title: "구상", done: false, sortOrder: 1, createdAt: "", updatedAt: "" }],
    });
    const user = await openWorkRoom();
    await user.click(await screen.findByRole("button", { name: "A 열기" }));
    // 한 번 누르는 것으로는 고치기가 열리지 않는다
    await user.click(screen.getByRole("button", { name: "구상" }));
    expect(screen.queryByRole("textbox", { name: "구상 제목" })).not.toBeInTheDocument();
    await user.dblClick(screen.getByRole("button", { name: "구상" }));
    const field = screen.getByRole("textbox", { name: "구상 제목" });
    await user.clear(field);
    await user.type(field, "자세히 구상{Enter}");
    expect(await screen.findByRole("button", { name: "자세히 구상" })).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "자세히 구상 삭제" }));
    expect(await screen.findByText(/프로젝트 안에서 할 일을 여기에 모아요/)).toBeInTheDocument();
  });

  it("완료하면 보관함으로 가고, 다시 진행하면 대시보드로 돌아온다 (F-36, F-37)", async () => {
    mockBackend.reset({ projects: [project("p1", "Ceph"), project("p2", "운영체제", { sortOrder: 2 })] });
    const user = await openWorkRoom();
    await user.click(await screen.findByRole("button", { name: "Ceph 열기" }));
    await user.click(screen.getByRole("radio", { name: "완료" }));
    expect(await screen.findByText(/보관함에 있어요/)).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "업무 방으로 돌아가기" }));
    expect(screen.queryByRole("button", { name: "Ceph 열기" })).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "운영체제 열기" })).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "보관함 1" }));
    const archive = screen.getByRole("list", { name: "완료한 프로젝트" });
    expect(within(archive).getByText("Ceph")).toBeInTheDocument();
    await user.click(within(archive).getByRole("button", { name: "다시 진행" }));
    expect(await screen.findByText("아직 완료한 프로젝트가 없어요.")).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "업무 방으로 돌아가기" }));
    expect(screen.getByRole("button", { name: "Ceph 열기" })).toBeInTheDocument();
  });

  it("보류한 프로젝트는 진행 중 뒤에 보류 표시와 함께 나온다", async () => {
    mockBackend.reset({
      projects: [project("p1", "A", { status: "paused" }), project("p2", "B", { sortOrder: 2 })],
    });
    await openWorkRoom();
    const list = await screen.findByRole("list", { name: "프로젝트 목록" });
    const names = within(list).getAllByRole("button").map((el) => el.getAttribute("aria-label"));
    expect(names).toEqual(["B 열기", "A 열기"]);
    expect(within(list).getByText("보류")).toBeInTheDocument();
  });

  it("보관함에서 직접 지울 수 있다", async () => {
    mockBackend.reset({ projects: [project("p1", "끝난 일", { status: "done", completedAt: "2026-12-01T00:00:00Z" })] });
    const user = await openWorkRoom();
    await user.click(await screen.findByRole("button", { name: "보관함 1" }));
    await user.click(screen.getByRole("button", { name: "삭제" }));
    await user.click(screen.getByRole("button", { name: "삭제" }));
    expect(await screen.findByText("아직 완료한 프로젝트가 없어요.")).toBeInTheDocument();
  });

  it("메모는 칸 밖을 누르면 저장되고, 다시 열어도 남아 있다 (F-63)", async () => {
    mockBackend.reset({ projects: [project("p1", "Ceph")] });
    const user = await openWorkRoom();
    await user.click(await screen.findByRole("button", { name: "Ceph 열기" }));
    expect(screen.getByRole("region", { name: "작업 기록" })).toBeInTheDocument();

    await user.type(screen.getByRole("textbox", { name: "메모" }), "발표는 1월 말{Enter}- 슬라이드는 드라이브에");
    await user.click(screen.getByRole("region", { name: "하위 할 일" }));
    await user.click(screen.getByRole("button", { name: "업무 방으로 돌아가기" }));
    await user.click(screen.getByRole("button", { name: "Ceph 열기" }));
    expect(screen.getByRole("textbox", { name: "메모" })).toHaveValue("발표는 1월 말\n- 슬라이드는 드라이브에");
    expect((await mockBackend.call<{ memo: string }[]>("list_projects"))[0].memo).toBe("발표는 1월 말\n- 슬라이드는 드라이브에");
  });

  it("메모를 크게 보고, 쓰던 글을 그대로 이어 쓴 뒤 작게 돌아온다", async () => {
    mockBackend.reset({ projects: [project("p1", "Ceph", { memo: "처음 메모" })] });
    const user = await openWorkRoom();
    await user.click(await screen.findByRole("button", { name: "Ceph 열기" }));
    const memo = screen.getByRole("textbox", { name: "메모" });
    await user.type(memo, " 이어서");

    await user.click(screen.getByRole("button", { name: "메모 크게 보기" }));
    expect(screen.getByRole("region", { name: "메모" }).className).toContain("absolute");
    // 같은 칸이 커진 것이라 쓰던 글이 그대로 있다
    expect(screen.getByRole("textbox", { name: "메모" })).toHaveValue("처음 메모 이어서");

    await user.keyboard("{Escape}");
    expect(screen.getByRole("button", { name: "메모 크게 보기" })).toBeInTheDocument();
    expect(screen.getByRole("region", { name: "메모" }).className).not.toContain("absolute");
  });
});
