import fs from "node:fs";
import path from "node:path";
import { z } from "zod";
import scale from "../../docs/성격조각_연구/척도_문항_v1.json";
import { JOBS } from "./config";
import { getEssence, onetTitle, scoreJobsForCore } from "./coreEssenceMatch";
import { cached, callJson } from "./llm";
import { ConflictError, getStore, save } from "./store";
import { TARGET_LIST } from "./targets";
import type { Session, Target } from "./types";

// 검사 1부(성향 52문항)와 2부(대상)를 받아 점수를 내고, 성향 점수만으로 코어 후보를 만든다.
// 문항·축의 기준은 docs/성격조각_연구/척도_문항_v1.json, 후보 지시문은 코어후보_지시문_v0.md("지시문 본문" 섹션),
// 축 정의는 1층_성향_뼈대.md의 축 표다. 세 문서를 실행 중에 그대로 읽어서 문서와 코드가 따로 놀지 않게 한다.

interface ScaleItem {
  id: string;
  axis: string;
  facet: string;
  versions: string[];
  order: number;
  reverse: boolean;
}
const ITEMS = (scale.items as ScaleItem[]).slice().sort((a, b) => a.order - b.order);
export const AXIS_NAMES = scale.axes as Record<string, string>;
export const AXIS_ORDER = Object.keys(AXIS_NAMES);
export const SCALE_VERSION = String(scale.version);
const ITEM_BY_ID = new Map(ITEMS.map((it) => [it.id, it]));

// ── 검사 결과(세션에 저장) ───────────────────────────────────
export interface TraitResult {
  quizVersion: string; // 검사 페이지의 버전 문자열
  scaleVersion: string; // 문항 기준 문서의 버전
  submittedAt: string;
  answers: Record<string, number>; // 문항 id → 원래 답(1~7)
  versions: Record<string, number>; // 문항 id → 답할 때 본 표현 번호(0 = 기본)
  scores: Record<string, number>; // 축 → −5~+5 (역문항은 뒤집어서 평균)
  style: { extreme: number; mid: number; four: number; mean: number }; // 1·7점 비율, 3~5점 비율, 4점 비율, 평균
  objects: Record<string, number>; // 대상 id → 1~7
  objectTimeout: Record<string, boolean>;
  kept: number[]; // 지우고 남은 대상 id
}

export const QuizPayloadSchema = z.object({
  version: z.string().max(80),
  answers: z.record(z.string(), z.number().int().min(1).max(7)),
  versions: z.record(z.string(), z.number().int().min(0).max(9)).optional(),
  objects: z.record(z.string(), z.number().int().min(1).max(7)),
  objectTimeout: z.record(z.string(), z.boolean()).optional(),
  eliminated: z.array(z.number().int()).optional(),
  kept: z.array(z.number().int()).min(1).max(19),
});
export type QuizPayload = z.infer<typeof QuizPayloadSchema>;

const round1 = (x: number) => Math.round(x * 10) / 10;

