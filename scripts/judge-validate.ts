// 직업 판정 방식 검증: 사람이 표시한 정답(맞/애/아)과 AI 판정을 비교한다.
// - old: 지금 서비스의 7단계 판정 규칙(MATCH_RULES)으로 0~95점
// - new: 3질문 방식(v2: 구조 질문은 대상과 겹쳐서 뺌). AI는 질문 3개에만 답하고, 점수는 코드의 표로 계산한다.
// - free: AI 자유 판단. 짧은 기준 예시만 주고 0~95점을 직접 매긴다.
// 사용: npx tsx scripts/judge-validate.ts [반복 횟수=2]
// 입력: docs/판정_검증/쌍40.json, docs/판정_검증/정답_사용자.json
// 출력: docs/판정_검증/결과.json, 결과.md
import fs from "node:fs";
import { z } from "zod";
import { callJson, cached } from "../src/lib/llm";
import { matchRulesText } from "../src/lib/coreEssenceMatch";

type Label = "맞" | "애" | "아";
interface Pair { n: number; core: string; core_text: string; soc: string; job: string; essence: string }

const DIR = "docs/판정_검증";
const data = JSON.parse(fs.readFileSync(`${DIR}/쌍40.json`, "utf8")) as { cores: Record<string, string>; pairs: Pair[] };
const truth = JSON.parse(fs.readFileSync(`${DIR}/정답_사용자.json`, "utf8")) as Record<string, Label>;
const RUNS = Number(process.argv[2] ?? 2);

// 점수 → 표시. 서비스 노출 문턱(45)과 맞춘다.
const toLabel = (score: number): Label => (score >= 70 ? "맞" : score >= 45 ? "애" : "아");

// ── old: 지금 서비스 규칙 그대로 ───────────────────────────────
const OldSchema = z.object({
  items: z.array(z.object({ n: z.number().int(), match: z.number().int().min(0).max(95), reasoning: z.string() })),
});
async function judgeOld(coreText: string, pairs: Pair[]) {
  const list = pairs.map((p, i) => `${i + 1}. [${p.job}] 본질: ${p.essence}`).join("\n");
  const user = `## 이 사람의 코어(행동 방식)\n- 동작: ${coreText}\n- 다루는 것의 모양: (위 문장에 포함)\n\n## 판정할 직업들\n${list}\n\n각 직업에 match(0~95)·reasoning을 매기세요. 가치관 정보는 없으니 가치관 단계는 건너뜁니다.`;
  const out = await callJson("jobs", OldSchema, [cached(matchRulesText())], user);
  return pairs.map((p, i) => {
    const it = out.items.find((x) => x.n === i + 1);
    return { n: p.n, score: it?.match ?? 0, why: it?.reasoning ?? "" };
  });
}

// ── new: 4질문 ────────────────────────────────────────────────
export const NEW_RULES = `당신은 사람의 행동 방식(코어)과 직업의 본질이 맞는지 판정합니다. 점수를 매기지 말고, 직업마다 아래 세 질문에만 답하세요. 다루는 대상의 종류(사람, 기계, 코드 등)는 따로 판정하므로 여기서는 보지 않습니다. 다만 동작이 다루는 것의 추상적인 모양(하나인가 여럿이 맞물렸나, 고정인가 변하나)은 동작의 일부로 봅니다.

원칙
- 직업의 본질 문장에 실제로 적힌 일만 봅니다. 직업에 대한 통념이나 이미지는 쓰지 않습니다.
- 본질에 없는 부수 업무(행정, 보고 등)는 무시합니다.
- 단어가 겹치는지가 아니라, 이 사람이 자기 방식대로 행동하면 그 일이 자연스럽게 되는지를 봅니다.

질문
Q1 동작: 이 직업의 핵심 일을 하려면 이 사람의 동작을 계속 써야 하나?
  - 중심: 이 동작이 곧 그 일의 주된 방식이다
  - 일부: 쓰이긴 하지만 핵심 일의 일부분이다
  - 거의 안 씀
Q2 대표성: 이 동작이 이 직업을 대표하는 동사인가, 아니면 그 일을 하는 여러 방법 중 하나인가?
  - 대표 / 여러 방법 중 하나
Q3 정반대: 이 일이 이 사람의 방식과 같은 축에서 정반대를 요구하나? (예: 이 사람은 끝까지 따지는데 일은 즉시 결정만 요구) 명백할 때만 예.
  - 예 / 아니오

각 답에 한 줄 이유를 붙이세요.`;

