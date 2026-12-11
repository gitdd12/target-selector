"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import type { PublicSession } from "@/lib/public";

// 검사 뒤 화면들(질문흐름 v0.35, 코어후보_지시문_v0.md "요약판 화면"):
//  QuizGate     — 검사 페이지(public/quiz.html)로 보낸다
//  ChoiceScreen — [인터뷰까지 하고 더 정확한 결과 받기](기본) / [결과 먼저 보기]
//  SummaryView  — 요약판: 코어 후보(근거 성향 칩) · 유리한 환경 · 끌리는 대상 · 접힌 성향 막대 · 인터뷰 버튼
//  ResultWait   — 인터뷰가 끝나고 결과지를 만드는 동안

export function QuizGate({ id }: { id: string }) {
  const href = `/quiz.html?sid=${encodeURIComponent(id)}`;
  useEffect(() => {
    window.location.replace(href);
  }, [href]);
  return (
    <div className="app fade-in">
      <div className="q-sub">검사 화면으로 이동하는 중…</div>
      <div style={{ height: 14 }} />
      <a href={href}>
        <button className="btn-primary">검사 시작하기</button>
      </a>
    </div>
  );
}

function CandidatesWaiting({ error, onRetry, onSkip }: { error: boolean; onRetry: () => void; onSkip?: () => void }) {
  if (error) {
    return (
      <div className="card" style={{ marginTop: 18 }}>
        <div className="q-sub" style={{ marginTop: 0 }}>코어 후보를 만들지 못했어요.</div>
        <div style={{ height: 12 }} />
        <button className="btn-primary" onClick={onRetry}>
          다시 시도하기
        </button>
        {onSkip && (
          <button className="skip-link" onClick={onSkip}>
            후보 없이 인터뷰 시작하기
          </button>
        )}
      </div>
    );
  }
  return (
    <div className="card wait-card" style={{ marginTop: 18 }}>
      <span className="spinner" aria-hidden />
      <span>검사 결과로 코어 후보를 만들고 있어요. 1분쯤 걸려요.</span>
    </div>
  );
}

export function ChoiceScreen({
  s,
  onChoose,
  onRetry,
  error,
}: {
  s: PublicSession;
  onChoose: (c: "results" | "interview") => Promise<void>;
  onRetry: () => void;
  error: string;
}) {
  // 인터뷰를 골랐는데 후보가 아직이면 기다렸다가 다 되면 바로 시작한다
  const [wantInterview, setWantInterview] = useState(false);
  const starting = useRef(false);
  const ready = !s.candidatesPending;

  function start() {
    if (starting.current) return;
    starting.current = true;
    onChoose("interview").finally(() => {
      starting.current = false;
    });
  }

  useEffect(() => {
    if (!wantInterview || !ready || s.candidatesError || starting.current) return;
    starting.current = true;
    onChoose("interview").finally(() => {
      starting.current = false;
    });
  }, [wantInterview, ready, s.candidatesError, onChoose]);

  return (
    <div className="app fade-in">
      <div className="eyebrow">검사 완료</div>
      <div className="q-title">
        수고했어요!
        <br />
        이제 어떻게 할까요?
      </div>
      <div className="q-sub">
        검사만으로는 성향에서 나온 &lsquo;방향&rsquo;까지 알 수 있어요. 실제로 했던 경험을 이야기하면 진짜 코어와 그에 맞는 직업까지 찾아
        드려요.
      </div>

      <div className="choice-list">
        <button className="choice main" disabled={wantInterview} onClick={() => setWantInterview(true)}>
          <span className="t">인터뷰까지 하고 더 정확한 결과 받기</span>
          <span className="d">경험 이야기 2개 · 15~20분 · 코어, 맞는 직업, 해 볼 일까지</span>
        </button>
        <button className="choice" disabled={wantInterview} onClick={() => onChoose("results")}>
          <span className="t">결과 먼저 보기</span>
          <span className="d">성향으로 본 코어 후보와 잘 맞는 환경. 본 다음에도 인터뷰를 할 수 있어요</span>
        </button>
      </div>

      {wantInterview && (
        <CandidatesWaiting
          error={s.candidatesError}
          onRetry={onRetry}
          onSkip={start}
        />
      )}
      {error && <div className="error-text">{error}</div>}
    </div>
  );
}