/** 52문항이 다 있고 대상 19개가 다 있는지 확인한 뒤 점수를 낸다. 모자라면 무엇이 모자란지 돌려준다. */
export function scoreQuiz(p: QuizPayload): { result: TraitResult } | { error: string } {
  const missing = ITEMS.filter((it) => !p.answers[it.id]);
  if (missing.length > 0) return { error: `1부에 답하지 않은 문항이 ${missing.length}개 있어요.` };
  const objMissing = TARGET_LIST.filter((t) => !p.objects[String(t.id)]);
  if (objMissing.length > 0) return { error: `2부에 답하지 않은 대상이 ${objMissing.length}개 있어요.` };
  const kept = [...new Set(p.kept)].filter((id) => TARGET_LIST.some((t) => t.id === id));
  if (kept.length === 0) return { error: "남은 대상이 없어요." };

  const sum: Record<string, number> = {};
  const n: Record<string, number> = {};
  const answers: Record<string, number> = {};
  for (const it of ITEMS) {
    const raw = p.answers[it.id];
    answers[it.id] = raw;
    const v = it.reverse ? 8 - raw : raw;
    sum[it.axis] = (sum[it.axis] ?? 0) + v;
    n[it.axis] = (n[it.axis] ?? 0) + 1;
  }
  const scores = Object.fromEntries(AXIS_ORDER.map((ax) => [ax, round1(((sum[ax] / n[ax]) - 4) * (5 / 3))]));
  const vals = Object.values(answers);
  const ratio = (f: (v: number) => boolean) => round1((vals.filter(f).length / vals.length) * 100);
  const style = {
    extreme: ratio((v) => v === 1 || v === 7),
    mid: ratio((v) => v >= 3 && v <= 5),
    four: ratio((v) => v === 4),
    mean: Math.round((vals.reduce((a, b) => a + b, 0) / vals.length) * 100) / 100,
  };
  const versions: Record<string, number> = {};
  for (const it of ITEMS) versions[it.id] = Math.max(0, Math.min(it.versions.length - 1, p.versions?.[it.id] ?? 0));
  const objects: Record<string, number> = {};
  const objectTimeout: Record<string, boolean> = {};
  for (const t of TARGET_LIST) {
    objects[String(t.id)] = p.objects[String(t.id)];
    objectTimeout[String(t.id)] = Boolean(p.objectTimeout?.[String(t.id)]);
  }
  return {
    result: {
      quizVersion: p.version,
      scaleVersion: SCALE_VERSION,
      submittedAt: new Date().toISOString(),
      answers,
      versions,
      scores,
      style,
      objects,
      objectTimeout,
      kept,
    },
  };
}

export const keptTargets = (t: TraitResult): Target[] =>
  t.kept.map((id) => TARGET_LIST.find((x) => x.id === id)).filter((x): x is Target => Boolean(x));

// ── 코어 후보(지시문 출력, 코어후보_지시문_v0.md "출력") ─────────────────────
const AxisRef = z.object({ axis: z.string(), why: z.string() });
export const CoreCandidatesSchema = z.object({
  version: z.string(),
  response_style: z.object({ compressed: z.boolean(), note: z.string() }),
  profile: z.object({ high: z.array(AxisRef), low: z.array(AxisRef) }),
  candidates: z
    .array(
      z.object({
        core: z.string().describe("행동 문장(A). 20~45자, '~한다' 끝, 대상 이름 없이"),
        evidence_axes: z.array(z.string()).describe('근거 축. 예: "C1 높음", "C3 낮음"'),
        instead_of: z.string().describe("가까운 대안(B), 안쪽 전용"),
        situation: z.string(),
        sources: z.array(z.object({ phrase: z.string(), axis: z.string(), direction: z.enum(["high", "low"]) })),
        fails_when: z.string(),
        cue: z.string().describe("인터뷰 단서 질문(대상 없이, 경험을 묻는 한 문장)"),
        strength: z.enum(["강함", "보통", "약함"]),
      }),
    )
    .describe("2~3개"),
  conditions: z.object({
    need: z.array(z.object({ text: z.string(), axis: z.string() })),
    avoid: z.array(z.object({ text: z.string(), axis: z.string() })),
    tolerate: z.array(z.object({ text: z.string(), axis: z.string() })),
  }),
  caveats: z.array(z.string()),
});
export type CoreCandidates = z.infer<typeof CoreCandidatesSchema>;

// ── 지시문과 축 정의(문서에서 읽음) ─────────────────────────
const DOC_DIR = path.join(process.cwd(), "docs", "성격조각_연구");
let promptCache: { version: string; body: string; axes: string; framing: string } | null = null;

function loadDocs() {
  if (promptCache) return promptCache;
  const doc = fs.readFileSync(path.join(DOC_DIR, "코어후보_지시문_v0.md"), "utf8").replace(/\r\n/g, "\n");
  const version = /지시문 (v[\d.]+)/.exec(doc)?.[1] ?? "unknown";
  const s = doc.indexOf("## 지시문 본문");
  const e = doc.indexOf("## 요약판 문구 지시문");
  const fs0 = doc.indexOf("### 지시문 본문 (요약판 문구)");
  const fe = doc.indexOf("## 요약판 화면");
  if (s < 0 || e < 0 || fs0 < 0 || fe < 0) throw new Error("코어후보_지시문에서 '지시문 본문' / '요약판 문구 지시문' / '요약판 화면' 섹션을 찾을 수 없음");
  const bone = fs.readFileSync(path.join(DOC_DIR, "1층_성향_뼈대.md"), "utf8");
  const axes = bone
    .split("\n")
    .map((l) => /^\| (A\d+|B\d|C\d|D\d) \| (.*?) \| (.*?) \|/.exec(l))
    .filter((m): m is RegExpExecArray => Boolean(m))
    .map((m) => `- ${m[1]} ${m[2]} (역할 참고: ${m[3]})`)
    .join("\n");
  promptCache = { version, body: doc.slice(s, e).trim(), axes, framing: doc.slice(fs0, fe).trim() };
  return promptCache;
}

