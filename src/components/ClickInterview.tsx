"use client";

// 클릭형 인터뷰 화면 (2026-12-17 채팅형). 서버 상태(click)에서 지금 단계를 계산하고, 지난 대화는 말풍선으로 다시 그린다.
// 대상 고르기 → 경험(입력칸) → 보기(입력칸 위 시트, 두 개까지, 다른 보기 → 잘 모르겠어요, 입력칸에 직접 입력) → 고른 것마다 보탬·반복 → 경험 하나 더 / 결과
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import styles from "./ClickInterview.module.css";

type Option = { core: string; text: string };
type Pick = { core: string; text: string; custom?: boolean; voluntary?: "self" | "required"; repeat?: string[] };
type Experience = { text: string; objects: string[]; options: Option[]; picks: Pick[]; skipped?: boolean; title?: string; raw?: string; queued?: boolean };
type Core = { core: string; signals: string[]; confirmed: boolean; phrases: string[] };
type Job = { soc: string; name: string; core: string; fit: string; reason: string; shape?: string; reaction?: "like" | "dislike"; fresh?: boolean };
type Click = {
  targets: string[];
  experiences: Experience[];
  queue?: { title: string; text: string }[];
  cores?: Core[];
  jobs?: Job[];
  jobsError?: string;
  refindNote?: string;
  refinds?: number;
  feedbackScore?: number;
};
type Meta = { limits: { experiences: number; picks: number }; repeatQs: Record<string, string> };
type Msg = { who: "ai" | "me"; text: string; quote?: string };

const PAGE = 6;
// 대상 이름 안의 쉼표는 /로, 대상끼리는 ·로 나눈다(생물/생명 · 공간 · 소리/음악)
const targetText = (targets: string[]) => targets.map((t) => t.replace(/,\s*/g, "/")).join(" · ");
// 대상 검사(quiz.html)와 같은 원 7개 크기
const SCALE = [40, 33, 26, 18, 26, 33, 40];
// 저장 값(AI가 내는 값)은 그대로 두고 화면 이름만 바꾼다(2026-12-18). "약함"(하)은 추천하지 않고, 예전 결과에 있어도 보여 주지 않는다.
const FIT_LABEL: Record<string, string> = { "잘 맞음": "일치도 상", "어느 정도": "일치도 중" };
const Q_FIRST = "최근에 몰입했던 일, 기억에 남거나 재미있었던 일 아무거나 말해 주세요. 알바나 취미, 단순히 드라마 같은 걸 본 것도 괜찮아요.";
const Q_ANOTHER = "이번엔 다른 경험을 물어볼게요!"; // 경험 2부터 첫 멘트 위에
const Q_OPTIONS = "그때 뭘 하는 게 좋았어요?";
const Q_VOL = "이건 누가 시켜서였어요?";
const A_VOL = { self: "시키지 않았는데 스스로 더 했어요", required: "해야 해서 했어요" } as const;