const NewSchema = z.object({
  items: z.array(
    z.object({
      n: z.number().int(),
      q1: z.enum(["중심", "일부", "거의 안 씀"]),
      q2: z.enum(["대표", "여러 방법 중 하나"]),
      q3: z.enum(["예", "아니오"]),
      reasoning: z.string(),
    }),
  ),
});
type NewAns = z.infer<typeof NewSchema>["items"][number];

// 점수표 v2(결과를 보기 전에 고정, docs/판정_검증/방법.md에 같은 표). 구조 질문을 빼고 대상은 따로 본다.
export function newScore(a: Pick<NewAns, "q1" | "q2" | "q3">): number {
  let s: number;
  if (a.q1 === "거의 안 씀") s = 15;
  else if (a.q1 === "중심") s = a.q2 === "대표" ? 90 : 60;
  else s = a.q2 === "대표" ? 55 : 40;
  if (a.q3 === "예") s = Math.min(s, 35);
  return s;
}

async function judgeNew(coreText: string, pairs: Pair[]) {
  const list = pairs.map((p, i) => `${i + 1}. [${p.job}] 본질: ${p.essence}`).join("\n");
  const user = `## 이 사람의 코어(행동 방식)\n${coreText}\n\n## 판정할 직업들\n${list}\n\n직업마다 q1~q3와 reasoning을 답하세요.`;
  const out = await callJson("jobs", NewSchema, [cached(NEW_RULES)], user);
  return pairs.map((p, i) => {
    const it = out.items.find((x) => x.n === i + 1);
    if (!it) return { n: p.n, score: 0, why: "응답 없음", ans: null };
    return { n: p.n, score: newScore(it), why: it.reasoning, ans: { q1: it.q1, q2: it.q2, q3: it.q3 } };
  });
}

// ── free: AI 자유 판단 ─────────────────────────────────────────
export const FREE_RULES = `당신은 사람의 행동 방식(코어)과 직업의 본질이 맞는지 판단합니다. 규칙 없이 판단하되, 기준은 하나입니다: 이 사람이 자기 방식대로 행동하면 이 직업의 핵심 일이 자연스럽게 되는가. 직업의 본질 문장에 적힌 일만 보고, 통념과 부수 업무는 무시합니다. 다루는 대상의 종류(사람, 기계, 코드 등)는 따로 판정하므로 보지 않습니다.

점수 기준 예시
- 90 안팎: 직업 이름을 빼면 이 사람의 코어와 거의 같은 말이다.
- 60 안팎: 이 사람의 방식이 그 일에 쓰이지만 핵심의 일부이거나 여러 방법 중 하나다.
- 30 이하: 이 사람의 방식이 그 일과 거의 관계없거나 정반대를 요구한다.

0~95 사이 점수와 한 줄 이유를 답하세요.`;
const FreeSchema = z.object({ items: z.array(z.object({ n: z.number().int(), match: z.number().int().min(0).max(95), reasoning: z.string() })) });
async function judgeFree(coreText: string, pairs: Pair[]) {
  const list = pairs.map((p, i) => `${i + 1}. [${p.job}] 본질: ${p.essence}`).join("\n");
  const user = `## 이 사람의 코어(행동 방식)\n${coreText}\n\n## 판단할 직업들\n${list}\n\n직업마다 match와 reasoning을 답하세요.`;
  const out = await callJson("jobs", FreeSchema, [cached(FREE_RULES)], user);
  return pairs.map((p, i) => {
    const it = out.items.find((x) => x.n === i + 1);
    return { n: p.n, score: it?.match ?? 0, why: it?.reasoning ?? "" };
  });
}

