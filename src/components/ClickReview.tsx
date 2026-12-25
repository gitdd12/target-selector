import Link from "next/link";
import { estimateCost } from "@/lib/reviewText";
import type { Session } from "@/lib/types";

// 운영자 화면(/review): 클릭형 인터뷰 참가자 한 명의 답과 결과. 읽기만 한다.
const box = { background: "var(--card)", borderRadius: 16, padding: "16px 18px", marginTop: 12 } as const;
const line = { fontSize: 14, lineHeight: 1.7, color: "var(--ink-soft)", overflowWrap: "anywhere" } as const;
const dim = { color: "var(--dim)" } as const;

export const FIT: Record<string, string> = { "잘 맞음": "상", "어느 정도": "중", 약함: "하" };
export const kst = (iso: string) => new Date(iso).toLocaleString("ko-KR", { timeZone: "Asia/Seoul", dateStyle: "short", timeStyle: "short" });

export function clickStatus(s: Session): string {
  const c = s.click;
  if (!c) return "";
  if (c.jobs) return "결과까지 봄";
  if (c.jobsError) return "직업 찾기 오류";
  if (c.experiences.length) return `인터뷰 중 · 경험 ${c.experiences.length}개`;
  return c.targets.length ? "대상만 고름" : "시작만 함";
}

export default function ClickReview({ s }: { s: Session }) {
  const c = s.click!;
  const jobs = c.jobs ?? [];
  const reaction = (r?: string) => (r === "like" ? "👍 끌려요" : r === "dislike" ? "👎 안 끌려요" : "표시 안 함");
  return (
    <div className="app report">
      <Link href="/review" style={{ fontSize: 13, color: "var(--dim)" }}>
        ← 목록
      </Link>
      <div className="q-title" style={{ marginTop: 10 }}>
        {clickStatus(s)}
      </div>
      <div className="q-sub">
        {kst(s.createdAt)} 시작 · AI {s.usage?.calls ?? 0}회 · 약 ${estimateCost(s.usage).toFixed(2)}
      </div>

      <div style={box}>
        <div className="eyebrow">이 결과가 얼마나 나 같나요?</div>
        <div style={line}>
          <b>{c.feedbackScore ? `7점 중 ${c.feedbackScore}점` : c.feedback === "yes" ? "나 같아요" : c.feedback === "no" ? "아니에요" : "답 안 함"}</b>
          {c.feedbackNote && ` · ${c.feedbackNote}`}
        </div>
      </div>

      <div style={box}>
        <div className="eyebrow">코어</div>
        {!c.cores?.length && <div style={{ ...line, ...dim }}>아직 없음</div>}
        {c.cores?.map((k) => (
          <div key={k.core} style={line}>
            <b>{k.core}</b> {k.confirmed ? "확정" : "잠정"} · {k.signals.join(", ")}
          </div>
        ))}
      </div>

      <div style={box}>
        <div className="eyebrow">직업</div>
        {!jobs.length && <div style={{ ...line, ...dim }}>아직 없음</div>}
        {jobs.map((j) => (
          <div key={j.soc} style={{ ...line, marginTop: 8 }}>
            <b>{j.name}</b> · 일치도 {FIT[j.fit] ?? j.fit} · {j.core} · {reaction(j.reaction)}
            <br />
            {j.reason}
            {j.shape && <span style={dim}> / {j.shape}</span>}
          </div>
        ))}
        {!!c.rejected?.length && (
          <div style={{ ...line, marginTop: 12 }}>
            <b>안 끌려서 바꾼 직업</b> (다시 찾기 {c.refinds ?? 0}번): {c.rejected.map((j) => j.name).join(", ")}
          </div>
        )}
        {c.refindNote && <div style={{ ...line, ...dim }}>AI가 짐작한 점: {c.refindNote}</div>}
      </div>

      <div style={box}>
        <div className="eyebrow">끌리는 대상</div>
        <div style={line}>{c.targets.join(", ") || "아직 없음"}</div>
      </div>

      {c.experiences.map((e, i) => {
        const picked = new Set(e.picks.filter((p) => !p.custom).map((p) => p.core));
        const rest = e.options.filter((o) => !picked.has(o.core));
        return (
          <div key={i} style={box}>
            <div className="eyebrow">
              경험 {i + 1}
              {e.title && ` · ${e.title}`}
            </div>
            <div style={{ ...line, color: "var(--ink)" }}>{e.text}</div>
            {e.raw && (
              <details style={{ ...line, ...dim }}>
                <summary>원래 쓴 글</summary>
                {e.raw}
              </details>
            )}
            {e.skipped && <div style={line}>→ 잘 모르겠어요</div>}
            {e.picks.map((p, n) => (
              <div key={n} style={{ ...line, marginTop: 8 }}>
                <b>✓ {p.text}</b> ({p.core}
                {p.custom ? ", 직접 입력" : ""})
                <br />
                {p.voluntary === "self" ? "스스로 더 함" : p.voluntary === "required" ? "해야 해서 함" : "시켜서였는지 답 없음"} · 다른 데서도: {p.repeat?.join(", ") || "없음"}
                {p.repeatOk === false && " (이 코어와 다른 행동이라 반복으로 안 셈)"}
              </div>
            ))}
            {rest.length > 0 && (
              <details style={{ ...line, ...dim, marginTop: 8 }}>
                <summary>안 고른 보기 {rest.length}개</summary>
                {rest.map((o) => (
                  <div key={o.core}>
                    {o.text} ({o.core})
                  </div>
                ))}
              </details>
            )}
          </div>
        );
      })}
    </div>
  );
}
