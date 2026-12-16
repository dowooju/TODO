import { useEffect, useRef, useState } from "react";
import { useApp } from "../store";

/** 저장을 기다리는 시간. 이만큼 손을 멈추면 자동으로 저장한다 */
const SAVE_DELAY_MS = 700;

/**
 * 프로젝트 메모 (F-63): 날짜 없이 아무 말이나 적는 칸 하나.
 * 쓰다가 잠시 멈추거나 칸 밖을 누르면 자동으로 저장된다.
 * 바깥에서 데이터가 다시 불러와져도 쓰는 중인 글이 덮이지 않도록, 처음 열 때만 저장된 값을 가져온다.
 */
export function ProjectMemo({ projectId, initial }: { projectId: string; initial: string }) {
  const { setProjectMemo } = useApp();
  const [text, setText] = useState(initial);
  const saved = useRef(initial);
  const latest = useRef(text);
  latest.current = text;

  const save = () => {
    if (latest.current === saved.current) return;
    saved.current = latest.current;
    setProjectMemo(projectId, latest.current);
  };

  useEffect(() => {
    if (text === saved.current) return;
    const t = setTimeout(save, SAVE_DELAY_MS);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [text]);

  // 화면을 떠날 때 아직 저장 안 된 글을 저장한다
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => save, []);

  return (
    <textarea
      aria-label="메모"
      className="min-h-0 w-full flex-1 resize-none rounded-lg border border-[#ece3e6] bg-white px-3 py-2 text-sm leading-6 text-gray-800 outline-none placeholder:text-gray-400 focus:border-[var(--accent-line)] focus:ring-2 focus:ring-[var(--accent-soft)]"
      placeholder="이 프로젝트에 대해 생각나는 걸 자유롭게 적어요. 아이디어, 참고할 것, 아무 말이나!"
      value={text}
      onChange={(e) => setText(e.target.value)}
      onBlur={save}
    />
  );
}
