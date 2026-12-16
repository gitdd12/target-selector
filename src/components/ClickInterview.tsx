"use client";

// 클릭형 인터뷰 화면 (2026-12-16). 서버 상태(click)에서 지금 단계를 계산한다.
// 대상 고르기 → 경험 → 보기(6개씩, 두 개까지, 다른 보기, 직접 입력, 잘 모르겠어요) → 고른 것마다 보탬·반복 → 경험 하나 더 / 결과
import { useCallback, useEffect, useMemo, useState } from "react";
import styles from "./ClickInterview.module.css";

type Option = { core: string; text: string };
type Pick = { core: string; text: string; custom?: boolean; voluntary?: "self" | "required"; repeat?: string[] };
type Experience = { text: string; objects: string[]; options: Option[]; picks: Pick[]; skipped?: boolean };
type Core = { core: string; signals: string[]; confirmed: boolean; phrases: string[] };
type Job = { soc: string; name: string; core: string; fit: string; reason: string; essence: string };
type Click = {
  targets: string[];
  experiences: Experience[];
  cores?: Core[];
  jobs?: Job[];
  jobsError?: string;
  feedback?: "yes" | "no";
};
type Meta = { activities: string[]; limits: { experiences: number; picks: number } };

const PAGE = 6;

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

export default function ClickInterview({ id }: { id: string }) {
  const [click, setClick] = useState<Click | null>(null);
  const [meta, setMeta] = useState<Meta | null>(null);
  const [busy, setBusy] = useState("");
  // 보기를 못 만들 만큼 행동이 안 보이는 경험이면 한 번 다시 묻는다(원래 답 + 질문). 그래도 없으면 다른 일을 부탁한다.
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

  if (!click || !meta) return <Shell>{error ? <p className={styles.error}>{error}</p> : <p className={styles.muted}>불러오는 중…</p>}</Shell>;

  const exps = click.experiences;
  const last = exps[exps.length - 1];
  const pending = last && !last.skipped && last.picks.length === 0 ? exps.length - 1 : -1;
  const done = exps.filter((e) => !e.skipped && e.picks.length > 0).length;

  let body: React.ReactNode;
  if (click.jobs) body = <Results click={click} onFeedback={(v) => call({ action: "feedback", value: v })} />;
  else if (busy.startsWith("직업")) body = <Loading text={busy} />;
  else if (click.targets.length === 0) body = <GoTargets id={id} />;
  else if (pending >= 0)
    body = (
      <Options
        key={pending}
        index={pending}
        exp={exps[pending]}
        meta={meta}
        onCustom={(text) => call({ action: "custom", index: pending, text }, "확인하는 중…")}
        onSubmit={(picks) => call({ action: "picks", index: pending, picks })}
        onSkip={() => call({ action: "skip", index: pending })}
      />
    );
  else if (busy) body = <Loading text={busy} />;
  else
    body = (
      <ExperienceInput
        meta={meta}
        count={exps.length}
        done={done}
        targets={click.targets}
        cores={(click.cores ?? []).map((k) => k.core)}
        follow={follow}
        notice={notice}
        onSubmit={async (text) => {
          const followedUp = !!follow;
          const experience = follow ? `${follow.original} / (다시 물음: ${follow.question}) ${text}` : text;
          setNotice("");
          const d = await call({ action: "options", experience, followedUp }, "보기를 만드는 중…");
          if (!d) return;
          if (d.followup) setFollow({ original: text, question: d.followup });
          else {
            setFollow(null);
            if (d.noOptions) setNotice("이 일로는 보기를 만들기 어려웠어요. 다른 일을 하나 말해 주세요.");
          }
        }}
        onFinish={() => call({ action: "jobs" }, "직업을 찾는 중… (30초~1분)")}
      />
    );

  return (
    <Shell>
      {body}
      {error && (
        <div className={styles.errorBox}>
          <p>{error}</p>
          {click.jobsError && (
            <button className={styles.secondary} onClick={() => call({ action: "jobs", retry: true }, "직업을 찾는 중… (30초~1분)")}>
              다시 시도
            </button>
          )}
        </div>
      )}
    </Shell>
  );
}

