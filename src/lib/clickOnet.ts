// O*NET 916개 기반 직업 찾기 (2026-12-16~17). 2026-12-17에 일반 AI 추천(click.ts의 findJobs)으로 바꾸면서 쓰지 않게 됐다.
// 나중에 "이 직업이 실제로 있고 업무가 맞는지" 확인용으로 되살릴 수 있게 그대로 둔다.
import fs from "node:fs";
import path from "node:path";
import { z } from "zod";
import { coresForJobs, judgeCores, participantBlock } from "./click";
import { cached, callJson } from "./llm";
import type { ClickCore, ClickJob, Session } from "./types";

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

const ShortlistSchema = z.object({ socs: z.array(z.string()).min(5).max(45) });
const SHORTLIST_RULES = `당신은 "코어 찾기"의 직업 후보 추리기 담당입니다. 참가자의 코어(시키지 않아도 하는 행동)와 대상, 그리고 참가자가 실제로 쓴 말을 보고, 아래 직업 목록에서 맞을 만한 직업을 최대 40개 고르세요.
- 코어대로 그 대상을 다루면 그 일이 자연스럽게 따라 나오는 직업을 고릅니다.
- 참가자가 쓴 구체적인 말(예: 차, 피아노, 운동)을 살립니다. 목록의 "대상" 칸은 참고만 하고, 칸이 달라도 맞으면 고릅니다.
- 목록의 "대상" 칸은 참가자 쪽 대상과 이름이 다릅니다. 특히 목록의 "신체"는 대부분 **환자의 몸과 치료**를 뜻합니다. 참가자의 "신체 활동"(운동, 움직임, 자세)과 같지 않습니다. 참가자가 치료나 건강을 말하지 않았다면 의료·치료 직업은 고르지 않습니다.
- "핵심 업무 한 줄"은 첫 문장의 일부일 뿐입니다. 직업 이름으로 보아 코어 행동이 들어 있을 법하면 넣습니다(2차에서 업무 문장 전체를 보고 다시 거릅니다).
- 넓게 고르되 억지로 40개를 채우지는 않습니다.
- "이미 보여 준 직업"이 주어지면 그 직업들은 고르지 않습니다.
- 출력은 SOC 코드만.

## 직업 목록 (SOC | 이름 | 대상 | 핵심 업무 한 줄)
`;

const JobOut = z.object({
  soc: z.string(),
  core: z.string().describe("주로 맞는 참가자의 코어 이름"),
  fit: z.enum(["잘 맞음", "어느 정도", "약함"]),
  reason: z.string().describe("참가자에게 보여 줄 이유 한 문장(존댓말 '~요'), 참가자의 장면과 이 직업의 업무를 이어서"),
  shape: z.string().describe("이 일의 모양 한 문장(존댓말 '~요'). 하루하루가 어떻게 굴러가는지 가장 두드러진 점"),
});
const RankSchema = z.object({ jobs: z.array(JobOut).max(10) });
const RANK_BASE = `## 기준
1. "이 코어대로 이 대상을 다루면 이 일이 자연스럽게 따라 나오는가"로 판단합니다. 같은 단어가 있는지가 아닙니다.
2. 코어·대상이 맞는지는 주어진 업무 문장에 적힌 것만 근거로 합니다. 직업의 통념(예: "셰프는 요리한다")은 쓰지 않습니다.
3. 대상이 맞는지도 봅니다. 코어가 같아도 대상이 전혀 다르면 낮게 봅니다.
4. 잘 맞는 게 없으면 억지로 채우지 말고 개수를 줄입니다.
5. fit 기준: **잘 맞음** = 코어 행동과 대상이 둘 다 업무 문장에 직접 적혀 있음. **어느 정도** = 둘 중 하나만 직접 있거나 대상이 가까운 분야. **약함** = 한쪽만 조금 겹침. "잘 맞음"은 정말 그런 것에만 씁니다.
6. 코어가 둘 이상이면 여러 코어가 함께 업무 문장에 있는 직업을 위에 둡니다. "(잠정)"이 붙은 코어는 참고로만 보고 무게를 덜 둡니다.
7. 거의 같은 일(차종만 다른 정비사 등)은 가장 맞는 1~2개만 넣고, 남은 자리에는 다른 갈래의 직업을 보여 줍니다.
8. 이유(reason)는 참가자에게 보여 줄 **직업 설명** 한 문장입니다(화면에는 업무 문장 원문을 따로 보여 주지 않습니다). 이 직업이 실제로 무엇을 하는지 쉬운 말로 알 수 있게 쓰고, 참가자가 쓴 단어나 고른 장면을 하나 넣어 그 업무와 잇습니다. 업무 문장의 약어·전문용어(IEP, HVAC, CAD 등)는 쉬운 말로 바꿉니다. 같은 문장 틀을 반복하지 않습니다.
9. 일의 모양(shape)은 이 일을 하는 하루가 어떤지 한 문장으로 씁니다. 결과가 나오기까지 걸리는 시간(그 자리에서 / 몇 주 / 몇 년), 정해진 절차인지 답이 없는 문제인지, 혼자인지 사람을 계속 상대하는지, 책상인지 현장인지 중 **이 직업에서 가장 두드러진 한두 가지**만 씁니다. 이 칸만은 업무 문장과 함께 이 직업에 대한 일반적인 사실을 써도 됩니다. 참가자가 직업 이름만 보고 오해하지 않게, 실제로 하는 일의 결이 보이게 씁니다. 예: "실험과 계산을 몇 년씩 이어 가야 답이 나오는 연구예요", "고장 난 걸 그 자리에서 고치고 바로 확인해요".`;
const RANK_RULES = `당신은 "코어 찾기"의 직업 순위 담당입니다. 참가자의 코어와 대상, 참가자가 고른 장면을 보고, 후보 직업들의 업무 문장을 읽어 **맞는 순서로 최대 10개**를 고르세요.

${RANK_BASE}

## 예시
- 코어 고치기(장면: "차 소리로 고장 부위를 찾아 고치는 게 좋았다") × 대상 기계·장비 → 자동차 정비사: 잘 맞음. 보일러 운전원: 어느 정도(기계를 다루지만 핵심은 운전·감시).
- 코어 가르치기(장면: "친구에게 치는 법을 알려 주는 게 좋았다") × 대상 소리 → 음악 교사: 잘 맞음. 음향 엔지니어: 약함(대상은 같지만 가르치는 일이 아님).`;

