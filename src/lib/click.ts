// 클릭형 인터뷰 (2026-12-16, docs/방향_정리_2026-12-15.md · docs/코어_목록.md)
// 흐름: 끌리는 대상 고르기 → 경험("최근에 몰입했던 일, 기억에 남거나 재미있었던 일") → 그 경험에서 나올 수 있는 코어를 보기로(클릭)
//       → 고른 코어마다 보탬(스스로 더 했나)·반복(다른 데서도 했나)을 클릭으로 확인 → 판정(만족 + 보탬 또는 반복)
//       → 직업: 916개에서 참가자의 말로 40개를 추리고(1차) 그중 10개를 맞는 순서로 고른다(2차).
// 판정 절차는 일부러 단순하게 뒀다(7단계 판정은 보류, coreEssenceMatch.ts는 기존 인터뷰용으로 그대로 둔다).
import fs from "node:fs";
import path from "node:path";
import { z } from "zod";
import { cached, callJson } from "./llm";
import { TARGET_LIST } from "./targets";
import type { ClickCore, ClickInterview, ClickJob, ClickPick, Session } from "./types";

// ── 코어 17개 (과정). 보기에는 이름을 숨기고 정의를 참가자의 장면 말로 풀어 쓴다 ──
export const CORES = [
  { name: "만들기", def: "없던 것을 직접 만들어 형태로 내놓는다" },
  { name: "고치기", def: "안 되는 걸 원인을 찾아 되게 만든다" },
  { name: "다듬기", def: "이미 되는 걸 계속 손봐 더 낫게 만든다" },
  { name: "정리하기", def: "흩어진 것을 기준·순서·절차로 정리해 체계를 세운다" },
  { name: "잡아내기", def: "틀린 곳이나 이상한 점을 찾아내 확인한다(다 된 걸 다시 보거나, 계속 지켜보며)" },
  { name: "판정하기", def: "정한 기준을 누구에게나 똑같이 적용해 가른다" },
  { name: "배치하기", def: "사람·일·자원·공간·물건의 조합을 맞춰 전체가 굴러가게 한다" },
  { name: "조종하기", def: "기계·탈것·공정 같은 장치를 조작해 원하는 상태로 움직이거나 유지한다" },
  { name: "이끌기", def: "앞에서 방향을 정하고 사람들을 끌고 간다" },
  { name: "설득하기", def: "생각이 다른 사람의 마음을 돌리거나, 갈린 입장 사이를 맞춰 동의를 끌어낸다" },
  { name: "표현하기", def: "내 안의 생각·감정·이야기를 밖으로 꺼내 남에게 전한다(말·글·몸·소리 등 매체는 무엇이든)" },
  { name: "가르치기", def: "누군가가 스스로 할 수 있게 알려 주고 이끌어 준다" },
  { name: "돕기", def: "남의 곤란이나 필요를 채워 준다(그때그때 해결하거나 곁에서 계속 보살피거나)" },
  { name: "잇기", def: "사람들을 모으고 서로 연결한다" },
  { name: "파고들기", def: "모르는 것이나 답이 없는 것을 끝까지 깊이 생각하고 캔다" },
  { name: "모으기", def: "자료·정보·물건을 모아서 갖추고 쌓는다" },
  { name: "떠올리기", def: "없던 아이디어나 앞으로의 모습을 머릿속에 그린다" },
] as const;
export type CoreName = (typeof CORES)[number]["name"];
const CORE_NAMES = CORES.map((c) => c.name) as [CoreName, ...CoreName[]];
const coreDef = (n: string) => CORES.find((c) => c.name === n)?.def ?? "";

// 대상 19개(기존 대상 검사 목록). 화면에는 짧은 이름, 괄호 설명은 작게.
export const TARGETS = TARGET_LIST.map((t) => {
  const m = t.name.match(/^(.*?)\s*\((.*)\)\s*$/);
  return { id: t.id, short: (m ? m[1] : t.name).trim(), hint: m ? m[2] : "" };
});
const TARGET_SHORTS = TARGETS.map((t) => t.short) as [string, ...string[]];

// 경험을 떠올리게 돕는 활동 목록(클릭하면 입력 칸에 들어간다).
export const ACTIVITIES = [
  "운동", "악기·노래", "게임", "공부", "알바", "동아리·모임", "요리", "그림·디자인", "영상·사진",
  "글쓰기", "코딩", "독서", "여행 계획", "친구 고민 상담", "방 정리·꾸미기", "만들기·DIY", "덕질·수집",
  "봉사", "과외·가르치기", "운전·기계",
];

export const LIMITS = { experiences: 3, picks: 2, options: 12, textMax: 300 };

