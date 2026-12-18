/**
 * 월간 달력에서 마우스가 올라가 있는 날짜 칸 (F-42 붙여넣을 날짜).
 * 마우스를 움직일 때마다 화면을 다시 그리지 않도록 스토어가 아니라 여기에 둔다.
 */
let hovered: string | null = null;

export function setHoveredDate(date: string | null) {
  hovered = date;
}

export function hoveredDate(): string | null {
  return hovered;
}
