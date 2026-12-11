"use client";

import { useState } from "react";
import type { ResultFeedback } from "@/lib/types";

// 최종 결과 아래 피드백(선택, 질문흐름 v0.35): 결과가 나와 얼마나 맞는지(동그라미 7개, 참고용) + "결과에 빠진 게 있나요?"
const SIZES = [34, 28, 22, 16, 22, 28, 34];

export default function FeedbackBox({ id, initial }: { id: string; initial: ResultFeedback | null }) {
  const [agree, setAgree] = useState<number | undefined>(initial?.agreement);
  const [missing, setMissing] = useState(initial?.missing ?? "");
  const [state, setState] = useState<"idle" | "sending" | "done">(initial ? "done" : "idle");
  const [error, setError] = useState("");

  async function send() {
    setState("sending");
    setError("");
    try {
      const res = await fetch(`/api/sessions/${encodeURIComponent(id)}/feedback`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ agreement: agree, missing }),
      });
      const d = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(d.message ?? "보내지 못했어요. 다시 시도해 주세요.");
      setState("done");
    } catch (e) {
      setError(e instanceof Error ? e.message : "보내지 못했어요.");
      setState("idle");
    }
  }

  return (
    <div className="card feedback-box">
      <div className="eyebrow">결과는 어땠나요? (선택)</div>
      <div className="q-sub" style={{ marginTop: 0 }}>
        이 결과가 나와 얼마나 맞는 것 같나요?
      </div>
      <div className="agree-dots" role="radiogroup" aria-label="맞는 정도">
        {SIZES.map((sz, i) => (
          <button
            key={i}
            type="button"
            role="radio"
            aria-checked={agree === i + 1}
            aria-label={`${i + 1}점`}
            className={agree === i + 1 ? "on" : ""}
            style={{ width: sz, height: sz }}
            onClick={() => {
              setAgree(i + 1);
              if (state === "done") setState("idle");
            }}
          />
        ))}
      </div>
      <div className="agree-lab">
        <span>안 맞아요</span>
        <span>반반</span>
        <span>잘 맞아요</span>
      </div>
      <div className="q-sub" style={{ marginTop: 18 }}>
        결과에 빠진 게 있나요?
      </div>
      <textarea
        value={missing}
        maxLength={2000}
        placeholder="예: 나는 불공정한 걸 정말 못 참는데 그런 게 안 나왔어요"
        onChange={(e) => {
          setMissing(e.target.value);
          if (state === "done") setState("idle");
        }}
      />
      <div style={{ height: 10 }} />
      <button className="btn-primary" disabled={state !== "idle" || (!agree && !missing.trim())} onClick={send}>
        {state === "done" ? "보냈어요. 고마워요!" : state === "sending" ? "보내는 중…" : "보내기"}
      </button>
      {error && <div className="error-text">{error}</div>}
    </div>
  );
}