// ── 1. 경험 → 보기 ──
const OptionsSchema = z.object({
  objects: z.array(z.enum(TARGET_SHORTS)).min(1).max(2).describe("이 경험이 다루는 대상(대상 목록에서 1~2개)"),
  options: z
    .array(
      z.object({
        core: z.enum(CORE_NAMES),
        text: z.string().describe("그 코어의 정의를 참가자의 장면 말로 풀어 쓴 한 문장. '~하는 게 좋았다'로 끝남"),
      }),
    )
    .min(3)
    .max(LIMITS.options),
});

const OPTIONS_RULES = `당신은 "코어 찾기" 클릭형 인터뷰의 보기 작성자입니다.
참가자가 "최근에 몰입했던 일, 기억에 남거나 재미있었던 일"로 경험 하나를 말했습니다(알바, 취미, 드라마 시청 같은 사소한 것일 수도 있습니다). 그 경험 안에서 참가자가 실제로 **하고 있었을 법한 행동**을 아래 코어 목록에서 골라 클릭 보기로 만드세요. 참가자는 자기 행동을 말로 잘 풀지 못하기 때문에, 보기를 보고 "아, 이거예요"라고 알아보게 하는 것이 목적입니다.

## 코어 목록 (이 17개 밖의 코어는 쓰지 않는다)
${CORES.map((c) => `- ${c.name}: ${c.def}`).join("\n")}

## 대상 목록
${TARGETS.map((t) => `- ${t.short}${t.hint ? ` (${t.hint})` : ""}`).join("\n")}

## 규칙
1. 그 경험에서 나올 수 있는 코어를 **그럴듯한 순서로** 고른다. 보통 6~10개, 최대 ${LIMITS.options}개. 같은 코어를 두 번 쓰지 않는다.
2. 보기 문장은 그 코어의 정의를 **참가자의 장면 말로** 풀어 쓴 한 문장이다. 참가자가 쓴 구체적인 단어(차, 피아노, 롤 등)를 살린다. "~하는 게 좋았다"로 끝내고, 20~45자로 쓴다. 코어 이름은 쓰지 않는다.
3. **행동만** 쓴다. 결과나 감정(이겼을 때, 칭찬받을 때, 뿌듯할 때, 실력이 늘 때, 남이 기뻐할 때, 시간 가는 줄 모를 때)은 보기에 쓰지 않는다. 참가자가 결과만 말했으면 그 결과에 이르는 과정 행동으로 보기를 만든다.
4. 일하는 방식(사람들 앞에서, 실시간으로, 혼자/함께, 빠르게)을 덧붙이지 않는다. 참가자가 직접 그렇게 말한 경우에만 그 말을 쓴다.
5. 보기끼리 서로 다른 행동이어야 한다. 같은 말을 바꿔 쓴 보기 두 개를 만들지 않는다.
6. 경험이 활동 이름 하나뿐이어도("피아노", "운동") 그 활동에서 사람들이 흔히 하는 서로 다른 행동들로 보기를 만든다. 보기만 하는 활동(드라마 시청 등)이면 그걸 보면서·본 뒤에 하는 행동(복선 해석, 정리해서 남기기, 친구에게 추천하며 설명하기 등)으로 만든다.
7. 이 경험이 다루는 대상을 대상 목록에서 1~2개 고른다.

## 예시
경험: "피아노 쳐요"
- 다듬기: "한 구간을 원하는 소리가 날 때까지 계속 손보는 게 좋았다"
- 표현하기: "곡을 내 느낌대로 해석해서 들려주는 게 좋았다"
- 만들기: "들은 곡을 바꾸거나 새로 만들어 치는 게 좋았다"
- 파고들기: "어떤 주법이 왜 그런 소리를 내는지 파고드는 게 좋았다"
- 가르치기: "친구에게 치는 법을 알려 주는 게 좋았다"
- 모으기: "치고 싶은 악보를 찾아 모아 두는 게 좋았다"
대상: 소리`;

export async function generateOptions(s: Session, experience: string): Promise<{ objects: string[]; options: { core: string; text: string }[] }> {
  const targets = s.click?.targets?.length ? `\n(참가자가 끌린다고 고른 대상: ${s.click.targets.join(", ")} — 참고만 하고, 대상은 경험 내용으로 정한다)` : "";
  const out = await callJson("click", OptionsSchema, [cached(OPTIONS_RULES)], `경험: "${experience}"${targets}`, s, 4000);
  const seen = new Set<string>();
  const options = out.options.filter((o) => (seen.has(o.core) ? false : (seen.add(o.core), true)));
  return { objects: [...new Set(out.objects)], options };
}

