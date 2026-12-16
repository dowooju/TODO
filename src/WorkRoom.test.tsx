import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it } from "vitest";
import App from "./App";
import { mockBackend } from "./api/mock";
import { useApp } from "./store";
import { todayKey } from "./lib/dates";

beforeEach(() => {
  mockBackend.reset();
  useApp.setState({
    tab: "calendar",
    openProjectId: null,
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
    expect(within(list).getByText("클러스터 구축")).toBeInTheDocument();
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
        { id: "p1", name: "A", tagId: null, goal: "", status: "active", deadline: null, sortOrder: 1, completedAt: null, createdAt: "", updatedAt: "" },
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
});