export const deriverVersion = () => loadDocs().version;

export function deriverSystem(): string {
  const { body, axes } = loadDocs();
  return `${body}\n\n# 18개 축 정의\n\n${axes}`;
}

/** 지시문 "입력"대로: 축 점수, 축마다 문항별 원점수(역문항은 뒤집은 값), 어떤 표현으로 답했는지, 응답 버릇. */
export function deriverUser(t: TraitResult): string {
  const L = [
    "# 이 사람의 검사 1부 점수",
    "",
    `응답 버릇: 1·7점 ${t.style.extreme}%, 3~5점 ${t.style.mid}%, 4점 ${t.style.four}%, 평균 ${t.style.mean}`,
    "",
    "| 축 | 이름 | 점수(−5~+5) | 문항별 원점수(역문항은 뒤집은 값) |",
    "|---|---|---|---|",
  ];
  for (const ax of AXIS_ORDER) {
    const det = ITEMS.filter((it) => it.axis === ax)
      .map((it) => {
        const raw = t.answers[it.id];
        const v = it.reverse ? 8 - raw : raw;
        const shown = it.versions[t.versions[it.id] ?? 0] ?? it.versions[0];
        return `"${shown}" ${v}${it.reverse ? ` (역문항, 원래 답 ${raw})` : ""}`;
      })
      .join("; ");
    const sc = t.scores[ax];
    L.push(`| ${ax} | ${AXIS_NAMES[ax]} | ${sc > 0 ? "+" : ""}${sc.toFixed(1)} | ${det} |`);
  }
  L.push("", "지시문의 출력 형식(JSON)으로 답하세요. 대상(2부) 점수는 일부러 넣지 않았습니다.");
  return L.join("\n");
}

/** 성향 점수로 코어 후보를 만든다(AI 호출 1번, Opus). */
export async function deriveCandidates(s: Session): Promise<CoreCandidates> {
  if (!s.trait) throw new Error("검사 결과가 없습니다");
  const out = await callJson("deriver", CoreCandidatesSchema, [cached(deriverSystem())], deriverUser(s.trait), s);
  out.candidates = out.candidates.slice(0, 3);
  return out;
}

// ── 요약판 문구(v0.5, 별도 호출): 후보마다 고른 대상에서 든 예 2줄 + 화면용 코어 문장 + O*NET 직업 예시 + 잘 맞는/힘든 자리 ──
// 직업 예시는 O*NET 916개 직업(한국어 이름 + 한 줄 설명) 목록 안에서만 고르게 한다(이름을 지어내지 않게).
// 목록은 시스템 프롬프트에 넣고 캐시해서, 사람마다 드는 비용은 캐시 읽기 값만 든다.
export const FramingSchema = z.object({
  cards: z
    .array(
      z.object({
        examples: z
          .array(
            z.object({
              object: z.string().describe("참가자가 고른 대상 이름 그대로"),
              text: z.string().describe("그 대상에서 이 행동이 드러나는 구체적인 예(명사구, 6~16자). 예: 합계가 안 맞는 엑셀"),
            }),
          )
          .describe("정확히 2개. 가능하면 서로 다른 대상"),
        core: z.string().describe("화면용 코어 문장(해요체, 15~30자). 대상 없이 동작 + 마음. 예: 틀린 데를 찾아 고쳐 놔야 직성이 풀려요"),
        jobs: z
          .array(z.object({ soc: z.string().describe("직업 목록의 코드 그대로"), object: z.string().describe("이 직업이 다루는, 참가자가 고른 대상 이름. 없으면 빈 문자열") }))
          .describe("직업 목록 안에서 2~3개"),
        shortlist: z
          .array(z.string().describe("직업 목록의 코드 그대로"))
          .describe("직무 적합도 점수를 매길 후보 직업 8~10개(jobs와 겹쳐도 됨). 이 후보의 행동이 핵심 업무인 직업"),
        good: z.string().describe("잘 맞는 자리 15~25자"),
        bad: z.string().describe("힘든 자리 15~25자"),
      }),
    )
    .describe("후보와 같은 순서, 같은 개수"),
});
export type Framing = z.infer<typeof FramingSchema>;

