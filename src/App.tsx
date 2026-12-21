import { useEffect } from "react";
import { onDataChanged, onGoogleAuthChanged } from "./api";
import { DndProvider } from "./components/dnd";
import { LoginScreen } from "./components/LoginScreen";
import { MonthCalendar } from "./components/MonthCalendar";
import { PeriodFormModal } from "./components/PeriodFormModal";
import { ProjectFormModal } from "./components/ProjectFormModal";
import { ProjectTasksPanel } from "./components/ProjectTasksPanel";
import { SomedayPanel } from "./components/SomedayPanel";
import { TaskDetail } from "./components/TaskDetail";
import { TaskFormModal } from "./components/TaskFormModal";
import { Timetable } from "./components/Timetable";
import { TopBar } from "./components/TopBar";
import { WeekView } from "./components/WeekView";
import { WorkRoom } from "./components/WorkRoom";
import { useApp } from "./store";

export default function App() {
  const { load, loadGoogle, google, googleSkipped, error, clearError, notice, showNotice } = useApp();

  useEffect(() => {
    load();
    loadGoogle();
    const offData = onDataChanged(() => load());
    const offAuth = onGoogleAuthChanged(() => loadGoogle());
    return () => {
      offData.then((fn) => fn());
      offAuth.then((fn) => fn());
    };
  }, [load, loadGoogle]);

  useEffect(() => {
    if (!error) return;
    const t = setTimeout(clearError, 4000);
    return () => clearTimeout(t);
  }, [error, clearError]);

  useEffect(() => {
    if (!notice) return;
    const t = setTimeout(() => showNotice(null), 3000);
    return () => clearTimeout(t);
  }, [notice, showNotice]);

  // 구글 로그인은 필수 (F-23). 클라이언트 ID 없이 빌드한 개발용 앱에서만 건너뛸 수 있다.
  const needsLogin = google !== null && !google.loggedIn && !(googleSkipped && !google.configured);

  return (
    <>
      {google === null ? null : needsLogin ? <LoginScreen /> : <MainScreen />}
      {notice && !error && (
        <div
          role="status"
          className="fixed bottom-5 left-1/2 z-50 -translate-x-1/2 rounded-lg bg-gray-800 px-4 py-2 text-sm text-white shadow-lg"
        >
          {notice}
        </div>
      )}
      {error && (
        <div
          role="alert"
          className="fixed bottom-5 left-1/2 z-50 -translate-x-1/2 rounded-lg bg-gray-800 px-4 py-2 text-sm text-white shadow-lg"
        >
          {error}
        </div>
      )}
    </>
  );
}

function MainScreen() {
  const { tab, view, detailId } = useApp();
  return (
    <div className="flex h-full flex-col">
      <TopBar />
      {tab === "timetable" ? (
        <main className="min-h-0 flex-1 overflow-y-auto p-6">
          <Timetable />
        </main>
      ) : tab === "work" ? (
        // 업무 방에는 언젠가 패널 없이 대시보드가 창 너비를 다 쓴다
        <main className="min-h-0 flex-1 p-6">
          <WorkRoom />
        </main>
      ) : (
      <DndProvider>
        <main className="flex min-h-0 flex-1 gap-6 p-6">
          <div className="relative min-w-0 flex-1">{view === "month" ? <MonthCalendar /> : <WeekView />}</div>
          {/* 위 7: 언젠가 할 일, 아래 3: 업무 방 할 일. 상세가 열려 있으면 두 패널 자리를 대신한다 (F-4) */}
          <div className="flex w-[300px] shrink-0 flex-col gap-3">
            {detailId ? (
              <div className="min-h-0 flex-1">
                <TaskDetail taskId={detailId} />
              </div>
            ) : (
              <>
                <div className="min-h-0 flex-[7]">
                  <SomedayPanel />
                </div>
                <div className="min-h-0 flex-[3]">
                  <ProjectTasksPanel />
                </div>
              </>
            )}
          </div>
        </main>
      </DndProvider>
      )}
      <TaskFormModal />
      <PeriodFormModal />
      <ProjectFormModal />
    </div>
  );
}
