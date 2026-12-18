"use client";

import Link from "next/link";
import { useEffect, useRef, type CSSProperties, type ReactNode } from "react";
import LandingV2Cta, { type Flow } from "./LandingV2Cta";
import styles from "./LandingCore.module.css";

// 기본 첫 화면(/). 한 화면에 한 가지 말씩 세 화면:
// 1) 흔히 듣는 말 2) "하지만" 걱정 3) 우리가 찾는 것(? 그림)과 검사 방식.
// 시작하기 버튼은 LandingV2Cta를 그대로 써서 참여 코드·인원 마감·이어서 하기 로직을 유지하고, 아래에 늘 고정한다.

// 화면 안의 문장이 차례로 나타날 때의 지연(초)
const delay = (i: number) => ({ animationDelay: `${0.2 + i * 0.5}s` }) as CSSProperties;

function Screen({ className, children }: { className?: string; children: ReactNode }) {
  const ref = useRef<HTMLElement>(null);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const io = new IntersectionObserver(
      ([e]) => {
        if (e.isIntersecting) {
          el.classList.add(styles.shown);
          io.disconnect();
        }
      },
      { threshold: 0.5 },
    );
    io.observe(el);
    return () => io.disconnect();
  }, []);
  return (
    <section ref={ref} className={`${styles.screen} ${className ?? ""}`}>
      <p className={styles.brand}>코어 찾기</p>
      {children}
    </section>
  );
}

const More = () => (
  <div className={styles.more} aria-hidden="true">
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <path d="M6 9l6 6 6-6" />
    </svg>
  </div>
);

const Down = ({ light }: { light?: boolean }) => (
  <svg className={`${styles.down} ${light ? styles.downLight : ""}`} viewBox="0 0 14 22" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d="M7 1v19M2 15l5 5 5-5" />
  </svg>
);

type Step = { name: string; sub: string; time: string; optional?: boolean; icon: ReactNode };
const STEPS: Step[] = [
  {
    name: "성향 검사",
    sub: "나의 성향을 알아봐요",
    time: "5분",
    icon: (
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
        <circle cx="5" cy="12" r="3" />
        <circle cx="12" cy="12" r="2" />
        <circle cx="19" cy="12" r="3" fill="currentColor" />
      </svg>
    ),
  },
  {
    name: "끌리는 대상",
    sub: "여기까지 하면 첫 결과가 나와요",
    time: "3분",
    icon: (
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
        <rect x="3" y="6" width="8" height="5" rx="2.5" />
        <rect x="13" y="6" width="8" height="5" rx="2.5" fill="currentColor" />
        <rect x="6" y="14" width="10" height="5" rx="2.5" />
      </svg>
    ),
  },
  {
    name: "확정 인터뷰",
    sub: "실제 경험으로 더 정확하게",
    time: "10분",
    optional: true,
    icon: (
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
        <path d="M4 6h12a2 2 0 0 1 2 2v5a2 2 0 0 1-2 2H9l-4 3v-3H4a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2z" />
      </svg>
    ),
  },
];

// 클릭형 인터뷰(2026-12-17 MVP): 끌리는 대상 → 경험 인터뷰(보기 클릭) → 직업
const CLICK_STEPS: Step[] = [
  { ...STEPS[1], sub: "어떤 대상에 끌리는지 골라요" },
  { ...STEPS[2], name: "경험 인터뷰", sub: "경험을 말하고 보기에서 골라요", time: "4분", optional: false },
];

export default function LandingCore({ needsCode, full, flow = "trait" }: { needsCode: boolean; full: boolean; flow?: Flow }) {
  const steps = flow === "click" ? CLICK_STEPS : STEPS;
  return (
    <div className={styles.root}>
      <div className={styles.scroller}>
        <Screen>
          <div className={styles.txt}>
            <p className={`${styles.line} ${styles.key} ${styles.reveal}`} style={delay(0)}>
              좋아하고
              <br />
              잘하는 일을 해라.
            </p>
            <p className={`${styles.line} ${styles.reveal}`} style={delay(1)}>
              직업을 정할 때
              <br />
              우리가 흔히
              <br />
              듣는 말입니다.
            </p>
          </div>
          <More />
        </Screen>

        <Screen className={styles.s2}>
          <div className={styles.txt}>
            <p className={`${styles.line} ${styles.key} ${styles.reveal}`} style={delay(0)}>
              하지만
            </p>
            <p className={`${styles.line} ${styles.reveal}`} style={delay(0)}>
              <b>좋아하는 일</b>을 하면
              <br />
              매번 설레야 할 것 같고,
            </p>
            <p className={`${styles.line} ${styles.lineGap} ${styles.reveal}`} style={delay(0)}>
              <b>잘하는 일</b>을 하면
              <br />
              남보다 훨씬 뛰어나야
              <br />
              할 것 같습니다.
            </p>
          </div>
          <More />
        </Screen>

        <Screen className={styles.s3}>
          <p className={`${styles.claim} ${styles.reveal}`} style={delay(0)}>
            일상의 사소한 경험이나 취미에서
            <br />
            좋아하고 잘하는 일,
            <br />그 이전에 있는 것을 찾습니다
          </p>
          <div
            className={`${styles.chain} ${styles.reveal}`}
            style={delay(1)}
            role="img"
            aria-label="물음표에서 좋아하는 일과 잘하는 일로, 다시 직업으로 이어진다"
          >
            <div className={styles.q}>?</div>
            <Down />
            <div className={styles.leaves}>
              <span className={styles.leaf}>좋아하는 일</span>
              <span className={styles.leaf}>잘하는 일</span>
            </div>
            <Down light />
            <span className={styles.job}>직업</span>
          </div>
          <div className={styles.reveal} style={delay(1)}>
            <hr className={styles.sep} />
            <p className={styles.st}>
              {flow === "click" ? (
                <>
                  <b>7분</b>이면 결과가 나옵니다
                </>
              ) : (
                <>
                  <b>8분</b>이면 첫 결과가 나옵니다
                </>
              )}
            </p>
            <ol className={styles.path}>
              {steps.map((s) => (
                <li key={s.name} className={`${styles.step} ${s.optional ? styles.opt : ""}`}>
                  <span className={styles.ic}>{s.icon}</span>
                  <span>
                    <span className={styles.stepName}>{s.name}</span>
                    <span className={styles.stepSub}>{s.sub}</span>
                  </span>
                  <span className={styles.time}>{s.optional ? `선택 · ${s.time}` : s.time}</span>
                </li>
              ))}
            </ol>
          </div>
        </Screen>
      </div>

      <div className={styles.bar}>
        <LandingV2Cta needsCode={needsCode} full={full} flow={flow} />
        <p className={styles.meta}>
          무료 · 가입 없이 바로
          <br />
          시작하면 <Link href="/privacy">개인정보 수집·이용</Link>에 동의하는 것으로 봐요
        </p>
      </div>
    </div>
  );
}