function Bars({ bars }: { bars: { axis: string; name: string; score: number }[] }) {
  return (
    <div className="tbars">
      <div className="tbar-scale">
        <span>낮음 −5</span>
        <span>0</span>
        <span>+5 높음</span>
      </div>
      {bars.map((b) => {
        const w = (Math.min(5, Math.abs(b.score)) / 5) * 50;
        const left = b.score >= 0 ? 50 : 50 - w;
        return (
          <div className="tbar-row" key={b.axis}>
            <span className="nm">{b.name}</span>
            <span className="track">
              <i className={b.score < 0 ? "neg" : ""} style={{ left: `${left}%`, width: `${w}%` }} />
            </span>
            <span className="val">
              {b.score > 0 ? "+" : ""}
              {b.score.toFixed(1)}
            </span>
          </div>
        );
      })}
      <div className="q-note" style={{ marginTop: 10 }}>
        아직 다른 사람들과 비교한 위치가 아니라, 내 답의 평균을 옮긴 참고값이에요.
      </div>
    </div>
  );
}

export function SummaryView({
  s,
  onInterview,
  onRetry,
  error,
}: {
  s: PublicSession;
  onInterview: () => Promise<void>;
  onRetry: () => void;
  error: string;
}) {
  const [busy, setBusy] = useState(false);
  const t = s.trait;
  if (!t) {
    return (
      <div className="app fade-in">
        <div className="q-title">결과를 정리하고 있어요</div>
        <CandidatesWaiting error={s.candidatesError} onRetry={onRetry} />
        {error && <div className="error-text">{error}</div>}
      </div>
    );
  }
  const conds: [string, string[]][] = [
    ["꼭 있으면 좋은 것", t.conditions.need],
    ["피하면 좋은 것", t.conditions.avoid],
    ["잘 견디는 것", t.conditions.tolerate],
  ];
  return (
    <div className="app fade-in summary">
      <div className="eyebrow">검사 결과 · 시험판</div>
      <h2 className="sum-h">나의 코어 후보</h2>
      <ol className="cand-list">
        {t.candidates.map((c, i) => (
          <li key={i} className="cand">
            <div className="core">{c.core}</div>
            <div className="chips-row">
              <span className="lbl">근거 성향</span>
              {c.chips.map((x) => (
                <span className="tchip" key={x}>
                  {x}
                </span>
              ))}
            </div>
          </li>
        ))}
      </ol>
      <div className="q-note" style={{ marginTop: 8 }}>
        성격 점수로 본 방향이에요. 인터뷰를 하면 실제 경험으로 더 구체적인 코어를 찾아요.
      </div>

      <h2 className="sum-h">이런 환경에서 유리해요</h2>
      <div className="cond-grid">
        {conds
          .filter(([, xs]) => xs.length > 0)
          .map(([label, xs]) => (
            <div className="cond" key={label}>
              <div className="lbl">{label}</div>
              <ul>
                {xs.map((x) => (
                  <li key={x}>{x}</li>
                ))}
              </ul>
            </div>
          ))}
      </div>

      <h2 className="sum-h">끌리는 대상</h2>
      <div className="targets-bar" style={{ marginTop: 0 }}>
        <div className="row">
          {t.objects.map((o) => (
            <span className="tag" key={o.name}>
              {o.name}
            </span>
          ))}
        </div>
      </div>

      <details className="trait-detail">
        <summary>내 성향 조각 자세히 보기</summary>
        <Bars bars={t.bars} />
      </details>

      <div style={{ height: 22 }} />
      <button
        className="btn-primary"
        disabled={busy}
        onClick={() => {
          setBusy(true);
          onInterview().finally(() => setBusy(false));
        }}
      >
        {busy ? "준비 중…" : "인터뷰로 진짜 코어와 맞는 직업 찾기"}
      </button>
      <div className="q-note" style={{ textAlign: "center" }}>
        경험 이야기 2개 · 15~20분
      </div>
      {error && <div className="error-text">{error}</div>}
    </div>
  );
}

export function ResultWait({ id, ready }: { id: string; ready: boolean }) {
  const href = `/r/${encodeURIComponent(id)}`;
  const router = useRouter();
  useEffect(() => {
    if (ready) router.push(href);
  }, [ready, href, router]);
  return (
    <div className="app fade-in">
      <div className="q-title">결과를 만들고 있어요</div>
      <div className="q-sub">
        이야기를 바탕으로 코어를 정리하고 맞는 직업을 찾는 중이에요. 몇 분 걸릴 수 있어요. 다 되면 이 화면이 결과로 바뀌어요.
      </div>
      <div className="card wait-card" style={{ marginTop: 18 }}>
        <span className="spinner" aria-hidden />
        <span>창을 닫아도 괜찮아요. 이 주소로 다시 들어오면 결과를 볼 수 있어요.</span>
      </div>
      {ready && (
        <a href={href}>
          <button className="btn-primary" style={{ marginTop: 16 }}>
            결과 보기
          </button>
        </a>
      )}
    </div>
  );
}
