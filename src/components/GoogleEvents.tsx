import { gcalId } from "../store";
import type { GoogleEvent } from "../types";
import { useTaskDraggable } from "./dnd";

/** 구글 캘린더 일정 색 (파랑). 할 일 카드와 같은 모양에 색만 다르게 쓴다 */
export const GOOGLE_PALETTE = { bg: "#e4ecfb", border: "#b4c9ef", text: "#3b67b8" };

function timeRange(e: GoogleEvent) {
  return e.startTime ? `${e.startTime}${e.endTime ? ` – ${e.endTime}` : ""}` : "종일";
}

/** 체크박스 자리에 들어가는 구글 일정 표시 (완료 체크가 없는 일정이라 동그라미) */
export function GoogleMark({ size = 16 }: { size?: number }) {
  return (
    <span
      aria-hidden
      className="flex shrink-0 items-center justify-center"
      style={{ width: size, height: size }}
    >
      <span className="rounded-full" style={{ width: size * 0.62, height: size * 0.62, background: GOOGLE_PALETTE.text }} />
    </span>
  );
}

/** 주간 체크리스트 안의 구글 일정 카드. 내용은 읽기 전용이고, 끌어서 순서만 바꿀 수 있다 */
export function GoogleEventItem({ event, date }: { event: GoogleEvent; date: string }) {
  const { dragRef, dragProps, dragStyle, isDragging } = useTaskDraggable(gcalId(event.id), date);
  return (
    // 할 일 카드와 같은 구조: 바깥 li 는 목록 간격·끌기, 안쪽 div 가 카드 (li 에 margin 을 주면 목록 간격이 덮여 붙어 버린다)
    <li
      ref={dragRef}
      {...dragProps}
      aria-label={`${event.summary} (구글 캘린더 일정)`}
      title="구글 캘린더 일정이에요. 끌어서 순서를 바꿀 수 있고, 내용 수정은 구글 캘린더에서 해요."
      style={dragStyle}
      className={isDragging ? "relative z-10 opacity-40" : ""}
    >
      <div
        className="flex cursor-grab items-start gap-1.5 rounded-lg px-4 py-3 text-[15px]"
        style={{ background: GOOGLE_PALETTE.bg, border: `1px solid ${GOOGLE_PALETTE.border}`, margin: 1 }}
      >
        <span className="mt-[3px]">
          <GoogleMark />
        </span>
        <span className="min-w-0 flex-1 break-words">
          <span className="font-bold" style={{ color: GOOGLE_PALETTE.text }}>
            [구글]
          </span>{" "}
          {event.summary}
        </span>
        <span className="mt-0.5 shrink-0 text-xs text-gray-500">{timeRange(event)}</span>
      </div>
    </li>
  );
}