// 보기 순서를 페이지 안에서만 섞는다(첫 번째만 누르는 버릇을 줄임). 같은 경험이면 늘 같은 순서.
function shuffled<T>(arr: T[], seed: number): T[] {
  const a = [...arr];
  let x = seed * 9301 + 49297;
  for (let i = a.length - 1; i > 0; i--) {
    x = (x * 9301 + 49297) % 233280;
    const j = Math.floor((x / 233280) * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

function confirmMsgs(picks: Pick[], repeatQs: Record<string, string>): Msg[] {
  const out: Msg[] = [];
  for (const p of picks) {
    if (!p.voluntary) break;
    out.push({ who: "ai", text: Q_VOL, quote: p.text }, { who: "me", text: A_VOL[p.voluntary] });
    if (!p.repeat) break;
    out.push({ who: "ai", text: repeatQs[p.core], quote: p.text }, { who: "me", text: p.repeat.length ? p.repeat.join(", ") : "기억이 안 나요" });
  }
  return out;
}

export default function ClickInterview({ id }: { id: string }) {
  const [click, setClick] = useState<Click | null>(null);
  const [meta, setMeta] = useState<Meta | null>(null);
  const [busy, setBusy] = useState("");
  // 보기를 못 만들 만큼 행동이 안 보이는 경험이면 한 번 다시 묻는다. 그래도 없으면 다른 일을 부탁한다.
  const [follow, setFollow] = useState<{ original: string; question: string } | null>(null);
  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");

  const call = useCallback(
    async (body: Record<string, unknown>, busyText = "잠시만요…") => {
      setBusy(busyText);
      setError("");
      try {
        const res = await fetch(`/api/sessions/${id}/click`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(body),
        });
        const data = await res.json();
        if (!res.ok) throw new Error(data.message ?? "문제가 생겼어요. 다시 시도해주세요.");
        setClick(data.click);
        setMeta(data.meta);
        return data;
      } catch (e) {
        setError(e instanceof Error ? e.message : "문제가 생겼어요.");
        return null;
      } finally {
        setBusy("");
      }
    },
    [id],
  );

  useEffect(() => {
    fetch(`/api/sessions/${id}/click`)
      .then((r) => r.json())
      .then((d) => {
        if (d.click) {
          setClick(d.click);
          setMeta(d.meta);
        } else setError("세션을 찾지 못했어요.");
      })
      .catch(() => setError("불러오지 못했어요."));
  }, [id]);

  if (!click || !meta)
    return (
      <main className={styles.page}>
        <div className={styles.inner}>{error ? <p className={styles.error}>{error}</p> : <p className={styles.muted}>불러오는 중…</p>}</div>
      </main>
    );

  const retry = click.jobsError ? () => call({ action: "jobs", retry: true }, "직업을 찾는 중… (30초~1분)") : undefined;

  if (click.jobs)
    return (
      <main className={styles.page}>
        <div className={styles.inner}>
          <Results
            click={click}
            busy={busy}
            error={error}
            onFeedback={(score) => {
              setClick((k) => (k ? { ...k, feedbackScore: score } : k));
              setError("");
              fetch(`/api/sessions/${id}/click`, {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ action: "feedback", value: score }),
              })
                .then((r) => {
                  if (!r.ok) throw new Error();
                })
                .catch(() => {
                  setClick((k) => (k ? { ...k, feedbackScore: undefined } : k));
                  setError("답을 저장하지 못했어요. 다시 눌러 주세요.");
                });
            }}
            onReact={(soc, value) => {
              // 바로 바뀌어 보이게 하고, 저장은 뒤에서
              setClick((k) => (k ? { ...k, jobs: k.jobs?.map((j) => (j.soc === soc ? { ...j, reaction: value ?? undefined } : j)) } : k));
              fetch(`/api/sessions/${id}/click`, {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ action: "react", soc, value }),
              }).catch(() => {});
            }}
            onRefind={() => call({ action: "refind" }, "안 끌린 직업 대신 새 직업을 찾는 중… (30초쯤)")}
          />
        </div>
      </main>
    );
  if (busy.startsWith("직업"))
    return (
      <main className={styles.page}>
        <div className={styles.inner}>
          <Loading text={busy} />
        </div>
      </main>
    );
  if (click.targets.length === 0) return <GoTargets id={id} />;

  const exps = click.experiences;
  const last = exps[exps.length - 1];
  const pending = last && !last.skipped && last.picks.length === 0 ? exps.length - 1 : -1;
  const done = exps.filter((e) => !e.skipped && e.picks.length > 0).length;
  const cores = (click.cores ?? []).map((k) => k.core);

  // 한 글에 여러 활동을 적었으면 묻지 않고 차례로 다 본다. 보기를 못 만든 활동은 건너뛰고 그다음으로 간다.
  const continueQueue = async (now: Click = click) => {
    let k: Click = now;
    while (k.queue?.length) {
      const d = await call({ action: "options", fromQueue: true }, `‘${k.queue[0].title}’ 보는 중…`);
      if (!d || !d.noOptions) return;
      k = d.click;
    }
  };

  return (
    <Chat
      key={pending >= 0 ? `o${pending}` : `e${exps.length}`}
      exps={exps}
      pending={pending}
      done={done}
      targets={click.targets}
      cores={cores}
      meta={meta}
      busy={busy}
      error={error}
      follow={follow}
      notice={notice}
      onRetry={retry}
      onExperience={async (text) => {
        const followedUp = !!follow;
        const experience = follow ? `${follow.original} / (다시 물음: ${follow.question}) ${text}` : text;
        setNotice("");
        const d = await call({ action: "options", experience, followedUp }, "보기를 만드는 중…");
        if (!d) return false;
        if (d.followup) setFollow({ original: text, question: d.followup });
        else {
          setFollow(null);
          if (d.noOptions) setNotice("이 일로는 보기를 만들기 어려웠어요. 다른 일을 하나 말해 주세요.");
        }
        return true;
      }}
      queue={click.queue ?? []}
      onContinue={continueQueue}
      onCustom={(text) => call({ action: "custom", index: pending, text }, "확인하는 중…")}
      onPicks={async (picks) => {
        const d = await call({ action: "picks", index: pending, picks });
        if (d) await continueQueue(d.click);
      }}
      onSkip={async () => {
        const d = await call({ action: "skip", index: pending });
        if (d) await continueQueue(d.click);
      }}
      onFinish={() => call({ action: "jobs" }, "직업을 찾는 중… (30초~1분)")}
    />
  );
}

