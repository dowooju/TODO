import { useApp } from "../store";
import { Menu } from "./Menu";

/** 상단 핑크 바. 가운데에 "내 달력"·"업무 방"·"시간표" 탭 (F-32) */
export function TopBar() {
  const { tab, pressCalendarTab, openWork, openTimetable } = useApp();

  return (
    <header className="relative flex h-14 shrink-0 items-center justify-center bg-brand-400 text-white">
      <Menu />

      <nav role="tablist" aria-label="화면" className="flex gap-1 rounded-full bg-white/15 p-1">
        <TabButton label="내 달력" active={tab === "calendar"} onClick={pressCalendarTab} />
        <TabButton label="업무 방" active={tab === "work"} onClick={openWork} />
        <TabButton label="시간표" active={tab === "timetable"} onClick={openTimetable} />
      </nav>
    </header>
  );
}

function TabButton({ label, active, onClick }: { label: string; active: boolean; onClick: () => void }) {
  return (
    <button
      type="button"
      role="tab"
      aria-selected={active}
      onClick={onClick}
      className={`rounded-full px-5 py-1 text-base font-bold transition-colors ${
        active ? "bg-white text-brand-500 shadow-sm" : "text-white/85 hover:bg-white/20"
      }`}
    >
      {label}
    </button>
  );
}
