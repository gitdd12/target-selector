"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import styles from "./ClickInterview.module.css";

// 열자마자 새 세션을 만들고 대상 검사로 보낸다(/c/test). 뒤로 가기로 돌아와 세션이 또 생기지 않게 replace를 쓴다.
export default function TestStart() {
  const started = useRef(false);
  const [error, setError] = useState("");
  useEffect(() => {
    if (started.current) return;
    started.current = true;
    fetch("/api/sessions", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ consent: true }),
    })
      .then(async (res) => {
        const data = await res.json();
        if (!res.ok) throw new Error(data.message ?? "시작하지 못했어요.");
        try {
          localStorage.setItem("click_sid", data.id);
        } catch {}
        window.location.replace(`/quiz.html?sid=${encodeURIComponent(data.id)}&mode=click&notice=1`);
      })
      .catch((e) => setError(e instanceof Error ? e.message : "시작하지 못했어요."));
  }, []);
  return (
    <main className={styles.page}>
      <div className={styles.loading}>
        {error ? (
          <>
            <p className={styles.error}>{error}</p>
            <Link href="/c">첫 화면에서 시작하기</Link>
          </>
        ) : (
          <p>시작하는 중…</p>
        )}
      </div>
    </main>
  );
}
