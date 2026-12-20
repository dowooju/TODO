import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it } from "vitest";
import App from "./App";
import { mockBackend } from "./api/mock";
import { useApp } from "./store";
import { todayKey } from "./lib/dates";
import type { Task } from "./types";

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

beforeEach(() => {
  useApp.setState({
    view: "month",
    detailId: null,
    tagFilter: null,
    form: null,
    periodForm: null,
    selectedDate: todayKey(),
    googleSkipped: true,
  });
});

describe("App", () => {
  it("날짜를 누르면 체크리스트가 열리고, 완료해도 순서가 유지된다", async () => {
    const today = todayKey();
    mockBackend.reset({
      tasks: [
        task("과제 제출", 1, { date: today, tagId: "tag-hw", dueTime: "23:59", description: "테스트 케이스 확인" }),
        task("장보기", 2, { date: today }),
      ],
    });
    const user = userEvent.setup();
    render(<App />);

    await user.click(await screen.findByRole("button", { name: new RegExp(`${today} 할 일 2개`) }));
    const list = await screen.findByRole("region", { name: "주간 체크리스트" });

    await user.click(within(list).getByRole("checkbox", { name: "과제 제출 완료" }));
    const titles = within(list)
      .getAllByRole("button", { name: /상세 보기$/ })
      .map((el) => el.getAttribute("aria-label"));
    expect(titles).toEqual(["과제 제출 상세 보기", "장보기 상세 보기"]);

    // 항목을 누르면 오른쪽 패널이 상세로 바뀐다
    await user.click(within(list).getByRole("button", { name: "장보기 상세 보기" }));
    expect(screen.getByRole("complementary", { name: "할 일 상세" })).toBeInTheDocument();
    expect(screen.queryByRole("complementary", { name: "언젠가 할 일" })).not.toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "✕ 닫기" }));
    expect(screen.getByRole("complementary", { name: "언젠가 할 일" })).toBeInTheDocument();
  });

  it("월간 칸에 [태그] 제목이 보이고, 선택한 날짜를 다시 누르면 월간 달력으로 돌아간다", async () => {
    const today = todayKey();
    mockBackend.reset({ tasks: [task("토익 공부하기", 1, { date: today, tagId: "tag-study" })] });
    const user = userEvent.setup();
    render(<App />);

    const cell = await screen.findByRole("button", { name: new RegExp(`${today} 할 일 1개`) });
    expect(within(cell).getByText("[공부]")).toBeInTheDocument();
    expect(within(cell).getByText("토익 공부하기")).toBeInTheDocument();

    await user.click(cell);
    await user.click(await screen.findByRole("button", { name: `${today} 선택` }));
    expect(await screen.findByRole("region", { name: "월간 달력" })).toBeInTheDocument();
  });

  it("상세 설명을 더블클릭하면 그 자리에서 고칠 수 있다", async () => {
    const today = todayKey();
    mockBackend.reset({ tasks: [task("장보기", 1, { date: today, description: "우유" })] });
    useApp.setState({ view: "week", selectedDate: today });
    const user = userEvent.setup();
    render(<App />);

    await user.click(await screen.findByRole("button", { name: "장보기 상세 보기" }));
    await user.dblClick(screen.getByText("우유"));
    const box = screen.getByRole("textbox", { name: "상세 설명 수정" });
    await user.type(box, ", 계란{Control>}{Enter}{/Control}");
    expect(await screen.findByText("우유, 계란")).toBeInTheDocument();
  });

  it("언젠가 할 일의 '오늘 하기'를 누르면 오늘 날짜로 옮겨진다 (F-12)", async () => {
    mockBackend.reset({ tasks: [task("동생이랑 게임하기", 1)] });
    const user = userEvent.setup();
    render(<App />);

    const panel = await screen.findByRole("complementary", { name: "언젠가 할 일" });
    await within(panel).findByText("동생이랑 게임하기");
    await user.click(within(panel).getByRole("button", { name: "오늘 하기" }));

    expect(await screen.findByRole("button", { name: new RegExp(`${todayKey()} 할 일 1개`) })).toBeInTheDocument();
    expect(within(panel).queryByText("동생이랑 게임하기")).not.toBeInTheDocument();
  });

  it("언젠가 할 일에는 체크박스가 없고, 휴지통을 누르면 한 번 더 물은 뒤 지운다 (F-12a)", async () => {
    mockBackend.reset({ tasks: [task("동생이랑 게임하기", 1), task("책 읽기", 2)] });
    const user = userEvent.setup();
    render(<App />);

    const panel = await screen.findByRole("complementary", { name: "언젠가 할 일" });
    await within(panel).findByText("동생이랑 게임하기");
    expect(within(panel).queryByRole("checkbox")).not.toBeInTheDocument();

    // 취소하면 그대로 남는다
    await user.click(within(panel).getByRole("button", { name: "동생이랑 게임하기 삭제" }));
    await user.click(within(panel).getByRole("button", { name: "취소" }));
    expect(within(panel).getByText("동생이랑 게임하기")).toBeInTheDocument();
    expect(within(panel).queryByRole("button", { name: "삭제" })).not.toBeInTheDocument();

    // 삭제를 누르면 그 할 일만 지워진다
    await user.click(within(panel).getByRole("button", { name: "동생이랑 게임하기 삭제" }));
    await user.click(within(panel).getByRole("button", { name: "삭제" }));
    await waitFor(() => expect(within(panel).queryByText("동생이랑 게임하기")).not.toBeInTheDocument());
    expect(within(panel).getByText("책 읽기")).toBeInTheDocument();
    expect(useApp.getState().tasks.map((t) => t.id)).toEqual(["책 읽기"]);
  });
});