const RefindSchema = z.object({
  note: z.string().describe("참가자에게 보여 줄 한 문장(존댓말 '~요'): 반응에서 짐작한 점과 어떻게 반영했는지"),
  jobs: z.array(JobOut).max(10),
});
const REFIND_RULES = `당신은 "코어 찾기"의 직업 다시 찾기 담당입니다. 참가자가 추천 직업을 보고 "끌려요 / 안 끌려요"를 표시했습니다(이유는 묻지 않았습니다). 안 끌린다고 한 직업의 자리를 채울 새 직업을 후보 중에서 고르세요.

## 반응 읽기
- 안 끌린 직업과 끌린(또는 남겨 둔) 직업을 업무 문장과 일의 모양으로 비교해, 무엇이 안 끌렸을지 짐작합니다. 하는 일, 일의 모양(결과가 나오는 속도, 틀, 사람, 현장 등), 분야 중 어느 쪽 차이인지 봅니다.
- 짐작한 차이를 가진 후보는 피하고, 끌린 직업과 결이 닮은 후보를 앞에 둡니다.
- **코어와 대상이 맞는 것이 먼저**입니다. 반응은 코어를 바꾸지 않습니다. 안 끌렸다고 그 코어의 직업을 통째로 빼지 않습니다.
- 안 끌린 직업이 하나뿐이거나 공통점이 뚜렷하지 않으면 짐작을 크게 넓히지 말고, 그 직업과 아주 비슷한 일만 피합니다.
- note에는 짐작한 점을 단정하지 말고 한 문장으로 씁니다. 예: "안 끌린 일들이 결과가 몇 년씩 걸리는 연구라서, 만들고 바로 확인하는 일 쪽으로 찾았어요."

${RANK_BASE}`;

async function shortlist(s: Session, who: string, exclude: string[] = []): Promise<string[]> {
  const ex = exclude.length ? `\n\n## 이미 보여 준 직업(고르지 않음)\n${exclude.join(", ")}` : "";
  const out = await callJson("click", ShortlistSchema, [cached(SHORTLIST_RULES + jobList())], who + ex, s, 2000);
  const bySoc = new Map(loadEssences().map((e) => [e.soc, e]));
  return [...new Set(out.socs.map((x) => x.trim()))].filter((x) => bySoc.has(x) && !exclude.includes(x));
}

function candidateBlock(socs: string[]): string {
  const bySoc = new Map(loadEssences().map((e) => [e.soc, e]));
  return socs
    .map((x) => bySoc.get(x))
    .filter((e): e is Essence => !!e)
    .map((e) => `### ${e.soc} ${e.name} (대상: ${objOf(e)})\n${e.essences.map((x) => `- ${x.text}`).join("\n")}`)
    .join("\n\n");
}

