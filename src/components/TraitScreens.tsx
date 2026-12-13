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

// 검사를 마친 뒤 선택 창. 검사 페이지(quiz.html)에서는 마지막 화면 위에 같은 창이 뜨고, 이 화면은 그 뒤에 다시 들어온 경우에 보인다.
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
  // 인터뷰를 골랐는데 후보가 아직이면 기다렸다가 다 되면 바로 시작한다(후보 만들기가 실패했으면 후보 없이 시작)
  const [wantInterview, setWantInterview] = useState(false);
  const starting = useRef(false);
  const ready = !s.candidatesPending;

  useEffect(() => {
    if (!wantInterview || !ready || starting.current) return;
    starting.current = true;
    onChoose("interview").finally(() => {
      starting.current = false;
    });
  }, [wantInterview, ready, onChoose]);

  return (
    <>
      <div className="app choice-backdrop" aria-hidden>
        <div className="eyebrow">검사 완료</div>
        <div className="q-title">코어 찾기</div>
        <div className="q-sub">성향 52문항과 끌리는 대상 19개에 모두 답했어요.</div>
      </div>
      <div className="modal-back">
        <div className="modal-box" role="dialog" aria-modal="true" aria-labelledby="choice-title">
          <div className="modal-title" id="choice-title">
            수고했어요!
          </div>
          <button className="btn-primary" disabled={wantInterview} onClick={() => setWantInterview(true)}>
            인터뷰까지 하고 더 정확한 결과 받기
          </button>
          <button className="skip-link" disabled={wantInterview} onClick={() => onChoose("results")}>
            확정되지 않은 후보들 보기
          </button>
          {wantInterview && !ready && <div className="modal-wait">검사 결과로 코어 후보를 만들고 있어요. 1분쯤 걸려요…</div>}
          {s.candidatesError && !wantInterview && (
            <button className="skip-link" onClick={onRetry}>
              코어 후보 다시 만들기
            </button>
          )}
          {error && <div className="error-text">{error}</div>}
        </div>
      </div>
    </>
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

// 직무 적합도 숫자 카드의 초록 진하기(결과지 직업 목록과 같은 네 단계 느낌)
function fitTone(m: number) {
  return m >= 85 ? "g4" : m >= 70 ? "g3" : m >= 55 ? "g2" : "g1";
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
  const shortName = (n: string) => n.replace(/\s*\(.*\)$/, "");
  return (
    <div className="app fade-in summary">
      <section className="rintro">
        <div className="eyebrow">검사 결과 · 시험판</div>
        <div className="ri-body">
          <p className="ri-lead">좋아하고 잘하는 일,
            <br />그 이전에 있던 것은</p>
          <div className="ri-eq" aria-label="코어 곱하기 대상">
            <span className="ck">코어</span>
            <span className="x">×</span>
            <span className="ob">대상</span>
          </div>
          <p className="ri-text">
            둘이 만나는 곳에서
            <br />
            <b>좋아하는 일</b>과 <b>잘하는 일</b>이 생겨요.
          </p>
          <p className="ri-why">
            대상은 살면서 바뀌어도 코어는 잘 바뀌지 않는다고 봐요.
            <br />
            그래서 코어를 알면 언제든 맞는 일을 다시 찾을 수 있어요.
          </p>
        </div>
        <a className="ri-next" href="#result">
          내 결과 보기
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <path d="M6 9l6 6 6-6" />
          </svg>
        </a>
      </section>

      <section className="rhero" id="result">
        <h1 className="sum-title">당신의 결과지</h1>
        <div className="rh-pair">
        <div className="rh-slot dark">
          <span className="rh-label">
            코어 후보<small>무슨 일을 하든 자꾸 택하게 되는 나만의 방식</small>
          </span>
          {t.candidates.length > 1 ? (
            <ul className="rh-bullets">
              {t.candidates.map((c, i) => (
                <li key={i}>{c.core}</li>
              ))}
            </ul>
          ) : (
            <span className="rh-value">{t.candidates[0]?.core}</span>
          )}
        </div>
        <span className="rh-op">×</span>
        <div className="rh-slot">
          <span className="rh-label">
            대상<small>그 방식을 쓰고 싶은 곳</small>
          </span>
          <ul className={`rh-bullets${t.objects.length > 2 ? " rh-obj" : ""}`}>
            {t.objects.map((o) => (
              <li key={o.name}>{shortName(o.name)}</li>
            ))}
          </ul>
        </div>
        </div>
        {t.fit.length > 0 && (
          <>
            <span className="rh-op">=</span>
            <div className="rh-fit">
              <span className="rh-label">
                직업<small>내 코어가 그 직업의 핵심 업무와 얼마나 같은지</small>
              </span>
              <ul>
                {t.fit.map((j) => (
                  <li key={j.title}>
                    <span className="rh-job">
                      {j.title}
                      {j.en && <span className="en">{j.en}</span>}
                      {j.envNote && <em className="rh-envnote">{j.envNote}</em>}
                    </span>
                    <span className={`pct ${fitTone(j.match)}`}>{j.match}%</span>
                  </li>
                ))}
              </ul>
              <a className="rh-more" href="#cands">
                후보별로 자세히 보기 ↓
              </a>
            </div>
          </>
        )}
      </section>

      {(t.conditions.need.length > 0 || t.conditions.avoid.length > 0) && (
          <>
            <div className="rh-slot env rh-place">
              <span className="rh-label">같은 직업이라도 이런 자리를 고르세요</span>
              <ul className="rh-env">
                {t.conditions.need.slice(0, 2).map((x) => (
                  <li key={"n" + x} className="good">
                    {x}
                  </li>
                ))}
                {t.conditions.avoid.slice(0, 1).map((x) => (
                  <li key={"a" + x} className="avoid">
                    {x}
                  </li>
                ))}
              </ul>
            </div>
          </>
        )}
      <div className="cand-cards" id="cands">
        {t.candidates.map((c, i) => (
          <article className="ccard" key={i}>
            <div className="ccard-head">
              <span className="n">후보 {i + 1}</span>
            </div>
            {c.examples.length > 0 && (
              <ul className="exs">
                {c.examples.map((x) => (
                  <li key={x.object + x.text}>
                    <i className="otag">{shortName(x.object)}</i>
                    <span>{x.text}</span>
                  </li>
                ))}
              </ul>
            )}
            <p className={`cline${c.examples.length > 0 ? "" : " solo"}`}>
              <span className="cl">코어 :</span>
              <strong>{c.core}</strong>
            </p>
            {c.jobs.length > 0 && (
              <>
                <div className="sec">{c.jobs.some((j) => j.match != null) ? "직업" : "이런 일에서 쓰여요 (예시)"}</div>
                <div className="jobs">
                  {c.jobs.map((j) => (
                    <div className="job" key={j.title}>
                      {j.object && <span className="o">{shortName(j.object)}</span>}
                      <b>
                        {j.title}
                        {j.en && <span className="en">{j.en}</span>}
                        {j.essence && <small className="ess">{j.essence}</small>}
                      </b>
                      {j.match != null && <span className={`pct ${fitTone(j.match)}`}>{j.match}%</span>}
                    </div>
                  ))}
                </div>
              </>
            )}
            {(c.good || c.bad) && (
              <div className="fit">
                {c.good && (
                  <div className="g">
                    <span>잘 맞는 자리</span>
                    {c.good}
                  </div>
                )}
                {c.bad && (
                  <div className="b">
                    <span>힘든 자리</span>
                    {c.bad}
                  </div>
                )}
              </div>
            )}
          </article>
        ))}
      </div>

      <div className="confirm-box">
        <p>
          지금 결과는 <b>성향으로 추정</b>한 거예요.
          <br />
          실제 경험 이야기로 더 정확하게 파악할 수 있어요.
        </p>
        <button
          className="cta-big"
          disabled={busy}
          onClick={() => {
            setBusy(true);
            onInterview().finally(() => setBusy(false));
          }}
        >
          {busy ? "준비 중…" : "내 경험으로 확인하기"}
          <small>선택 · 약 10분</small>
        </button>
      </div>
      {error && <div className="error-text">{error}</div>}

      <details className="trait-detail">
        <summary>내 성향 조각 자세히 보기</summary>
        {t.candidates.map((c, i) => (
          <div className="chips-row" key={i}>
            <span className="lbl">후보 {i + 1} 근거 성향</span>
            {c.chips.map((x) => (
              <span className="tchip" key={x}>
                {x}
              </span>
            ))}
          </div>
        ))}
        <Bars bars={t.bars} />
        {t.conditions.tolerate.length > 0 && (
          <div className="q-note">잘 견디는 것: {t.conditions.tolerate.join(", ")}</div>
        )}
      </details>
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
