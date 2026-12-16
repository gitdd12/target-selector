"use client";

// 클릭형 인터뷰 시작 화면(/c). 세션을 만들고 /c/[id]로 보낸다. 이어 하기는 이 브라우저에 저장된 세션으로.
import { useState, useSyncExternalStore } from "react";
import { useRouter } from "next/navigation";
import styles from "./ClickInterview.module.css";

const KEY = "click_sid";
const noSubscribe = () => () => {};
const readResume = () => {
  try {
    return localStorage.getItem(KEY) ?? "";
  } catch {
    return "";
  }
};

export default function ClickStart() {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [needCode, setNeedCode] = useState(false);
  const [code, setCode] = useState("");
  const resume = useSyncExternalStore(noSubscribe, readResume, () => "");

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
      if (res.status === 403 && data.error === "bad_code") {
        setNeedCode(true);
        throw new Error(code ? "참여 코드가 맞지 않아요." : "참여 코드를 입력해 주세요.");
      }
      if (!res.ok) throw new Error(data.message ?? "시작하지 못했어요.");
      try {
        localStorage.setItem(KEY, data.id);
      } catch {}
      // 대상 검사는 정적 페이지(public/quiz.html)라 라우터 대신 주소로 이동한다
      // eslint-disable-next-line @next/next/no-location-assign-relative-destination
      window.location.href = `/quiz.html?sid=${encodeURIComponent(data.id)}&mode=click`;
    } catch (e) {
      setError(e instanceof Error ? e.message : "시작하지 못했어요.");
      setBusy(false);
    }
  }

  return (
    <main className={styles.page}>
      <div className={styles.inner}>
        <p className={styles.step}>코어 찾기</p>
        <h1 className={styles.title}>시키지 않아도 자꾸 하게 되는 것에서 맞는 일을 찾아요</h1>
        <p className={styles.sub}>
          끌리는 대상을 고르고(약 3분), 경험 2개를 떠올려 보기에서 고르면 돼요(약 3~4분).
          <br />
          시작하면 <a href="/privacy">개인정보 수집·이용</a>에 동의하는 것으로 봐요.
        </p>
        {needCode && (
          <input className={styles.inputLine} placeholder="참여 코드" value={code} onChange={(e) => setCode(e.target.value)} />
        )}
        <div className={styles.bar}>
          <button className={styles.primary} disabled={busy} onClick={start}>
            {busy ? "시작하는 중…" : "시작하기"}
          </button>
          {resume && (
            <button className={styles.secondary} onClick={() => router.push(`/c/${resume}`)}>
              하던 것 이어 하기
            </button>
          )}
        </div>
        {error && <p className={styles.error}>{error}</p>}
      </div>
    </main>
  );
}