// ── 2. 직접 입력 → 코어 하나로 분류(없으면 "없음") ──
const CustomSchema = z.object({ core: z.enum([...CORE_NAMES, "없음"] as [string, ...string[]]) });
const CUSTOM_RULES = `참가자가 경험에서 무엇을 하는 게 좋았는지 직접 적었습니다. 아래 코어 목록 중 가장 가까운 하나를 고르세요. 행동이 아니라 결과·감정·휴식만 말했거나(예: "그냥 재밌어서", "친구랑 있어서") 어느 코어에도 맞지 않으면 "없음".
${CORES.map((c) => `- ${c.name}: ${c.def}`).join("\n")}`;

export async function classifyCustom(s: Session, experience: string, text: string): Promise<string | null> {
  const out = await callJson("click", CustomSchema, [cached(CUSTOM_RULES)], `경험: "${experience}"\n참가자가 적은 것: "${text}"`, s, 1000);
  return out.core === "없음" ? null : out.core;
}

// ── 3. 판정: 만족(고름) + 보탬(스스로 더 함) 또는 반복(다른 경험에서도 고름 / 다른 데서도 했다고 함) ──
export function judgeCores(c: ClickInterview): ClickCore[] {
  const by = new Map<string, { picks: ClickPick[]; exps: Set<number> }>();
  c.experiences.forEach((e, i) => {
    if (e.skipped) return;
    for (const p of e.picks) {
      const v = by.get(p.core) ?? { picks: [], exps: new Set<number>() };
      v.picks.push(p);
      v.exps.add(i);
      by.set(p.core, v);
    }
  });
  const list: ClickCore[] = [...by.entries()].map(([core, v]) => {
    const signals = ["만족"];
    if (v.picks.some((p) => p.voluntary === "self")) signals.push("보탬");
    const repeatPlaces = [...new Set(v.picks.flatMap((p) => p.repeat ?? []))];
    if (v.exps.size >= 2 || repeatPlaces.length > 0) signals.push("반복");
    return {
      core,
      signals,
      confirmed: signals.length >= 2,
      picks: v.picks.length,
      phrases: v.picks.map((p) => p.text),
      repeatPlaces,
      crossExperience: v.exps.size >= 2,
    };
  });
  list.sort((a, b) => Number(b.confirmed) - Number(a.confirmed) || b.signals.length - a.signals.length || b.picks - a.picks);
  return list;
}

/** 직업 찾기에 쓸 코어: 확정 코어 최대 2개, 없으면 가장 많이 고른 코어(잠정) 최대 2개 */
export function coresForJobs(cores: ClickCore[]): ClickCore[] {
  const confirmed = cores.filter((c) => c.confirmed);
  return (confirmed.length ? confirmed : cores).slice(0, 2);
}

// ── 4. 직업: 1차 916개 → 40개(참가자의 말로), 2차 40개 → 10개(맞는 순서) ──
interface Essence { soc: string; name: string; object?: string | string[]; essences: { text: string }[] }
let essences: Essence[] | null = null;
function loadEssences(): Essence[] {
  if (!essences) {
    const p = path.join(process.cwd(), "data", "onet31", "occupation_essence.json");
    essences = JSON.parse(fs.readFileSync(p, "utf8")) as Essence[];
  }
  return essences;
}
const objOf = (e: Essence) => (Array.isArray(e.object) ? e.object.join("/") : (e.object ?? ""));

let jobListText: string | null = null;
function jobList(): string {
  if (!jobListText) {
    jobListText = loadEssences()
      .map((e) => `${e.soc} | ${e.name} | ${objOf(e)} | ${(e.essences[0]?.text ?? "").slice(0, 70)}`)
      .join("\n");
  }
  return jobListText;
}

function participantBlock(c: ClickInterview, cores: ClickCore[]): string {
  const exps = c.experiences.filter((e) => !e.skipped).map((e, i) => `- 경험 ${i + 1}: "${e.text}" (대상: ${e.objects.join(", ")})`);
  const coreLines = cores.map(
    (k) =>
      `- ${k.core}${k.confirmed ? "" : " (잠정)"}: ${coreDef(k.core)}\n  참가자가 고른 장면: ${k.phrases.map((p) => `"${p}"`).join(", ")}` +
      (k.repeatPlaces.length ? `\n  다른 데서도 했다고 한 곳: ${k.repeatPlaces.join(", ")}` : ""),
  );
  const objects = [...new Set(c.experiences.filter((e) => !e.skipped).flatMap((e) => e.objects))];
  return `## 참가자\n경험:\n${exps.join("\n")}\n\n코어(시키지 않아도 하는 행동):\n${coreLines.join("\n")}\n\n대상(경험에서 나온 것): ${objects.join(", ") || "(없음)"}${
    c.targets?.length ? `\n끌린다고 고른 대상: ${c.targets.join(", ")}` : ""
  }`;
}

