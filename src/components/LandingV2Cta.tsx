"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState, useSyncExternalStore } from "react";
import styles from "./LandingV2.module.css";

export type Flow = "click" | "trait";
// 흐름마다 이 브라우저에 저장해 두는 진행 중 세션 번호
const STORAGE = { trait: "coreFinder.session", click: "click_sid" } as const;

// 이 브라우저에 저장된 진행 중 인터뷰가 있는지(서버 화면에서는 항상 없음으로 본다)
const readers = {
  trait: () => read(STORAGE.trait),
  click: () => read(STORAGE.click),
};
function read(key: string): string | null {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}
const noSubscribe = () => () => {};

// 첫 화면의 "시작하기" 버튼(세션 시작, 이어서 하기, 참여 코드, 인원 마감).
// flow="click"이면 클릭형 인터뷰(대상 검사 quiz.html?mode=click → /c/[id]), "trait"이면 예전 흐름(/s/[id]).
export default function LandingV2Cta({ needsCode, full, flow = "trait" }: { needsCode: boolean; full: boolean; flow?: Flow }) {
  const router = useRouter();
  const STORAGE_KEY = STORAGE[flow];
  const resumePath = (id: string) => (flow === "click" ? `/c/${id}` : `/s/${id}`);
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const resumeId = useSyncExternalStore(noSubscribe, readers[flow], () => null);
  // 저장된 번호가 있어도, 서버에서 확인해 "아직 이어서 할 게 있는 인터뷰"일 때만 버튼을 보여준다
  const [resumable, setResumable] = useState(false);
  useEffect(() => {
    if (!resumeId) return;
    let cancelled = false;
    const forget = () => {
      try {
        localStorage.removeItem(STORAGE_KEY);
      } catch {}
    };
    fetch(flow === "click" ? `/api/sessions/${resumeId}/click` : "/api/sessions/" + resumeId)
      .then(async (res) => {
        if (!res.ok) return forget();
        const s = await res.json();
        if (flow === "trait" && s.emailSubmitted) return forget();
        if (!cancelled) setResumable(true);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [resumeId, flow, STORAGE_KEY]);

  async function start() {
    setBusy(true);
    setError("");
    try {
      const res = await fetch("/api/sessions", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ consent: true, code }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.message ?? "시작하지 못했어요. 다시 시도해주세요.");
      try {
        localStorage.setItem(STORAGE_KEY, data.id);
      } catch {}
      if (flow === "click") {
        // 대상 검사는 정적 페이지(public/quiz.html)라 라우터 대신 주소로 이동한다
        // eslint-disable-next-line @next/next/no-location-assign-relative-destination
        window.location.href = `/quiz.html?sid=${encodeURIComponent(data.id)}&mode=click`;
      } else router.push(`/s/${data.id}`);
    } catch (e) {
      setError(e instanceof Error ? e.message : "시작하지 못했어요.");
      setBusy(false);
    }
  }

  if (full) {
    return <p className={styles.ctaFull}>이번 베타는 참여 인원이 모두 찼어요. 관심 가져줘서 고마워요.</p>;
  }

  return (
    <>
      <button className={styles.button} onClick={start} disabled={busy || (needsCode && !code.trim())}>
        {busy ? "준비 중…" : "시작하기"}
      </button>
      {(error || (resumeId && resumable) || needsCode) && (
        <div className={styles.ctaExtra}>
          {error && <p className={styles.ctaError}>{error}</p>}
          {resumeId && resumable && (
            <button className={styles.ctaResume} onClick={() => router.push(resumePath(resumeId))}>
              하던 인터뷰 이어서 하기
            </button>
          )}
          {needsCode && (
            <input
              className={styles.ctaCode}
              placeholder="참여 코드"
              value={code}
              onChange={(e) => setCode(e.target.value)}
              autoComplete="off"
            />
          )}
        </div>
      )}
    </>
  );
}
