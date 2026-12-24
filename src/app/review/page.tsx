import Link from "next/link";
import { clickStatus, kst } from "@/components/ClickReview";
import ReviewReset from "@/components/ReviewReset";
import { MAX_SESSIONS } from "@/lib/config";
import { estimateCost } from "@/lib/reviewText";
import { isReviewer, reviewEnabled } from "@/lib/reviewAuth";
import { getStore } from "@/lib/store";
import { WINDOW_LABEL, type Session } from "@/lib/types";

export const dynamic = "force-dynamic";

function status(s: Session): string {
  if (s.click && !s.report) return clickStatus(s);
  if (s.flagged === "misuse") return "오용으로 중단";
  if (s.phase === "complete") return s.report ? "초안 완료" : "종료(초안 없음)";
  if (s.phase === "finalizing") return "초안 만드는 중";
  if (s.phase === "interview") return `인터뷰 중 · ${WINDOW_LABEL[s.currentWindow]}`;
  return "시작 전";
}

export default async function ReviewHome({ searchParams }: { searchParams: Promise<{ error?: string }> }) {
  const { error } = await searchParams;

  if (!reviewEnabled()) {
    return (
      <div className="app">
        <div className="q-title">검토 화면이 꺼져 있어요</div>
        <div className="q-sub">환경변수 REVIEW_PASSWORD를 설정하면 켜져요.</div>
      </div>
    );
  }

  if (!(await isReviewer())) {
    return (
      <div className="app" style={{ paddingTop: 60 }}>
        <div className="q-title">검토 화면</div>
        <div className="q-sub">운영자만 볼 수 있어요.</div>
        <form method="post" action="/api/review/login">
          <input className="text-input" type="password" name="password" placeholder="비밀번호" autoFocus />
          {error && <div className="error-text">비밀번호가 맞지 않아요.</div>}
          <div style={{ height: 14 }} />
          <button className="btn-primary" type="submit">
            들어가기
          </button>
        </form>
      </div>
    );
  }

  const openedAt = new Date().toISOString(); // 이 뒤에 시작한 사람은 전체 삭제에서 뺀다
  const store = getStore();
  const all = (await store.list()).reverse(); // 최근 것이 위로
  const rows = await Promise.all(all.map(async (s) => ({ s, contact: await store.getContact(s.id) })));
  const total = rows.reduce((n, r) => n + estimateCost(r.s.usage), 0);

  // 클릭형 인터뷰 요약
  const clicks = all.flatMap((s) => (s.click ? [s.click] : []));
  const finished = clicks.filter((c) => c.jobs);
  const scores = finished.flatMap((c) => (c.feedbackScore ? [c.feedbackScore] : []));
  const coreCount = new Map<string, number>();
  for (const c of finished) for (const k of c.cores ?? []) if (k.confirmed) coreCount.set(k.core, (coreCount.get(k.core) ?? 0) + 1);
  const topCores = [...coreCount].sort((a, b) => b[1] - a[1]);

  return (
    <div className="app">
      <div className="eyebrow">검토 화면</div>
      <div className="q-title">참가자 {rows.length}명 / 최대 {MAX_SESSIONS}명</div>
      <div className="q-sub">누적 AI 사용 비용 추정 ${total.toFixed(2)} (콘솔 실제 청구와 다를 수 있어요)</div>
      {clicks.length > 0 && (
        <div className="card" style={{ marginTop: 18, fontSize: 14, lineHeight: 1.8 }}>
          시작 {clicks.length}명 → 대상 고름 {clicks.filter((c) => c.targets.length).length}명 → 경험 말함 {clicks.filter((c) => c.experiences.length).length}명 → 결과 봄{" "}
          {finished.length}명
          <br />
          나 같은 정도: {scores.length ? `평균 ${(scores.reduce((a, b) => a + b, 0) / scores.length).toFixed(1)}점 / 7점 (${scores.length}명 답함)` : "아직 답한 사람 없음"}
          {topCores.length > 0 && (
            <>
              <br />
              확정 코어: {topCores.map(([k, n]) => `${k} ${n}`).join(", ")}
            </>
          )}
        </div>
      )}
      <div style={{ marginTop: 18 }}>
        {rows.length === 0 && <div className="q-note">아직 참가자가 없어요.</div>}
        {rows.map(({ s, contact }) => (
          <Link key={s.id} href={`/review/${s.id}`} style={{ textDecoration: "none", color: "inherit" }}>
            <div className="card" style={{ marginBottom: 10 }}>
              <div style={{ display: "flex", justifyContent: "space-between", gap: 8, flexWrap: "wrap" }}>
                <b style={{ fontSize: 15 }}>{status(s)}</b>
                <span style={{ fontSize: 12.5, color: "var(--dim)" }}>{kst(s.createdAt)}</span>
              </div>
              {s.click?.jobs && (
                <div style={{ marginTop: 6, fontSize: 14, lineHeight: 1.6 }}>
                  코어 {s.click.cores?.filter((k) => k.confirmed).map((k) => k.core).join(", ") || "확정 없음"}
                  <br />
                  끌린 직업 {s.click.jobs.filter((j) => j.reaction === "like").map((j) => j.name).join(", ") || "표시 없음"}
                </div>
              )}
              <div className="q-note" style={{ marginTop: 6 }}>
                나이대 {s.profile?.ageBand ?? "-"} · 이메일 {contact ? "받음" : s.emailSubmitted ? "받음(삭제됨)" : "없음"} · AI {s.usage?.calls ?? 0}회 · 약 $
                {estimateCost(s.usage).toFixed(2)}
                {s.flagged === "budget" ? " · ⚠ 총량 상한에 걸림" : ""}
              </div>
            </div>
          </Link>
        ))}
      </div>
      <ReviewReset count={rows.length} before={openedAt} />
    </div>
  );
}