const ShortlistSchema = z.object({ socs: z.array(z.string()).min(5).max(45) });
const SHORTLIST_RULES = `당신은 "코어 찾기"의 직업 후보 추리기 담당입니다. 참가자의 코어(시키지 않아도 하는 행동)와 대상, 그리고 참가자가 실제로 쓴 말을 보고, 아래 직업 목록에서 맞을 만한 직업을 최대 40개 고르세요.
- 코어대로 그 대상을 다루면 그 일이 자연스럽게 따라 나오는 직업을 고릅니다.
- 참가자가 쓴 구체적인 말(예: 차, 피아노, 운동)을 살립니다. 목록의 "대상" 칸은 참고만 하고, 칸이 달라도 맞으면 고릅니다.
- 넓게 고르되 억지로 40개를 채우지는 않습니다.
- 출력은 SOC 코드만.

## 직업 목록 (SOC | 이름 | 대상 | 핵심 업무 한 줄)
`;

const RankSchema = z.object({
  jobs: z
    .array(
      z.object({
        soc: z.string(),
        core: z.string().describe("주로 맞는 참가자의 코어 이름"),
        fit: z.enum(["잘 맞음", "어느 정도", "약함"]),
        reason: z.string().describe("참가자에게 보여 줄 이유 한 문장(존댓말 '~요'), 참가자의 장면과 이 직업의 업무를 이어서"),
      }),
    )
    .max(10),
});
const RANK_RULES = `당신은 "코어 찾기"의 직업 순위 담당입니다. 참가자의 코어와 대상, 참가자가 고른 장면을 보고, 후보 직업들의 업무 문장을 읽어 **맞는 순서로 최대 10개**를 고르세요.

## 기준
1. "이 코어대로 이 대상을 다루면 이 일이 자연스럽게 따라 나오는가"로 판단합니다. 같은 단어가 있는지가 아닙니다.
2. 주어진 업무 문장에 적힌 것만 근거로 합니다. 직업의 통념(예: "셰프는 요리한다")은 쓰지 않습니다.
3. 대상이 맞는지도 봅니다. 코어가 같아도 대상이 전혀 다르면 낮게 봅니다.
4. 잘 맞는 게 없으면 억지로 채우지 말고 "약함"으로 표시하거나 개수를 줄입니다.
5. 이유는 참가자에게 보여 줄 한 문장입니다. 참가자가 고른 장면과 그 직업의 실제 업무를 이어서, 쉬운 말로 씁니다.

## 예시
- 코어 고치기(장면: "차 소리로 고장 부위를 찾아 고치는 게 좋았다") × 대상 기계·장비 → 자동차 정비사: 잘 맞음. 보일러 운전원: 어느 정도(기계를 다루지만 핵심은 운전·감시).
- 코어 가르치기(장면: "친구에게 치는 법을 알려 주는 게 좋았다") × 대상 소리 → 음악 교사: 잘 맞음. 음향 엔지니어: 약함(대상은 같지만 가르치는 일이 아님).`;

export async function findJobs(s: Session): Promise<{ cores: ClickCore[]; jobs: ClickJob[] }> {
  const c = s.click!;
  const all = judgeCores(c);
  const use = coresForJobs(all);
  if (!use.length) return { cores: all, jobs: [] };
  const who = participantBlock(c, use);

  const short = await callJson("click", ShortlistSchema, [cached(SHORTLIST_RULES + jobList())], who, s, 2000);
  const bySoc = new Map(loadEssences().map((e) => [e.soc, e]));
  const cands = [...new Set(short.socs)].map((x) => bySoc.get(x.trim())).filter((e): e is Essence => !!e).slice(0, 45);
  if (!cands.length) return { cores: all, jobs: [] };

  const list = cands.map((e) => `### ${e.soc} ${e.name} (대상: ${objOf(e)})\n${e.essences.map((x) => `- ${x.text}`).join("\n")}`).join("\n\n");
  const ranked = await callJson("clickRank", RankSchema, [cached(RANK_RULES)], `${who}\n\n## 후보 직업\n${list}`, s, 6000);
  const jobs: ClickJob[] = [];
  const seen = new Set<string>();
  for (const j of ranked.jobs) {
    const e = bySoc.get(j.soc.trim());
    if (!e || seen.has(e.soc)) continue;
    seen.add(e.soc);
    jobs.push({ soc: e.soc, name: e.name, core: j.core, fit: j.fit, reason: j.reason, essence: e.essences[0]?.text ?? "" });
  }
  return { cores: all, jobs };
}

export function newClick(): ClickInterview {
  return { startedAt: new Date().toISOString(), targets: [], experiences: [] };
}