interface JobRow {
  soc: string;
  name: string;
  desc: string;
}
let jobCache: JobRow[] | null = null;
function jobRows(): JobRow[] {
  if (jobCache) return jobCache;
  const dir = path.join(process.cwd(), "data", "onet31");
  const ess = JSON.parse(fs.readFileSync(path.join(dir, "occupation_essence.json"), "utf8")) as { soc: string; name: string }[];
  const ko = JSON.parse(fs.readFileSync(path.join(dir, "occupations_ko.json"), "utf8")) as Record<string, { name: string; desc: string }>;
  jobCache = ess.map((x) => ({ soc: x.soc, name: ko[x.soc]?.name ?? x.name, desc: ko[x.soc]?.desc ?? "" }));
  return jobCache;
}
const jobListText = () => jobRows().map((j) => `${j.soc} | ${j.name} | ${j.desc}`).join("\n");

export function framingUser(c: CoreCandidates, objects: string[]): string {
  const L = ["## 코어 후보"];
  c.candidates.forEach((x, i) => L.push(`${i + 1}. ${x.core} (가까운 대안: ${x.instead_of}) (상황: ${x.situation})`));
  L.push("", "## 환경 조건");
  L.push(`- 꼭 있으면 좋은 것: ${c.conditions.need.map((x) => x.text).join(" / ") || "없음"}`);
  L.push(`- 피하면 좋은 것: ${c.conditions.avoid.map((x) => x.text).join(" / ") || "없음"}`);
  L.push(`- 잘 견디는 것: ${c.conditions.tolerate.map((x) => x.text).join(" / ") || "없음"}`);
  L.push("", `## 참가자가 고른 대상\n${objects.map((o) => `- ${o}`).join("\n")}`);
  return L.join("\n");
}

async function frameCandidates(s: Session, c: CoreCandidates): Promise<Framing> {
  const objects = s.trait ? keptTargets(s.trait).map((t) => t.name.replace(/\s*\(.*\)$/, "")) : [];
  const out = await callJson(
    "framer",
    FramingSchema,
    [cached(`${loadDocs().framing}\n\n# 직업 목록 (코드 | 이름 | 하는 일)\n${jobListText()}`)],
    framingUser(c, objects),
    s,
    6000,
  );
  const known = new Set(jobRows().map((j) => j.soc));
  out.cards = out.cards.slice(0, c.candidates.length).map((x) => ({
    ...x,
    examples: x.examples.slice(0, 2),
    // 목록에 없는 코드(지어낸 직업)는 버린다
    jobs: x.jobs.filter((j, i, a) => known.has(j.soc) && a.findIndex((y) => y.soc === j.soc) === i).slice(0, 3),
    shortlist: [...new Set(x.shortlist ?? [])].filter((soc) => known.has(soc)).slice(0, 12),
  }));
  return out;
}

