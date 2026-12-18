import { fireEvent, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import App from "./App";
import { mockBackend } from "./api/mock";
import { useApp } from "./store";
import { cardFontSize } from "./components/WorkRoom";
import { todayKey } from "./lib/dates";
import type { Project } from "./types";

const project = (id: string, name: string, extra: Partial<Project> = {}): Project => {
  const sortOrder = extra.sortOrder ?? 1;
  return {
    id,
    name,
    tagId: null,
    goal: "",
    memo: "",
    status: "active",
    deadline: null,
    sortOrder,
    completedAt: null,
    createdAt: "",
    updatedAt: "",
    // 기본은 만든 순서대로 첫 줄에 1x1
    gridX: sortOrder - 1,
    gridY: 0,
    gridW: 1,
    gridH: 1,
    ...extra,
  };
};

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
        project("p1", "Ceph 프로젝트", { tagId: "tag-job", goal: "클러스터 구축", deadline: "2027-01-31" }),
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
        project("p1", "A"),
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
    // 다음 할 일은 2칸 이상 카드에 보인다
    mockBackend.reset({ projects: [project("p1", "Ceph", { gridW: 2 })] });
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
        project("p1", "A"),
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

  it("보류한 프로젝트도 자리는 그대로이고 보류 표시가 붙는다 (F-62)", async () => {
    mockBackend.reset({
      projects: [project("p1", "A", { status: "paused" }), project("p2", "B", { sortOrder: 2 })],
    });
    await openWorkRoom();
    const list = await screen.findByRole("list", { name: "프로젝트 목록" });
    const names = within(list).getAllByRole("button", { name: /열기$/ }).map((el) => el.getAttribute("aria-label"));
    expect(names).toEqual(["A 열기", "B 열기"]);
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

  it("카드 크기에 따라 보여주는 내용이 늘어난다", async () => {
    mockBackend.reset({
      projects: [
        project("p1", "작은", { goal: "작은 목표" }),
        project("p2", "넓은", { goal: "넓은 목표", gridX: 1, gridW: 2 }),
        project("p3", "큰", { goal: "큰 목표", gridX: 3, gridW: 3, gridH: 2 }),
      ],
      projectTasks: ["p1", "p2", "p3"].flatMap((pid) =>
        [1, 2, 3].map((n) => ({ id: `${pid}-${n}`, projectId: pid, title: `${pid} 할 일 ${n}`, done: false, sortOrder: n, createdAt: "", updatedAt: "" })),
      ),
    });
    await openWorkRoom();
    const card = (name: string) => screen.getByRole("button", { name: `${name} 열기` });
    await screen.findByRole("button", { name: "작은 열기" });
    // 1x1: 이름만
    expect(within(card("작은")).queryByText("다음 할 일")).not.toBeInTheDocument();
    // 2x1: 다음 할 일과 진행률, 목표는 아직 없음
    expect(within(card("넓은")).getByText("p2 할 일 1")).toBeInTheDocument();
    expect(within(card("넓은")).getByRole("progressbar")).toBeInTheDocument();
    expect(within(card("넓은")).queryByText("넓은 목표")).not.toBeInTheDocument();
    // 3x2: 목표와 남은 할 일까지
    expect(within(card("큰")).getByText("큰 목표")).toBeInTheDocument();
    const rest = within(within(card("큰")).getByRole("list", { name: "큰 남은 할 일" })).getAllByRole("listitem");
    expect(rest.map((li) => li.textContent)).toEqual(["·p3 할 일 2", "·p3 할 일 3"]);
  });

  // jsdom 에서는 너비를 잴 수 없어 대시보드가 840px 로 그려진다 → 한 칸 140px
  const CELL = 140;
  const dragBy = (el: Element, dx: number, dy: number) => {
    fireEvent.pointerDown(el, { button: 0, pointerId: 1, clientX: 50, clientY: 50 });
    fireEvent.pointerMove(el, { pointerId: 1, clientX: 50 + dx / 2, clientY: 50 + dy / 2 });
    fireEvent.pointerMove(el, { pointerId: 1, clientX: 50 + dx, clientY: 50 + dy });
    fireEvent.pointerUp(el, { pointerId: 1, clientX: 50 + dx, clientY: 50 + dy });
  };
  const savedGrid = async () =>
    Object.fromEntries(
      (await mockBackend.call<Project[]>("list_projects")).map((p) => [p.name, [p.gridX, p.gridY, p.gridW, p.gridH]]),
    );

  it("카드를 끌어 옮기면 겹친 카드가 아래로 밀리고, 자리가 저장된다 (F-59, F-60)", async () => {
    mockBackend.reset({ projects: [project("p1", "A"), project("p2", "B", { sortOrder: 2 })] });
    const user = await openWorkRoom();
    const a = await screen.findByRole("button", { name: "A 열기" });
    // A 를 오른쪽으로 한 칸 → B 자리
    dragBy(a, CELL, 0);
    await screen.findByRole("button", { name: "A 열기" });
    await expect.poll(savedGrid).toEqual({ A: [1, 0, 1, 1], B: [1, 1, 1, 1] });
    // 끌기 뒤에는 상세가 열리지 않는다
    expect(screen.queryByRole("region", { name: "A 상세" })).not.toBeInTheDocument();
    // 그냥 누르면 상세가 열린다
    await user.click(screen.getByRole("button", { name: "A 열기" }));
    expect(screen.getByRole("region", { name: "A 상세" })).toBeInTheDocument();
  });

  it("오른쪽 아래 손잡이를 끌어 크기를 바꾼다. 최대 3x3 (F-58)", async () => {
    mockBackend.reset({ projects: [project("p1", "A"), project("p2", "B", { sortOrder: 2 })] });
    await openWorkRoom();
    const a = await screen.findByRole("button", { name: "A 열기" });
    const handle = a.parentElement!.querySelector('[title="끌어서 크기 바꾸기"]')!;
    dragBy(handle, CELL * 5, CELL * 5);
    await expect.poll(savedGrid).toEqual({ A: [0, 0, 3, 3], B: [1, 3, 1, 1] });
  });

  it("오래 손대지 않은 프로젝트 카드는 연하고, 마지막 작업 날짜를 달 단위로 보여준다 (F-47, F-48)", async () => {
    const ago = (days: number) => new Date(Date.now() - days * 86_400_000).toISOString();
    mockBackend.reset({
      projects: [
        project("p1", "새 일", { tagId: "tag-job", createdAt: ago(1) }),
        project("p2", "묵은 일", { tagId: "tag-job", sortOrder: 2, createdAt: ago(75) }),
      ],
    });
    await openWorkRoom();
    const fresh = await screen.findByRole("button", { name: "새 일 열기" });
    const old = screen.getByRole("button", { name: "묵은 일 열기" });
    expect(fresh.style.background).not.toBe(old.style.background);
    expect(within(old).getByText("2달 전")).toBeInTheDocument();
    expect(within(fresh).getByTitle("마지막 작업 날짜").textContent).toBe("1일 전");
  });

  it("작업 기록을 쓰면 최신이 위에 오고, 카드의 마지막 작업 날짜가 기록 날짜로 바뀐다 (F-46, F-47)", async () => {
    mockBackend.reset({
      projects: [project("p1", "Ceph", { createdAt: new Date(Date.now() - 90 * 86_400_000).toISOString() })],
      projectNotes: [
        { id: "n1", projectId: "p1", date: "2026-11-01", body: "OSD 3개 붙임", createdAt: "2026-11-01T00:00:00Z", updatedAt: "" },
      ],
    });
    const user = await openWorkRoom();
    await user.click(await screen.findByRole("button", { name: "Ceph 열기" }));

    await user.click(screen.getByRole("button", { name: "+ 기록 쓰기" }));
    const form = screen.getByRole("group", { name: "새 작업 기록" });
    expect(within(form).getByLabelText("기록 날짜")).toHaveValue(todayKey());
    await user.type(within(form).getByLabelText("기록 내용"), "CRUSH map 확인{Enter}다음엔 RGW");
    await user.keyboard("{Control>}{Enter}{/Control}");

    const list = await screen.findByRole("list", { name: "작업 기록 목록" });
    const items = within(list).getAllByRole("listitem");
    expect(items[0]).toHaveTextContent("CRUSH map 확인");
    expect(items[0].querySelector("p")!.textContent).toBe("CRUSH map 확인\n다음엔 RGW");
    expect(items[1]).toHaveTextContent("OSD 3개 붙임");

    await user.click(screen.getByRole("button", { name: "업무 방으로 돌아가기" }));
    expect(within(screen.getByRole("button", { name: "Ceph 열기" })).getByTitle("마지막 작업 날짜")).toHaveTextContent("오늘");
  });

  it("작업 기록을 고치고 지울 수 있다", async () => {
    mockBackend.reset({
      projects: [project("p1", "Ceph")],
      projectNotes: [{ id: "n1", projectId: "p1", date: "2026-12-01", body: "처음", createdAt: "", updatedAt: "" }],
    });
    const user = await openWorkRoom();
    await user.click(await screen.findByRole("button", { name: "Ceph 열기" }));
    await user.click(screen.getByRole("button", { name: "12월 1일 (화) 기록 수정" }));
    const field = screen.getByLabelText("기록 내용");
    await user.clear(field);
    await user.type(field, "고친 기록");
    await user.click(screen.getByRole("button", { name: "저장" }));
    expect(await screen.findByText("고친 기록")).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "12월 1일 (화) 기록 삭제" }));
    await user.click(screen.getByRole("button", { name: "삭제" }));
    expect(await screen.findByText(/한 줄 남겨 두면/)).toBeInTheDocument();
  });

  it("3x3 카드에는 가장 최근 작업 기록이 보인다", async () => {
    mockBackend.reset({
      projects: [project("p1", "Ceph", { gridW: 3, gridH: 3 })],
      projectNotes: [
        { id: "n1", projectId: "p1", date: "2026-12-01", body: "옛 기록", createdAt: "", updatedAt: "" },
        { id: "n2", projectId: "p1", date: "2026-12-10", body: "새 기록", createdAt: "", updatedAt: "" },
      ],
    });
    await openWorkRoom();
    const card = await screen.findByRole("button", { name: "Ceph 열기" });
    expect(within(card).getByTitle("가장 최근 작업 기록")).toHaveTextContent("새 기록");
    expect(within(card).queryByText("옛 기록")).not.toBeInTheDocument();
  });

  it("링크를 추가하면 주소에 맞는 아이콘이 붙고, 누르면 브라우저로 연다 (F-49~F-51)", async () => {
    const open = vi.spyOn(window, "open").mockImplementation(() => null);
    mockBackend.reset({ projects: [project("p1", "Ceph")] });
    const user = await openWorkRoom();
    await user.click(await screen.findByRole("button", { name: "Ceph 열기" }));

    await user.click(screen.getByRole("button", { name: "+ 링크 추가" }));
    const form = screen.getByRole("group", { name: "새 링크" });
    await user.type(within(form).getByLabelText("링크 주소"), "github.com/me/ceph");
    expect(within(form).getByRole("alert")).toHaveTextContent("http:// 또는 https://");
    expect(within(form).getByRole("button", { name: "저장" })).toBeDisabled();
    await user.clear(within(form).getByLabelText("링크 주소"));
    await user.type(within(form).getByLabelText("링크 주소"), "https://github.com/me/ceph");
    await user.type(within(form).getByLabelText("링크 이름"), "repo{Enter}");

    await user.click(screen.getByRole("button", { name: "+ 링크 추가" }));
    await user.type(screen.getByLabelText("링크 주소"), "https://docs.google.com/document/d/1{Enter}");

    const list = await screen.findByRole("list", { name: "링크 목록" });
    await within(list).findByRole("button", { name: "docs.google.com/document/d/1 열기" });
    const repo = within(list).getByRole("button", { name: "repo 열기" });
    expect(within(repo).getByRole("img", { name: "GitHub" })).toBeInTheDocument();
    expect(within(list).getByRole("img", { name: "구글 드라이브" })).toBeInTheDocument();

    await user.click(repo);
    expect(open).toHaveBeenCalledWith("https://github.com/me/ceph", "_blank", "noopener");
    open.mockRestore();
  });

  it("2x2 이상 카드에는 링크 아이콘이 있고, 누르면 상세를 거치지 않고 바로 연다", async () => {
    const open = vi.spyOn(window, "open").mockImplementation(() => null);
    mockBackend.reset({
      projects: [project("p1", "큰", { gridW: 2, gridH: 2 }), project("p2", "작은", { gridX: 2 })],
      projectLinks: [
        { id: "l1", projectId: "p1", name: "노션", url: "https://www.notion.so/x", sortOrder: 1, createdAt: "", updatedAt: "" },
        { id: "l2", projectId: "p2", name: "repo", url: "https://github.com/x", sortOrder: 1, createdAt: "", updatedAt: "" },
      ],
    });
    const user = await openWorkRoom();
    await user.click(await screen.findByRole("button", { name: "노션 열기" }));
    expect(open).toHaveBeenCalledWith("https://www.notion.so/x", "_blank", "noopener");
    expect(screen.queryByRole("region", { name: "큰 상세" })).not.toBeInTheDocument();
    // 1x1 카드에는 링크가 없다
    expect(screen.queryByRole("button", { name: "repo 열기" })).not.toBeInTheDocument();
    open.mockRestore();
  });

  it("카드 글자는 클수록 조금 커지지만, 창이 넓어도 과하게 커지지 않는다", () => {
    const at = (w: number, h: number, cell: number) => cardFontSize({ x: 0, y: 0, w, h }, cell);
    expect(at(1, 1, 140)).toBe(14);
    expect(at(3, 3, 140)).toBe(17.4);
    // 칸이 아주 커도 1x1 은 15px, 3x3 은 18.6px 까지
    expect(at(1, 1, 400)).toBe(15);
    expect(at(3, 3, 400)).toBe(18.6);
    expect(at(1, 1, 100)).toBe(13);
  });
});