function toJobs(out: z.infer<typeof JobOut>[], allowed: Set<string>, skip: Set<string> = new Set()): ClickJob[] {
  const bySoc = new Map(loadEssences().map((e) => [e.soc, e]));
  const jobs: ClickJob[] = [];
  const seen = new Set(skip);
  for (const j of out) {
    const e = bySoc.get(j.soc.trim());
    if (!e || seen.has(e.soc) || !allowed.has(e.soc)) continue;
    seen.add(e.soc);
    jobs.push({ soc: e.soc, name: e.name, core: j.core, fit: j.fit, reason: j.reason, essence: e.essences[0]?.text ?? "", shape: j.shape });
  }
  return jobs;
}

export async function findJobsOnet(s: Session): Promise<{ cores: ClickCore[]; jobs: ClickJob[]; candidates: string[] }> {
  const c = s.click!;
  const all = judgeCores(c);
  const use = coresForJobs(all);
  if (!use.length) return { cores: all, jobs: [], candidates: [] };
  const who = participantBlock(c, use);

  const cands = (await shortlist(s, who)).slice(0, 45);
  if (!cands.length) return { cores: all, jobs: [], candidates: [] };
  const ranked = await callJson("clickRank", RankSchema, [cached(RANK_RULES)], `${who}\n\n## 후보 직업\n${candidateBlock(cands)}`, s, 7000);
  return { cores: all, jobs: toJobs(ranked.jobs, new Set(cands)), candidates: cands };
}

/** 다시 찾기: 끌려요·표시 안 한 직업은 그대로 두고, 안 끌려요 자리만 새 직업으로 채운다 */
export async function refindJobsOnet(s: Session): Promise<{ jobs: ClickJob[]; rejected: ClickJob[]; note: string; candidates: string[] }> {
  const c = s.click!;
  const jobs = c.jobs ?? [];
  const disliked = jobs.filter((j) => j.reaction === "dislike");
  const kept = jobs.filter((j) => j.reaction !== "dislike");
  const rejected = [...(c.rejected ?? []), ...disliked];
  if (!disliked.length) return { jobs, rejected: c.rejected ?? [], note: c.refindNote ?? "", candidates: c.candidates ?? [] };

  const use = coresForJobs(c.cores ?? judgeCores(c));
  const who = participantBlock(c, use);
  const shown = new Set([...jobs, ...rejected].map((j) => j.soc));
  let cands = (c.candidates ?? []).filter((x) => !shown.has(x));
  if (cands.length < disliked.length + 8) {
    const more = await shortlist(s, who, [...shown]);
    cands = [...new Set([...cands, ...more])].filter((x) => !shown.has(x));
  }
  const candidates = [...new Set([...(c.candidates ?? []), ...cands])];
  if (!cands.length) return { jobs: kept, rejected, note: "더 보여 드릴 직업을 찾지 못했어요.", candidates };

  const line = (j: ClickJob) => `- ${j.name}: ${j.essence}${j.shape ? ` / 일의 모양: ${j.shape}` : ""}`;
  const reactions = [
    `### 안 끌려요\n${rejected.map(line).join("\n")}`,
    kept.some((j) => j.reaction === "like") ? `### 끌려요\n${kept.filter((j) => j.reaction === "like").map(line).join("\n")}` : "",
    kept.some((j) => !j.reaction) ? `### 표시 안 함(남겨 둠)\n${kept.filter((j) => !j.reaction).map(line).join("\n")}` : "",
  ]
    .filter(Boolean)
    .join("\n\n");
  const user = `${who}\n\n## 참가자의 반응\n${reactions}\n\n## 새로 채울 자리: ${disliked.length}개\n\n## 후보 직업\n${candidateBlock(cands.slice(0, 45))}`;
  const out = await callJson("clickRank", RefindSchema, [cached(REFIND_RULES)], user, s, 6000);
  const fresh = toJobs(out.jobs, new Set(cands), shown)
    .slice(0, disliked.length)
    .map((j) => ({ ...j, fresh: true }));

  // 안 끌린 자리에 새 직업을 끼운다. 모자라면 그 자리는 비운다.
  const queue = [...fresh];
  const next: ClickJob[] = [];
  for (const j of jobs) {
    if (j.reaction !== "dislike") next.push({ ...j, fresh: false });
    else if (queue.length) next.push(queue.shift()!);
  }
  return { jobs: next, rejected, note: out.note, candidates };
}