/** 검사 제출 뒤 응답을 막지 않고 뒤에서 후보를 만든다. 저장 경쟁이면 다시 읽어 결과만 얹는다(AI는 다시 안 부름). */
export async function runDerive(sessionId: string) {
  try {
    const base = await getStore().get(sessionId);
    if (!base || !base.trait || base.traitCandidates) return;
    const before = { ...base.usage };
    let cands: CoreCandidates;
    let framing: Framing | undefined;
    try {
      cands = await deriveCandidates(base);
    } catch (e) {
      console.error("[runDerive]", e);
      for (let attempt = 1; attempt <= 3; attempt++) {
        const t = await getStore().get(sessionId);
        if (!t) return;
        t.traitCandidatesError = e instanceof Error ? e.message.slice(0, 200) : "unknown";
        t.log.push({ at: new Date().toISOString(), event: "derive_failed", detail: t.traitCandidatesError });
        try {
          await save(t);
          return;
        } catch (err) {
          if (!(err instanceof ConflictError)) throw err;
        }
      }
      return;
    }
    // 요약판 문구(별도 호출). 실패해도 후보는 그대로 보여준다(화면은 문구 없이 후보만).
    try {
      framing = await frameCandidates(base, cands);
    } catch (e) {
      console.error("[runDerive] framing", e);
      base.log.push({ at: new Date().toISOString(), event: "framing_failed", detail: e instanceof Error ? e.message.slice(0, 120) : "unknown" });
    }
    // 직무 적합도(2026-12-13): 후보마다 추린 직업만 코어×본질로 점수를 매긴다(후보당 호출 1번). 실패해도 결과는 보여준다.
    let jobs: Session["traitJobs"];
    if (framing) {
      try {
        const per = await Promise.all(
          framing.cards.map(async (card, i) => {
            const socs = [...new Set([...(card.shortlist ?? []), ...card.jobs.map((j) => j.soc)])].slice(0, 12);
            // 환경은 점수에 넣지 않는다(2026-12-13): 같은 직업 안에서도 자리마다 달라서. 화면에서 자리 고르기로 따로 보여 준다.
            const scored = await scoreJobsForCore(cands.candidates[i]?.core ?? card.core, socs, base);
            return scored.map((x) => ({ candidate: i, ...x }));
          }),
        );
        jobs = per.flat();
      } catch (e) {
        console.error("[runDerive] jobs", e);
        base.log.push({ at: new Date().toISOString(), event: "trait_jobs_failed", detail: e instanceof Error ? e.message.slice(0, 120) : "unknown" });
      }
    }
    const version = deriverVersion();
    for (let attempt = 1; attempt <= 3; attempt++) {
      const target = attempt === 1 ? base : await getStore().get(sessionId);
      if (!target) return;
      if (attempt > 1) {
        for (const k of ["calls", "input", "output", "cacheRead", "cacheWrite"] as const) target.usage[k] += base.usage[k] - before[k];
      }
      target.traitCandidates = { ...cands, promptVersion: version, at: new Date().toISOString() };
      if (framing) target.traitFraming = framing;
      if (jobs) target.traitJobs = jobs;
      delete target.traitCandidatesError;
      target.log.push({ at: new Date().toISOString(), event: "derived", detail: cands.candidates.map((c) => c.core).join(" | ") });
      try {
        await save(target);
        return;
      } catch (e) {
        if (!(e instanceof ConflictError) || attempt >= 3) throw e;
      }
    }
  } catch (e) {
    console.error("[runDerive] save", e);
  }
}

// ── 화면용(참가자에게 보여도 되는 것만) ───────────────────────
export interface PublicTrait {
  framed: boolean; // 요약판 문구가 있으면 true(없으면 후보 문장만 보여준다)
  candidates: {
    core: string; // 화면용 코어 문장(문구가 없으면 지시문의 후보 문장)
    chips: string[];
    examples: { object: string; text: string }[];
    jobs: { object: string; title: string; en: string; essence?: string; match?: number }[];
    good: string | null;
    bad: string | null;
  }[];
  // 직무 적합도(검사 결과 맨 위): 후보 전체에서 점수 높은 직업 3개와 그 직업의 본질 첫 문장
  fit: { title: string; en: string; essence: string; match: number; envNote?: string }[];
  conditions: { need: string[]; avoid: string[]; tolerate: string[] };
  objects: { name: string; score: number }[]; // 남은 대상
  bars: { axis: string; name: string; score: number }[];
}

/** "C1 높음" → "깊이 호기심", "C3 낮음" → "모호함 포용 낮음" (요약판의 근거 성향 칩) */
export function chipLabel(ref: string): string {
  const m = /^([A-D]\d+)\s*(높음|낮음)?/.exec(ref.trim());
  if (!m) return ref;
  const name = AXIS_NAMES[m[1]] ?? m[1];
  return m[2] === "낮음" ? `${name} 낮음` : name;
}

