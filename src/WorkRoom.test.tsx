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
});