// 대상은 기존 대상 검사(public/quiz.html, 2부만)로 고른다. 끝나면 이 화면으로 돌아온다.
function GoTargets({ id }: { id: string }) {
  const href = `/quiz.html?sid=${encodeURIComponent(id)}&mode=click`;
  useEffect(() => {
    window.location.replace(href);
  }, [href]);
  return (
    <main className={styles.page}>
      <div className={styles.loading}>
        <p>끌리는 대상 고르기로 이동하는 중…</p>
        <a href={href}>바로 가기</a>
      </div>
    </main>
  );
}

function Loading({ text }: { text: string }) {
  return (
    <div className={styles.loading}>
      <div className={styles.spinner} />
      <p>{text}</p>
    </div>
  );
}

// ── 채팅: 말풍선 + 아래 시트(보기·답) + 입력칸 ──
function Chat({
  exps,
  pending,
  done,
  targets,
  cores,
  meta,
  busy,
  error,
  follow,
  notice,
  queue,
  onContinue,
  onRetry,
  onExperience,
  onCustom,
  onPicks,
  onSkip,
  onFinish,
}: {
  exps: Experience[];
  pending: number;
  done: number;
  targets: string[];
  cores: string[];
  meta: Meta;
  busy: string;
  error: string;
  follow: { original: string; question: string } | null;
  notice: string;
  queue: { title: string; text: string }[];
  onContinue: () => Promise<void>;
  onRetry?: () => void;
  onExperience: (t: string) => Promise<boolean>;
  onCustom: (text: string) => Promise<{ custom?: { text: string; core: string | null } } | null>;
  onPicks: (picks: Pick[]) => void;
  onSkip: () => void;
  onFinish: () => void;
}) {
  const exp = pending >= 0 ? exps[pending] : null;
  const max = meta.limits.picks;
  // 경험 번호: 한 답에서 나눈 활동들은 같은 경험 안에서 센다(경험 1 · 2/3)
  const rounds = exps.filter((e) => !e.queued).length;
  const canMore = rounds < meta.limits.experiences;
  const next = !exp && !follow ? queue[0] : undefined; // 앞 글에서 나눠 둔 다음 활동. 보통은 자동으로 넘어가고, 오류나 새로고침으로 멈췄을 때만 이 상태가 보인다

  const inRound = exp || next;
  const roundNo = inRound ? rounds : Math.min(rounds + 1, meta.limits.experiences);
  const roundStart = exps.map((e) => !e.queued).lastIndexOf(true);
  const roundTotal = exps.length - roundStart + queue.length;
  const roundAt = exps.length - roundStart + (exp ? 0 : 1);
  const [text, setText] = useState("");
  const [sent, setSent] = useState(""); // 서버 응답을 기다리는 동안 보여 줄 내 말
  const [page, setPage] = useState(0);
  const [sel, setSel] = useState<Pick[]>([]);
  const [stage, setStage] = useState<"choose" | "confirm">("choose");
  const [qi, setQi] = useState(0); // 확인 중인 보기 번호
  const [sub, setSub] = useState<"vol" | "rep">("vol");
  const [aiNote, setAiNote] = useState("");
  const logRef = useRef<HTMLDivElement>(null);

  // 보기가 6개를 넘으면 두 쪽으로 고르게 나눈다(8개 → 4·4).
  const per = exp && exp.options.length > PAGE ? Math.ceil(exp.options.length / 2) : PAGE;
  const pages = exp ? Math.max(1, Math.ceil(exp.options.length / per)) : 1;
  const shown = useMemo(
    () => (exp ? shuffled(exp.options.slice(page * per, page * per + per), pending * 7 + page + 1) : []),
    [exp, page, per, pending],
  );
  const isSel = (o: Option) => sel.some((p) => p.core === o.core && !p.custom);
  const toggle = (o: Option) =>
    setSel((s) => (isSel(o) ? s.filter((p) => !(p.core === o.core && !p.custom)) : s.length >= max ? s : [...s, { core: o.core, text: o.text }]));

  // 말풍선 목록: 경험마다 새 대화로 시작한다(지난 경험 대화는 지우고, 첫 멘트도 같게). 몇 번째인지는 위 "경험 N"으로.
  const msgs: Msg[] = [];
  if (exp) {
    if (exp.queued) {
      // 이름만 적은 활동이면 인용이 제목과 같아서 뺀다
      const lead = queue.length ? `좋아요, 이번엔 ‘${exp.title}’ 볼게요.` : `마지막으로 ‘${exp.title}’ 볼게요!`;
      msgs.push({ who: "ai", text: `${lead} ${Q_OPTIONS}`, ...(exp.text !== exp.title ? { quote: exp.text } : {}) });
    }
    else {
      if (roundNo > 1) msgs.push({ who: "ai", text: Q_ANOTHER });
      msgs.push({ who: "ai", text: Q_FIRST }, { who: "me", text: (exp.raw ?? exp.text).replace(/ \/ \(다시 물음: .*?\) /, "\n") });
      msgs.push({ who: "ai", text: exp.raw ? `좋아요! ‘${exp.title}’부터 볼게요. ${Q_OPTIONS}` : Q_OPTIONS });
    }
    if (stage === "confirm") {
      msgs.push({ who: "me", text: sel.map((p) => p.text).join("\n") });
      msgs.push(...confirmMsgs(sel, meta.repeatQs));
      const p = sel[qi];
      if (p && sub === "vol" && !p.voluntary) msgs.push({ who: "ai", text: Q_VOL, quote: p.text });
      if (p && sub === "rep" && !p.repeat) msgs.push({ who: "ai", text: meta.repeatQs[p.core], quote: p.text });
    }
  } else if (next) {
    msgs.push({ who: "ai", text: `좋아요, 이번엔 ‘${next.title}’ 볼게요.` });
  } else if (canMore) {
    if (roundNo > 1) msgs.push({ who: "ai", text: Q_ANOTHER });
    msgs.push({ who: "ai", text: Q_FIRST });
    if (follow) msgs.push({ who: "me", text: follow.original }, { who: "ai", text: follow.question });
    else if (notice) msgs.push({ who: "ai", text: notice });
  } else msgs.push({ who: "ai", text: "이야기 고마워요. 이제 결과를 볼게요." });
  if (sent) msgs.push({ who: "me", text: sent });
  if (aiNote) msgs.push({ who: "ai", text: aiNote });

  useEffect(() => {
    logRef.current?.scrollTo({ top: logRef.current.scrollHeight, behavior: "smooth" });
  }, [msgs.length, busy, stage, qi, sub]);

  // 보내기: 경험 단계면 경험, 보기 단계면 직접 입력(분류) + 고른 보기, 반복 단계면 장소
  async function send() {
    const t = text.trim();
    setAiNote("");
    if (!exp) {
      if (!t) return;
      setSent(t);
      setText("");
      const ok = await onExperience(t);
      setSent("");
      if (!ok) setText(t);
      return;
    }
    if (stage === "confirm") {
      if (sub === "rep" && t) answerRep([t]);
      return;
    }
    let picks = sel;
    if (t) {
      if (sel.length >= max) {
        setAiNote(`보기는 ${max}개까지 고를 수 있어요. 직접 적은 걸 넣으려면 고른 보기 하나를 빼 주세요.`);
        return;
      }
      setSent(t);
      const d = await onCustom(t);
      setSent("");
      const core = d?.custom?.core;
      if (!core) {
        setAiNote("어떤 걸 할 때 좋았는지 조금만 더 적어 주시거나, 위 보기에서 골라 주세요.");
        return;
      }
      setText("");
      if (!sel.some((p) => p.core === core)) picks = [...sel, { core, text: t, custom: true }];
      setSel(picks);
    }
    if (!picks.length) return;
    setQi(0);
    setSub("vol");
    setStage("confirm");
  }

  function answerVol(v: "self" | "required") {
    setSel((s) => s.map((x, i) => (i === qi ? { ...x, voluntary: v } : x)));
    setSub("rep");
  }

  function answerRep(places: string[]) {
    const all = sel.map((x, i) => (i === qi ? { ...x, repeat: places } : x));
    setSel(all);
    setText("");
    if (qi + 1 < all.length) {
      setQi(qi + 1);
      setSub("vol");
    } else onPicks(all);
  }

  const choosing = exp && stage === "choose";
  const volQ = exp && stage === "confirm" && sub === "vol";
  const repQ = exp && stage === "confirm" && sub === "rep";
  const inputOn = !busy && (!exp ? canMore && !next : choosing || repQ);
  const placeholder = choosing ? "보기에 없으면 직접 입력해도 돼요" : repQ ? "어디서 뭘 했는지 짧게" : "과제, 알바, 취미, 드라마";
  const count = choosing ? sel.length : 0;
  const maxLen = exp ? (repQ ? 120 : 200) : 600; // 서버에서도 같은 길이로 자른다
  const canSend = !busy && (text.trim().length > 0 || count > 0);

  return (
    <main className={styles.chat}>
      <header className={styles.top}>
        <div className={styles.topTitle}>{inRound && roundTotal > 1 ? `경험 ${roundNo} · ${roundAt}/${roundTotal}` : `경험 ${roundNo}`}</div>
        <div className={styles.topCtx}>
          고른 대상 : {targetText(targets)}
          {cores.length > 0 && (
            <>
              <br />
              코어 후보 : {cores.join(" · ")}
            </>
          )}
        </div>
      </header>

      <div className={styles.log} ref={logRef}>
        <div className={styles.logInner}>
          {msgs.map((m, i) =>
            m.who === "ai" ? (
              <div key={i} className={styles.ai}>
                {m.quote && <div className={styles.aiQuote}>{m.quote}</div>}
                {m.text}
              </div>
            ) : (
              <div key={i} className={styles.me}>
                {m.text}
              </div>
            ),
          )}
          {busy && (
            <div className={`${styles.ai} ${styles.typing}`}>
              <span className={styles.dots}>
                <i />
                <i />
                <i />
              </span>
              {busy}
            </div>
          )}
          {error && (
            <div className={styles.errorBox}>
              <p>{error}</p>
              {onRetry && (
                <button className={styles.secondary} onClick={onRetry}>
                  다시 시도
                </button>
              )}
            </div>
          )}
        </div>
      </div>

      <div className={styles.dock}>
        {choosing && !busy && (
          <div className={styles.sheet}>
            <div className={styles.grip} />
            <div className={styles.sheetLab}>
              이 중에 가까운 걸 골라 주세요 <span>최대 두 개까지</span>
            </div>
            {shown.map((o) => (
              <button key={o.core} className={`${styles.opt} ${isSel(o) ? styles.optOn : ""}`} onClick={() => toggle(o)}>
                {o.text}
              </button>
            ))}
            {sel
              .filter((p) => p.custom)
              .map((p) => (
                <div key={p.text} className={`${styles.opt} ${styles.optOn} ${styles.optCustom}`}>
                  <span>직접 입력 · {p.text}</span>
                  <button aria-label="빼기" onClick={() => setSel((s) => s.filter((x) => x !== p))}>
                    ✕
                  </button>
                </div>
              ))}
            {page === 0 && pages > 1 ? (
              <button className={styles.sheetBtn} onClick={() => setPage(1)}>
                다른 보기
              </button>
            ) : (
              <>
                {pages > 1 && (
                  <button className={styles.sheetBtn} onClick={() => setPage((p) => (p + 1) % pages)}>
                    {page + 1 < pages ? "다른 보기" : "처음 보기로"}
                  </button>
                )}
                <button className={styles.sheetBtn} onClick={onSkip}>
                  잘 모르겠어요
                </button>
              </>
            )}
          </div>
        )}

        {volQ && !busy && (
          <div className={styles.sheet}>
            <div className={styles.grip} />
            <button className={styles.opt} onClick={() => answerVol("self")}>
              {A_VOL.self}
            </button>
            <button className={styles.opt} onClick={() => answerVol("required")}>
              {A_VOL.required}
            </button>
          </div>
        )}

        {repQ && !busy && (
          <div className={styles.chipRow}>
            <button className={styles.chip} onClick={() => answerRep([])}>
              기억이 안 나요
            </button>
          </div>
        )}

        {exp && stage === "confirm" && sel.every((p) => p.voluntary && p.repeat) && !busy && (
          <div className={styles.chipRow}>
            <button className={styles.chipDark} onClick={() => onPicks(sel)}>
              다시 보내기
            </button>
          </div>
        )}

        {!exp && !busy && (next || done > 0) && (
          <div className={styles.chipRow}>
            {next && (
              <button className={styles.chipDark} onClick={() => onContinue()}>
                이어서 하기
              </button>
            )}
            {!next && done > 0 && (
              <button className={canMore ? styles.chip : styles.chipDark} onClick={onFinish}>
                {canMore ? "더 없어요 · 결과 보기" : "결과 보기"}
              </button>
            )}
          </div>
        )}

        {(inputOn || (busy && !volQ)) && text.length >= maxLen * 0.8 && (
          <p className={styles.count}>
            {text.length}/{maxLen}자{text.length >= maxLen && " · 더 길게는 못 적어요"}
          </p>
        )}
        {(inputOn || (busy && !volQ)) && (
          <div className={styles.bar}>
            <input
              className={styles.field}
              placeholder={placeholder}
              value={text}
              maxLength={maxLen}
              disabled={!inputOn}
              onChange={(e) => setText(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter" && !e.nativeEvent.isComposing) send();
              }}
            />
            <button className={styles.send} disabled={!canSend} onClick={send}>
              보내기{count > 0 && !text.trim() && <span className={styles.badge}>{count}</span>}
            </button>
          </div>
        )}
      </div>
    </main>
  );
}