export function publicTrait(s: Session): PublicTrait | null {
  if (!s.trait || !s.traitCandidates) return null;
  const c = s.traitCandidates;
  const f = s.traitFraming;
  const title = (soc: string) => jobRows().find((r) => r.soc === soc)?.name ?? "";
  const scored = (s.traitJobs ?? []).filter((j) => j.match >= JOBS.minMatch && title(j.soc)).sort((a, b) => b.match - a.match);
  const seen = new Set<string>();
  const fit = scored
    .filter((j) => (seen.has(j.soc) ? false : (seen.add(j.soc), true)))
    .slice(0, 3)
    .map((j) => ({
      title: title(j.soc),
      en: onetTitle(j.soc),
      essence: getEssence(j.soc)?.essences[0]?.text ?? "",
      match: j.match,
      ...(j.valuesFit === "안맞음" && j.valuesNote ? { envNote: j.valuesNote } : {}),
    }));
  // 후보 카드의 직업: 점수가 있으면 그 후보의 점수 상위 3개, 없으면 요약판 문구가 고른 예시
  const cardJobs = (i: number) => {
    const mine = scored.filter((j) => j.candidate === i).slice(0, 3);
    if (mine.length)
      return mine.map((j) => ({ object: "", title: title(j.soc), en: onetTitle(j.soc), essence: getEssence(j.soc)?.essences[0]?.text ?? "", match: j.match }));
    return (f?.cards[i]?.jobs ?? []).map((j) => ({ object: j.object, title: title(j.soc), en: onetTitle(j.soc) })).filter((j) => j.title);
  };
  return {
    framed: Boolean(f),
    candidates: c.candidates.map((x, i) => ({
      core: f?.cards[i]?.core || x.core,
      chips: x.evidence_axes.map(chipLabel),
      examples: f?.cards[i]?.examples ?? [],
      jobs: cardJobs(i),
      good: f?.cards[i]?.good ?? null,
      bad: f?.cards[i]?.bad ?? null,
    })),
    fit,
    conditions: {
      need: c.conditions.need.map((x) => x.text),
      avoid: c.conditions.avoid.map((x) => x.text),
      tolerate: c.conditions.tolerate.map((x) => x.text),
    },
    objects: keptTargets(s.trait).map((t) => ({ name: t.name, score: s.trait!.objects[String(t.id)] })),
    bars: AXIS_ORDER.map((ax) => ({ axis: ax, name: AXIS_NAMES[ax], score: s.trait!.scores[ax] })),
  };
}

/** 인터뷰어에게 넘기는 후보 정보: 문장(A), 가까운 대안(B), 단서 질문. 축·점수·강도는 넘기지 않는다(스펙 v0.35). */
export function interviewerCandidates(s: Session): { core: string; instead_of: string; cue: string }[] {
  return (s.traitCandidates?.candidates ?? []).map((c) => ({ core: c.core, instead_of: c.instead_of, cue: c.cue }));
}

export const ITEM_COUNT = ITEMS.length;
export const itemById = (id: string) => ITEM_BY_ID.get(id);

/** 검사 결과 직업과 인터뷰 결과 직업의 겹침(2026-12-13). 인터뷰 직업 목록이 다 만들어진 뒤에 부른다. 둘 중 하나라도 없으면 안 적는다. */
export function recordJobOverlap(s: Session) {
  if (!s.traitJobs?.length || !s.jobLists?.length) return;
  const uniq = (xs: string[]) => [...new Set(xs)];
  const quiz = uniq([...s.traitJobs].filter((j) => j.match >= JOBS.minMatch).sort((a, b) => b.match - a.match).map((j) => j.soc)).slice(0, 10);
  const interview = uniq(s.jobLists.flatMap((c) => [...c.confirmed, ...c.other].map((j) => j.soc)));
  const all = (s.jobWork?.cores ?? []).flatMap((c) => c.matches ?? []).sort((a, b) => b.match - a.match);
  const interviewTop20 = uniq(all.map((m) => m.soc)).slice(0, 20);
  const shared = quiz.filter((x) => interview.includes(x)).length;
  const sharedTop20 = quiz.filter((x) => interviewTop20.includes(x)).length;
  s.traitJobOverlap = { quiz, interview, interviewTop20, shared, sharedTop20, at: new Date().toISOString() };
  s.log.push({ at: s.traitJobOverlap.at, event: "trait_job_overlap", detail: `검사 ${quiz.length}개 중 결과지와 ${shared}개, 상위 20개와 ${sharedTop20}개 겹침` });
}