describe("기간 일정", () => {
  it("범위를 고르면 제목을 적어 추가하고, 달력에 끝나는 날 제목이 보인다", async () => {
    mockBackend.reset();
    const now = new Date();
    const ym = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}`;
    const user = userEvent.setup();
    render(<App />);
    await screen.findByRole("region", { name: "월간 달력" });

    // 끌기를 마치면 이 상태로 창이 열린다
    useApp.getState().openPeriodForm({ mode: "create", startDate: `${ym}-10`, endDate: `${ym}-13` });
    await user.type(await screen.findByLabelText(/제목/), "연주 휴가");
    await user.click(screen.getByRole("button", { name: "추가" }));

    const label = await screen.findByRole("button", { name: /기간 일정 연주 휴가/ });
    expect(label).toHaveAccessibleName(`기간 일정 연주 휴가 ${now.getMonth() + 1}/10 ~ ${now.getMonth() + 1}/13`);

    // 제목을 누르면 수정 창이 열리고 지울 수 있다
    await user.click(label);
    await user.click(await screen.findByRole("button", { name: "삭제" }));
    await user.click(screen.getByRole("button", { name: "삭제" }));
    expect(screen.queryByRole("button", { name: /기간 일정 연주 휴가/ })).not.toBeInTheDocument();
  });
});

describe("순서 바꾸기", () => {
  it("같은 날짜 안에서 순서를 바꿔도 다른 날 할 일 순서는 그대로다", async () => {
    mockBackend.reset({
      tasks: [task("a", 1, { date: "2026-12-01" }), task("x", 2, { date: "2026-12-02" }), task("b", 3, { date: "2026-12-01" })],
    });
    await useApp.getState().load();
    await useApp.getState().reorderTasks(["b", "a"]);
    expect(useApp.getState().tasks.map((t) => t.id)).toEqual(["b", "x", "a"]);
  });

  it("구글 일정도 할 일 사이로 순서를 옮길 수 있고, 월간 칸에도 같은 순서로 보인다", async () => {
    const today = todayKey();
    mockBackend.reset({
      tasks: [task("토익", 1, { date: today }), task("헬스", 2, { date: today })],
      googleEvents: [
        { id: "g1", summary: "민지 만나기", startDate: today, endDate: today, startTime: "18:00", endTime: null, htmlLink: null },
      ],
    });
    await useApp.getState().load();
    // 기본은 구글 일정이 먼저
    await useApp.getState().setDayOrder(today, ["토익", "gcal:g1", "헬스"]);
    render(<App />);

    const cell = await screen.findByRole("button", { name: new RegExp(`${today} 할 일 2개, 구글 일정 1개`) });
    const lines = within(cell).getAllByTitle(/./).map((el) => el.getAttribute("title"));
    expect(lines).toEqual(["토익", "18:00 민지 만나기 (구글 캘린더)", "헬스"]);
  });

  it("태그 순서를 바꾸면 언젠가 할 일 묶음 순서도 바뀐다", async () => {
    mockBackend.reset({ tasks: [task("공부1", 1, { tagId: "tag-study" }), task("생활1", 2, { tagId: "tag-life" })] });
    await useApp.getState().load();
    const ids = useApp.getState().tags.map((t) => t.id);
    await useApp.getState().reorderTags([ids[1], ids[0], ...ids.slice(2)]);
    render(<App />);
    const panel = await screen.findByRole("complementary", { name: "언젠가 할 일" });
    const titles = within(panel).getAllByRole("button", { name: /삭제$/ }).map((el) => el.getAttribute("aria-label"));
    expect(titles).toEqual(["생활1 삭제", "공부1 삭제"]);
  });
});

describe("구글 로그인 (F-23)", () => {
  it("클라이언트 ID 가 설정된 빌드에서 로그인하지 않았으면 로그인 화면을 보여준다", async () => {
    mockBackend.reset({ google: { configured: true, loggedIn: false, account: null } });
    useApp.setState({ googleSkipped: false });
    const user = userEvent.setup();
    render(<App />);

    await user.click(await screen.findByRole("button", { name: /Google 계정으로 로그인/ }));
    expect(await screen.findByRole("region", { name: "월간 달력" })).toBeInTheDocument();
  });

  it("클라이언트 ID 가 없는 개발 빌드는 건너뛸 수 있다", async () => {
    mockBackend.reset();
    useApp.setState({ googleSkipped: false });
    const user = userEvent.setup();
    render(<App />);

    await user.click(await screen.findByRole("button", { name: /구글 연동 없이 시작하기/ }));
    expect(await screen.findByRole("region", { name: "월간 달력" })).toBeInTheDocument();
  });
});