// ── 결과 ──
function Results({
  click,
  busy,
  error,
  onFeedback,
  onReact,
  onRefind,
}: {
  click: Click;
  busy: string;
  error: string;
  onFeedback: (score: number) => void;
  onReact: (soc: string, value: "like" | "dislike" | null) => void;
  onRefind: () => void;
}) {
  const cores = click.cores ?? [];
  const confirmed = cores.filter((c) => c.confirmed);
  const shownCores = (confirmed.length ? confirmed : cores).slice(0, 3);
  const provisional = confirmed.length === 0;
  const jobs = (click.jobs ?? []).filter((j) => j.fit !== "약함");
  const dislikes = jobs.filter((j) => j.reaction === "dislike").length;
  return (
    <section>
      <h1 className={styles.title}>{provisional ? "아직은 잠정 결과예요" : "당신의 코어"}</h1>
      {!provisional && <p className={styles.resultLead}>좋아하고 잘하는 일, 그 이전에 있는 것</p>}
      {provisional && <p className={styles.sub}>스스로 더 했거나 다른 데서도 했다는 신호가 아직 없어서, 가장 많이 고른 것을 보여 드려요.</p>}
      <div className={styles.cores}>
        {shownCores.map((c) => (
          <div key={c.core} className={styles.coreCard}>
            <div className={styles.coreName}>{c.core}</div>
            <ul>
              {c.phrases.slice(0, 3).map((p) => (
                <li key={p}>{p}</li>
              ))}
            </ul>
            <div className={styles.signals}>
              <span className={styles.sigLabel}>근거</span>
              {["만족", "보탬", "반복"].map((sg) => (
                <span key={sg} className={c.signals.includes(sg) ? styles.sigOn : styles.sigOff}>
                  {sg === "보탬" ? "스스로 더 함" : sg === "반복" ? "다른 데서도" : "만족"}
                </span>
              ))}
            </div>
          </div>
        ))}
      </div>

      {click.targets.length > 0 && (
        <p className={styles.targets}>
          <b>끌리는 대상 :</b> {targetText(click.targets)}
        </p>
      )}

      <h2 className={styles.title2}>이 코어가 쓰이는 일</h2>
      {jobs.length > 0 && <p className={styles.sub}>안 끌리는 직업은 표시하면 다시 찾을 수 있어요.</p>}
      {click.refindNote && <p className={styles.refindNote}>{click.refindNote}</p>}
      {jobs.length === 0 ? (
        <p className={styles.muted}>맞는 직업을 찾지 못했어요. 경험을 하나 더 이야기하면 달라질 수 있어요.</p>
      ) : (
        <ol className={styles.jobs}>
          {jobs.map((j) => (
            <li key={j.soc} className={`${styles.job} ${j.reaction === "dislike" ? styles.jobOff : ""}`}>
              <div className={styles.jobHead}>
                <span className={styles.jobName}>
                  {j.name}
                  {j.fresh && <span className={styles.fresh}>새로</span>}
                </span>
                <span className={j.fit === "잘 맞음" ? styles.fitHi : styles.fitMid}>{FIT_LABEL[j.fit] ?? j.fit}</span>
              </div>
              <p className={styles.jobCore}>코어 : {j.core}</p>
              <p className={styles.jobReason}>{j.reason}</p>
              {j.shape && (
                <p className={styles.jobShape}>
                  <span className={styles.shapeLab}>일하는 방식 :</span> {j.shape}
                </p>
              )}
              <div className={styles.react}>
                <button
                  className={j.reaction === "like" ? styles.reactOn : styles.reactBtn}
                  disabled={!!busy}
                  onClick={() => onReact(j.soc, j.reaction === "like" ? null : "like")}
                >
                  끌려요
                </button>
                <button
                  className={j.reaction === "dislike" ? styles.reactOn : styles.reactBtn}
                  disabled={!!busy}
                  onClick={() => onReact(j.soc, j.reaction === "dislike" ? null : "dislike")}
                >
                  안 끌려요
                </button>
              </div>
            </li>
          ))}
        </ol>
      )}
      {jobs.length > 0 && (
        <div className={styles.refindBar}>
          {busy ? (
            <Loading text={busy} />
          ) : (
            <button className={styles.primary} disabled={dislikes === 0 || (click.refinds ?? 0) >= 5} onClick={onRefind}>
              {dislikes ? `안 끌린 ${dislikes}개 직업 다시 찾기` : "안 끌리는 직업을 표시하면 다시 찾을 수 있어요"}
            </button>
          )}
          {error && <p className={styles.error}>{error}</p>}
        </div>
      )}

      <div className={styles.feedback}>
        <p>이 결과가 얼마나 나 같나요?</p>
        <div className={styles.scale}>
          {SCALE.map((size, i) => {
            const n = i + 1;
            const on = click.feedbackScore === n;
            const tone = n === 4 ? styles.dotMid : "";
            return (
              <button key={n} type="button" className={styles.scaleBtn} aria-label={`7점 중 ${n}점`} aria-pressed={on} onClick={() => onFeedback(n)}>
                <span className={`${styles.dot} ${tone} ${on ? styles.dotOn : ""}`} style={{ width: size }} />
              </button>
            );
          })}
        </div>
        <div className={styles.scaleLab}>
          <span>나 같지 않다</span>
          <span>보통</span>
          <span>나 같다</span>
        </div>
        {click.feedbackScore && <p className={styles.hint}>고마워요. 결과를 고치는 데 쓸게요.</p>}
      </div>
    </section>
  );
}
