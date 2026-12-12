"use client";

import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import type { PublicSession } from "@/lib/public";
import type { TargetSelection } from "@/lib/types";
import Chat from "./Chat";
import Complete from "./Complete";
import SituationPicker from "./SituationPicker";
import TargetPicker from "./TargetPicker";
import { ChoiceScreen, QuizGate, ResultWait, SummaryView } from "./TraitScreens";


async function api(path: string, init?: RequestInit) {
  const res = await fetch(path, { ...init, headers: { "Content-Type": "application/json", ...init?.headers } });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw Object.assign(new Error(data.message ?? "잠시 문제가 생겼어요. 다시 시도해주세요."), { code: data.error });
  return data;
}

export default function SessionApp({ id }: { id: string }) {
  const [s, setS] = useState<PublicSession | null>(null);
  const [missing, setMissing] = useState(false);
  const [error, setError] = useState("");
  const [sending, setSending] = useState(false);
  const [busy, setBusy] = useState(false);
  const [retry, setRetry] = useState(0);
  const running = useRef(false);

  const base = `/api/sessions/${id}`;

  useEffect(() => {
    api(base)
      .then(setS)
      .catch((e) => (e.code === "not_found" ? setMissing(true) : setError(e.message)));
  }, [base]);

  // 기다리는 동안 몇 초마다 다시 읽는다: 코어 후보를 만드는 중(검사 직후) / 결과지를 만드는 중(인터뷰 뒤)
  const waitingCandidates = Boolean(s && (s.phase === "choice" || s.phase === "summary") && s.candidatesPending);
  const waitingResult = Boolean(s && s.traitPath && s.situation && (s.phase === "finalizing" || (s.phase === "complete" && !s.resultReady)));
  useEffect(() => {
    if (!waitingCandidates && !waitingResult) return;
    const t = setInterval(
      () => {
        api(base)
          .then(setS)
          .catch(() => {});
      },
      waitingCandidates ? 3000 : 8000,
    );
    return () => clearInterval(t);
  }, [waitingCandidates, waitingResult, base]);

  const choosePath = useCallback(
    async (choice: "results" | "interview") => {
      setError("");
      try {
        setS(await api(`${base}/path`, { method: "POST", body: JSON.stringify({ choice }) }));
      } catch (e) {
        setError(e instanceof Error ? e.message : "잠시 문제가 생겼어요.");
      }
    },
    [base],
  );

  async function retryDerive() {
    setError("");
    try {
      setS(await api(`${base}/derive`, { method: "POST" }));
    } catch (e) {
      setError(e instanceof Error ? e.message : "잠시 문제가 생겼어요.");
    }
  }

  // 창이 끝나면 자동으로: 기록 정리 → 새 창. (앞 창의 대화는 새 창으로 넘어가지 않는다)
  // 결과지 단계는 situation 라우트가 응답한 뒤 서버가 뒤에서 끝까지 이어간다(runFinalize) —
  // 참가자 탭이 열려 있는지와 무관하게 끝나도록, 여기서 더 이상 /finalize를 반복 호출하지 않는다.
  useEffect(() => {
    if (!s || running.current) return;
    const advanceNow = s.phase === "interview" && s.awaitingAdvance;
    if (!advanceNow) return;

    running.current = true;
    const t = setTimeout(async () => {
      setError("");
      try {
        setS(await api(`${base}/advance`, { method: "POST" }));
      } catch (e) {
        setError(e instanceof Error ? e.message : "잠시 문제가 생겼어요.");
      } finally {
        running.current = false;
      }
    }, 1400); // 마무리 인사를 읽을 시간
    return () => {
      clearTimeout(t);
      running.current = false;
    };
  }, [s, base, retry]);

  const send = useCallback(
    async (text: string) => {
      setSending(true);
      setError("");
      // 내 말이 바로 보이도록 먼저 화면에 올린다
      setS((cur) =>
        cur ? { ...cur, messages: [...cur.messages, { role: "user", content: text, at: new Date().toISOString() }] } : cur,
      );
      try {
        setS(await api(`${base}/chat`, { method: "POST", body: JSON.stringify({ text }) }));
        return true;
      } catch (e) {
        setError(e instanceof Error ? e.message : "잠시 문제가 생겼어요.");
        // 실패한 말은 화면에서 빼고 입력창에 다시 남겨둔다
        setS((cur) => (cur ? { ...cur, messages: cur.messages.slice(0, -1) } : cur));
        return false;
      } finally {
        setSending(false);
      }
    },
    [base],
  );

  async function submitTargets(sel: TargetSelection) {
    setBusy(true);
    setError("");
    try {
      setS(await api(`${base}/targets`, { method: "POST", body: JSON.stringify(sel) }));
    } catch (e) {
      setError(e instanceof Error ? e.message : "잠시 문제가 생겼어요.");
    } finally {
      setBusy(false);
    }
  }

  async function submitEmail(email: string): Promise<string | null> {
    try {
      setS(await api(`${base}/email`, { method: "POST", body: JSON.stringify({ email }) }));
      return null;
    } catch (e) {
      return e instanceof Error ? e.message : "잠시 문제가 생겼어요. 다시 시도해주세요.";
    }
  }

  async function submitSituation(situation: string) {
    setBusy(true);
    setError("");
    try {
      setS(await api(`${base}/situation`, { method: "POST", body: JSON.stringify({ situation }) }));
    } catch (e) {
      setError(e instanceof Error ? e.message : "잠시 문제가 생겼어요. 다시 시도해주세요.");
    } finally {
      setBusy(false);
    }
  }

  // 재진술 카드의 버튼: 더 할 얘기 있어요(more) / 다음 질문으로 넘어갈게요(next)
  async function restate(action: "more" | "next") {
    setError("");
    try {
      setS(await api(`${base}/restatement`, { method: "POST", body: JSON.stringify({ action }) }));
    } catch (e) {
      setError(e instanceof Error ? e.message : "잠시 문제가 생겼어요. 다시 시도해주세요.");
    }
  }

  // 경험 2 뒤 선택 카드: 경험 하나 더 이야기하기(yes) / 다음 질문으로 넘어가기(no)
  async function extra(choice: "yes" | "no") {
    setError("");
    try {
      setS(await api(`${base}/extra`, { method: "POST", body: JSON.stringify({ choice }) }));
    } catch (e) {
      setError(e instanceof Error ? e.message : "잠시 문제가 생겼어요. 다시 시도해주세요.");
    }
  }

  if (missing) {
    return (
      <div className="app">
        <div className="q-title">이 인터뷰를 찾을 수 없어요</div>
        <div className="q-sub">링크가 잘못됐거나 기록이 삭제됐어요.</div>
        <div style={{ height: 16 }} />
        <Link href="/">
          <button className="btn-primary">처음으로</button>
        </Link>
      </div>
    );
  }
  if (!s) {
    return (
      <div className="app">
        {error ? <div className="error-text">{error}</div> : <div className="q-sub">불러오는 중…</div>}
      </div>
    );
  }

  if (s.phase === "quiz") return <QuizGate id={s.id} />;
  if (s.phase === "choice") return <ChoiceScreen s={s} onChoose={choosePath} onRetry={retryDerive} error={error} />;
  if (s.phase === "summary")
    return <SummaryView s={s} onInterview={() => choosePath("interview")} onRetry={retryDerive} error={error} />;
  if (s.phase === "targets") return <TargetPicker onDone={submitTargets} busy={busy} error={error} />;

  if (s.phase === "interview") {
    return (
      <Chat
        key={s.part ? `part${s.part}` : s.currentWindow}
        session={s}
        onSend={send}
        onRestatement={restate}
        onExtra={extra}
        onRetry={() => setRetry((n) => n + 1)}
        sending={sending}
        error={error}
      />
    );
  }

  // v0.35(검사부터 시작한 세션): 현재 상태를 고르면 결과지를 바로 만들어 보여준다(운영자 검토·이메일 없음)
  if (s.traitPath) {
    if (s.phase === "finalizing" && !s.situation) {
      return (
        <>
          <ResultWait id={s.id} ready={false} />
          <SituationPicker onPick={submitSituation} busy={busy} error={error} />
        </>
      );
    }
    return <ResultWait id={s.id} ready={s.resultReady} />;
  }

  // 인터뷰가 끝난 뒤: 이메일을 받는 동안 결과지 초안은 뒤에서 조용히 만들어진다(참가자에게는 안 보임).
  // 참가자가 창을 닫아도 운영자가 review 스크립트로 남은 단계를 마무리할 수 있다.
  return (
    <>
      <Complete emailSubmitted={s.emailSubmitted} onSubmitEmail={submitEmail} />
      {s.phase === "finalizing" && !s.situation && <SituationPicker onPick={submitSituation} busy={busy} error={error} />}
    </>
  );
}