function Shell({ children }: { children: React.ReactNode }) {
  return (
    <main className={styles.page}>
      <div className={styles.inner}>{children}</div>
    </main>
  );
}

// 대상은 기존 대상 검사(public/quiz.html, 2부만)로 고른다. 끝나면 이 화면으로 돌아온다.
function GoTargets({ id }: { id: string }) {
  const href = `/quiz.html?sid=${encodeURIComponent(id)}&mode=click`;
  useEffect(() => {
    window.location.replace(href);
  }, [href]);
  return (
    <div className={styles.loading}>
      <p>끌리는 대상 고르기로 이동하는 중…</p>
      <a href={href}>바로 가기</a>
    </div>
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

// ── 2. 경험 ──
function ExperienceInput({
  meta,
  count,
  done,
  targets,
  cores,
  follow,
  notice,
  onSubmit,
  onFinish,
}: {
  meta: Meta;
  count: number;
  done: number;
  targets: string[];
  cores: string[];
  follow: { original: string; question: string } | null;
  notice: string;
  onSubmit: (t: string) => void;
  onFinish: () => void;
}) {
  const [text, setText] = useState("");
  const canMore = count < meta.limits.experiences;
  const first = done === 0;
  return (
    <section>
      <div className={styles.context}>
        <div>
          <span className={styles.ctxLabel}>고른 대상</span>
          <span>{targets.join(", ")}</span>
        </div>
        {cores.length > 0 && (
          <div>
            <span className={styles.ctxLabel}>코어 후보</span>
            <span>{cores.join(", ")}</span>
          </div>
        )}
      </div>
      <p className={styles.step}>{`경험 ${done + 1}`}</p>
      {follow ? (
        <>
          <blockquote className={styles.quote}>{follow.original}</blockquote>
          <h1 className={styles.title}>{follow.question}</h1>
        </>
      ) : (
        <>
          <h1 className={styles.title}>{first ? "최근에 몰입했던 일, 기억에 남거나 재미있었던 일 아무거나 말해 주세요" : "또 다른 일 하나 더 말해 주세요"}</h1>
          <p className={styles.sub}>알바나 취미, 단순히 드라마 같은 걸 본 것도 괜찮아요.</p>
        </>
      )}
      {notice && <p className={styles.notice}>{notice}</p>}
      {canMore && (
        <>
          <textarea
            className={styles.input}
            rows={3}
            maxLength={300}
            placeholder="예: 요즘 롤 하는데 판 끝나면 리플레이를 다시 봐요"
            value={text}
            onChange={(e) => setText(e.target.value)}
          />
          <p className={styles.hint}>짧게 적어도 돼요.</p>
        </>
      )}
      <div className={styles.bar}>
        {canMore && (
          <button
            className={styles.primary}
            disabled={!text.trim()}
            onClick={() => {
              onSubmit(text.trim());
              setText("");
            }}
          >
            다음
          </button>
        )}
        {done > 0 && (
          <button className={canMore ? styles.secondary : styles.primary} onClick={onFinish}>
            {done === 1 ? "이걸로 결과 보기 (경험 2개를 권해요)" : "결과 보기"}
          </button>
        )}
      </div>
    </section>
  );
}

// ── 3. 보기 → 보탬·반복 ──
function Options({
  index,
  exp,
  meta,
  onCustom,
  onSubmit,
  onSkip,
}: {
  index: number;
  exp: Experience;
  meta: Meta;
  onCustom: (text: string) => Promise<{ custom?: { text: string; core: string | null } } | null>;
  onSubmit: (picks: Pick[]) => void;
  onSkip: () => void;
}) {
  const [page, setPage] = useState(0);
  const [sel, setSel] = useState<Pick[]>([]);
  const [customText, setCustomText] = useState("");
  const [customMsg, setCustomMsg] = useState("");
  const [stage, setStage] = useState<"choose" | "confirm">("choose");
  const [qi, setQi] = useState(0); // 확인 중인 보기 번호
  const [sub, setSub] = useState<"vol" | "rep">("vol");
  const [rep, setRep] = useState("");

  const pages = Math.ceil(exp.options.length / PAGE);
  const shown = useMemo(() => shuffled(exp.options.slice(page * PAGE, page * PAGE + PAGE), index * 7 + page + 1), [exp.options, page, index]);
  const max = meta.limits.picks;
  const isSel = (o: Option) => sel.some((p) => p.core === o.core && !p.custom);
  const toggle = (o: Option) =>
    setSel((s) => (isSel(o) ? s.filter((p) => !(p.core === o.core && !p.custom)) : s.length >= max ? s : [...s, { core: o.core, text: o.text }]));

  async function addCustom() {
    const t = customText.trim();
    if (!t) return;
    setCustomMsg("");
    const d = await onCustom(t);
    const core = d?.custom?.core;
    if (!core) {
      setCustomMsg("어떤 행동인지 잘 모르겠어요. '무엇을 할 때' 좋았는지 조금 더 적어 주시거나, 위 보기에서 골라 주세요.");
      return;
    }
    if (sel.some((p) => p.core === core)) {
      setCustomMsg("이미 고른 보기와 같은 쪽이에요.");
      setCustomText("");
      return;
    }
    setSel((s) => [...s.filter((p) => !p.custom), { core, text: t, custom: true }].slice(-(max + 1)));
    setCustomText("");
  }

  if (stage === "confirm") {
    const p = sel[qi];
    const next = (updated: Pick) => {
      const all = sel.map((x, i) => (i === qi ? updated : x));
      setSel(all);
      if (qi + 1 < all.length) {
        setQi(qi + 1);
        setSub("vol");
        setRep("");
      } else onSubmit(all);
    };
    return (
      <section>
        <p className={styles.step}>
          확인 {qi + 1}/{sel.length}
        </p>
        <blockquote className={styles.quote}>{p.text}</blockquote>
        {sub === "vol" ? (
          <>
            <h2 className={styles.title2}>이건 누가 시켜서였어요?</h2>
            <div className={styles.stack}>
              <button
                className={styles.option}
                onClick={() => {
                  setSel(sel.map((x, i) => (i === qi ? { ...x, voluntary: "self" } : x)));
                  setSub("rep");
                }}
              >
                시키지 않았는데 스스로 더 했어요
              </button>
              <button
                className={styles.option}
                onClick={() => {
                  setSel(sel.map((x, i) => (i === qi ? { ...x, voluntary: "required" } : x)));
                  setSub("rep");
                }}
              >
                해야 해서 했어요
              </button>
            </div>
          </>
        ) : (
          <>
            <h2 className={styles.title2}>다른 데서도 이런 적 있어요?</h2>
            <p className={styles.sub}>있으면 어디서였는지 짧게 적어 주세요.</p>
            <input
              className={styles.inputLine}
              style={{ width: "100%", boxSizing: "border-box" }}
              placeholder="예: 게임 할 때, 과제 검토할 때"
              maxLength={120}
              value={rep}
              onChange={(e) => setRep(e.target.value)}
            />
            <div className={styles.bar}>
              <button className={styles.primary} disabled={!rep.trim()} onClick={() => next({ ...sel[qi], repeat: [rep.trim()] })}>
                다음
              </button>
              <button className={styles.secondary} onClick={() => next({ ...sel[qi], repeat: [] })}>
                없어요
              </button>
            </div>
          </>
        )}
      </section>
    );
  }

  return (
    <section>
      <p className={styles.step}>경험: {exp.text}</p>
      <h1 className={styles.title}>그때 뭘 하는 게 좋았어요?</h1>
      <p className={styles.sub}>가장 가까운 걸 골라 주세요. 두 개까지 골라도 돼요.</p>
      <div className={styles.stack}>
        {shown.map((o) => (
          <button key={o.core} className={`${styles.option} ${isSel(o) ? styles.optionOn : ""}`} onClick={() => toggle(o)}>
            {o.text}
          </button>
        ))}
        {pages > 1 && (
          <button className={styles.optionGhost} onClick={() => setPage((p) => (p + 1) % pages)}>
            {page + 1 < pages ? "여기엔 없어요 → 다른 보기" : "← 처음 보기로"}
          </button>
        )}
        <div className={styles.customRow}>
          <input
            className={styles.inputLine}
            placeholder="직접 입력: 무엇을 할 때 좋았는지"
            value={customText}
            maxLength={200}
            onChange={(e) => setCustomText(e.target.value)}
            onKeyDown={(e) => e.key === "Enter" && addCustom()}
          />
          <button className={styles.small} disabled={!customText.trim()} onClick={addCustom}>
            추가
          </button>
        </div>
        {customMsg && <p className={styles.hint}>{customMsg}</p>}
        {sel.filter((p) => p.custom).map((p) => (
          <div key={p.text} className={styles.customPicked}>
            직접 입력: {p.text}
            <button onClick={() => setSel((s) => s.filter((x) => x !== p))}>✕</button>
          </div>
        ))}
      </div>
      <div className={styles.bar}>
        <button
          className={styles.primary}
          disabled={sel.length === 0}
          onClick={() => {
            setQi(0);
            setSub("vol");
            setRep("");
            setStage("confirm");
          }}
        >
          다음 ({sel.length}개 고름)
        </button>
        <button className={styles.link} onClick={onSkip}>
          잘 모르겠어요 (다른 경험으로)
        </button>
      </div>
    </section>
  );
}

// ── 4. 결과 ──
function Results({ click, onFeedback }: { click: Click; onFeedback: (v: "yes" | "no") => void }) {
  const cores = click.cores ?? [];
  const confirmed = cores.filter((c) => c.confirmed);
  const shownCores = (confirmed.length ? confirmed : cores).slice(0, 2);
  const provisional = confirmed.length === 0;
  const jobs = click.jobs ?? [];
  return (
    <section>
      <p className={styles.step}>결과</p>
      <h1 className={styles.title}>{provisional ? "아직은 잠정 결과예요" : "당신이 시키지 않아도 하는 것"}</h1>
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
              {["만족", "보탬", "반복"].map((sg) => (
                <span key={sg} className={c.signals.includes(sg) ? styles.sigOn : styles.sigOff}>
                  {sg === "보탬" ? "스스로 더 함" : sg === "반복" ? "다른 데서도" : "좋았음"}
                </span>
              ))}
            </div>
          </div>
        ))}
      </div>

      <h2 className={styles.title2}>이 행동이 쓰이는 일</h2>
      {jobs.length === 0 ? (
        <p className={styles.muted}>맞는 직업을 찾지 못했어요. 경험을 하나 더 이야기하면 달라질 수 있어요.</p>
      ) : (
        <ol className={styles.jobs}>
          {jobs.map((j) => (
            <li key={j.soc} className={styles.job}>
              <div className={styles.jobHead}>
                <span className={styles.jobName}>{j.name}</span>
                <span className={j.fit === "잘 맞음" ? styles.fitHi : j.fit === "어느 정도" ? styles.fitMid : styles.fitLo}>{j.fit}</span>
              </div>
              <p className={styles.jobReason}>{j.reason}</p>
              <p className={styles.jobEss}>{j.essence}</p>
            </li>
          ))}
        </ol>
      )}

      <div className={styles.feedback}>
        <p>이 결과가 나 같나요?</p>
        <div className={styles.bar}>
          <button className={click.feedback === "yes" ? styles.primary : styles.secondary} onClick={() => onFeedback("yes")}>
            나 같아요
          </button>
          <button className={click.feedback === "no" ? styles.primary : styles.secondary} onClick={() => onFeedback("no")}>
            아니에요
          </button>
        </div>
        {click.feedback && <p className={styles.hint}>고마워요. 결과를 고치는 데 쓸게요.</p>}
      </div>
    </section>
  );
}
