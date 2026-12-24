"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";

// 참가자 기록 전체 삭제. 실수로 누르지 않게 '삭제'를 직접 적어야 눌린다.
export default function ReviewReset({ count, before }: { count: number; before: string }) {
  const router = useRouter();
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState("");

  async function reset() {
    setBusy(true);
    setMsg("");
    try {
      const res = await fetch("/api/review/reset", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ confirm: text.trim(), before }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.message ?? "지우지 못했어요.");
      setMsg(`${data.deleted}명 기록을 지웠어요.`);
      setText("");
      router.refresh();
    } catch (e) {
      setMsg(e instanceof Error ? e.message : "지우지 못했어요.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <details style={{ marginTop: 28, fontSize: 14, lineHeight: 1.7 }}>
      <summary style={{ color: "var(--dim)", cursor: "pointer" }}>참가자 기록 전체 삭제</summary>
      <p style={{ margin: "10px 0" }}>
        지금 보이는 <b>{count}명</b>의 답과 결과, 이메일을 모두 지워요. <b>되돌릴 수 없어요.</b> 지우려면 아래에 <b>삭제</b>라고 적어 주세요.
      </p>
      <input className="text-input" placeholder="삭제" value={text} onChange={(e) => setText(e.target.value)} />
      <button className="btn-primary" style={{ marginTop: 10 }} disabled={busy || text.trim() !== "삭제" || count === 0} onClick={reset}>
        {busy ? "지우는 중…" : `${count}명 기록 지우기`}
      </button>
      {msg && <p style={{ marginTop: 10 }}>{msg}</p>}
    </details>
  );
}