function summarize(scores: Record<number, number[]>) {
  let exact = 0, severe = 0;
  const rows: { n: number; truth: Label; avg: number; label: Label; spread: number }[] = [];
  for (const p of data.pairs) {
    const arr = scores[p.n] ?? [];
    const avg = arr.reduce((a, b) => a + b, 0) / Math.max(arr.length, 1);
    const label = toLabel(avg);
    const t = truth[String(p.n)];
    if (label === t) exact++;
    if ((label === "맞" && t === "아") || (label === "아" && t === "맞")) severe++;
    rows.push({ n: p.n, truth: t, avg: Math.round(avg), label, spread: Math.max(...arr) - Math.min(...arr) });
  }
  const spread = rows.reduce((a, r) => a + r.spread, 0) / rows.length;
  return { exact, severe, meanSpread: Math.round(spread * 10) / 10, rows };
}

async function main() {
  const byCore = new Map<string, Pair[]>();
  for (const p of data.pairs) byCore.set(p.core, [...(byCore.get(p.core) ?? []), p]);

  const oldScores: Record<number, number[]> = {};
  const newScores: Record<number, number[]> = {};
  const freeScores: Record<number, number[]> = {};
  const detail: Record<string, unknown[]> = { old: [], new: [], free: [] };

  for (let r = 0; r < RUNS; r++) {
    // 반복마다 직업 순서를 섞어 묶음 순서의 영향을 본다.
    const jobs = [...byCore.entries()].map(([c, ps]) => [c, r % 2 ? [...ps].reverse() : ps] as const);
    const results = await Promise.all(
      jobs.flatMap(([c, ps]) => [
        judgeOld(data.cores[c], ps).then((x) => ({ kind: "old" as const, x })),
        judgeNew(data.cores[c], ps).then((x) => ({ kind: "new" as const, x })),
        judgeFree(data.cores[c], ps).then((x) => ({ kind: "free" as const, x })),
      ]),
    );
    for (const { kind, x } of results)
      for (const it of x) {
        const bucket = kind === "old" ? oldScores : kind === "new" ? newScores : freeScores;
        bucket[it.n] ??= [];
        bucket[it.n].push(it.score);
        detail[kind].push({ run: r, ...it });
      }
    console.log(`반복 ${r + 1}/${RUNS} 완료`);
  }

  const old = summarize(oldScores);
  const neu = summarize(newScores);
  const free = summarize(freeScores);
  fs.writeFileSync(`${DIR}/결과.json`, JSON.stringify({ old, new: neu, free, detail }, null, 1));

  const lines = [
    "# 판정 방식 검증 결과",
    "",
    `- 쌍 40개, 방식별 ${RUNS}회 반복(반복마다 직업 순서를 뒤집음), 평균 점수로 판정`,
    "- 표시 기준: 70 이상 맞, 45~69 애, 45 미만 아 (서비스 노출 문턱 45와 같음)",
    "",
    "| 방식 | 사용자와 완전 일치 | 정반대로 틀림(맞↔아) | 반복 간 평균 점수 차 |",
    "|---|---|---|---|",
    `| 지금 7단계 | ${old.exact}/40 | ${old.severe} | ${old.meanSpread} |`,
    `| 새 3질문 | ${neu.exact}/40 | ${neu.severe} | ${neu.meanSpread} |`,
    `| AI 자유 판단 | ${free.exact}/40 | ${free.severe} | ${free.meanSpread} |`,
    "",
    "## 쌍별",
    "| # | 직업 | 사용자 | 7단계(점수) | 3질문(점수) | 자유 판단(점수) |",
    "|---|---|---|---|---|---|",
    ...data.pairs.map((p) => {
      const o = old.rows.find((r) => r.n === p.n)!;
      const w = neu.rows.find((r) => r.n === p.n)!;
      const f = free.rows.find((r) => r.n === p.n)!;
      return `| ${p.n} | ${p.job} (${p.core}) | ${o.truth} | ${o.label} (${o.avg}) | ${w.label} (${w.avg}) | ${f.label} (${f.avg}) |`;
    }),
  ];
  fs.writeFileSync(`${DIR}/결과.md`, lines.join("\n"));
  console.log(lines.slice(0, 10).join("\n"));
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
