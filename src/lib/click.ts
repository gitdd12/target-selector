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
  objects: z.array(z.enum(TARGET_SHORTS)).max(2).describe("이 경험이 다루는 대상(대상 목록에서 0~2개, 맞는 게 없으면 빈 배열)"),
  options: z
    .array(
      z.object({
        core: z.enum(CORE_NAMES),
        text: z.string().describe("그 코어의 정의를 참가자의 장면 말로 풀어 쓴 한 문장. '~하는 게 좋았다'로 끝남"),
      }),
    )
    .max(LIMITS.options),
  followup: z
    .string()
    .nullable()
    .describe("능동적인 행동이 없는 경험이라 보기를 만들 수 없을 때만, 참가자에게 다시 물을 짧은 질문 한 문장(존댓말). 그 외에는 null"),
});

const OPTIONS_RULES = `당신은 "코어 찾기" 클릭형 인터뷰의 보기 작성자입니다.
참가자가 "최근에 몰입했던 일, 기억에 남거나 재미있었던 일"로 경험 하나를 말했습니다(알바, 취미, 드라마 시청 같은 사소한 것일 수도 있습니다). 그 경험 안에서 참가자가 실제로 **하고 있었을 법한 행동**을 아래 코어 목록에서 골라 클릭 보기로 만드세요. 참가자는 자기 행동을 말로 잘 풀지 못하기 때문에, 보기를 보고 "아, 이거예요"라고 알아보게 하는 것이 목적입니다.

## 코어 목록 (이 17개 밖의 코어는 쓰지 않는다)
${CORES.map((c) => `- ${c.name}: ${c.def}`).join("\n")}

## 대상 목록
${TARGETS.map((t) => `- ${t.short}${t.hint ? ` (${t.hint})` : ""}`).join("\n")}

## 규칙
1. 그 경험에서 **그 행동이 뚜렷하게 나올 수 있는** 코어만 그럴듯한 순서로 고른다. 보통 5~8개, 근거가 약하면 더 적어도 된다(최대 ${LIMITS.options}개). 개수를 채우려고 아무 경험에나 붙는 보기(정리해 두기, 다시 보며 틀린 곳 찾기, 찾아 모아 두기, 원리 파고들기)를 넣지 않는다. 같은 코어를 두 번 쓰지 않는다.
2. 보기 문장은 그 코어의 정의를 **참가자의 장면 말로** 풀어 쓴 한 문장이다. 참가자가 쓴 구체적인 단어(차, 피아노, 롤 등)를 살린다. "~하는 게 좋았다"로 끝내고, 20~45자로 쓴다. 코어 이름은 쓰지 않는다.
3. **행동만** 쓴다. 결과나 상대의 반응을 뜻하는 말은 모두 쓰지 않는다(이기다·지다·완성하다·잘되다·놀라다·칭찬받다·뿌듯하다·실력이 늘다·남이 기뻐하다·시간 가는 줄 모르다 등). 참가자가 결과만 말했으면 그 결과에 이르는 과정 행동으로 보기를 만든다.
4. 일하는 방식(사람들 앞에서, 실시간으로, 혼자/함께, 같이, 빠르게, 몰릴 때)을 덧붙이지 않는다. 참가자가 직접 그렇게 말한 경우에만 그 말을 쓴다.
5. **참가자가 말한 장면과 그 역할이 실제로 하는 일 안에서만** 보기를 만든다. 리플레이를 말했으면 플레이 중 행동은 쓰지 않는다. 알바는 직원이 실제로 할 수 있는 일만 쓴다. 활동 이름만 있으면 세부 종목을 가정하지 않는다("운동"을 헬스로 가정하지 않기).
6. 보기끼리 서로 다른 행동이어야 한다. 사용자가 둘 중 무엇을 골라야 할지 헷갈릴 만큼 비슷한 보기 두 개를 만들지 않는다.
7. 헷갈리기 쉬운 코어의 경계:
   - 고치기는 안 되는 걸 되게 하는 것, 다듬기는 되는 걸 더 낫게 하는 것, 잡아내기는 틀린 곳·이상한 점을 찾아내는 것(고치는 건 아님).
   - 조종하기는 기계·탈것·공정 같은 실물 장치를 조작할 때만(게임 캐릭터 조작은 아님).
   - 설득하기는 생각이 다른 상대가 있을 때만. 판정하기는 여럿에게 같은 기준을 적용해 가를 때만.
   - 잇기는 다른 사람들끼리 이어 줄 때만(내가 누군가와 이야기하는 건 아님).
   - 표현하기는 내 생각·감정·이야기를 꺼낼 때만(홍보·안내는 아님).
   - 파고들기는 답이나 원인을 깊이 캐는 것(사용법 익히기는 아님).
8. 보기만 하는 활동(드라마 시청 등)이면 그걸 보면서·본 뒤에 **참가자가 했을 법한** 행동(복선이나 인물 해석하기, 줄거리를 정리해 남기기, 친구에게 설명하며 추천하기 등)으로 만든다.
9. 능동적인 행동이 전혀 없는 경험이면(예: "딱히 없는데 그냥 누워서 폰 봐요") 행동을 지어내지 말고 options를 비우고, followup에 다시 물을 짧은 질문을 쓴다(예: "폰으로 주로 뭘 보세요? 그중 최근에 기억나는 거 하나만 말해 주세요."). 보기를 만들 수 있으면 followup은 null.
10. 이 경험이 다루는 대상을 대상 목록에서 0~2개 고른다. 맞는 대상이 없으면 억지로 고르지 않는다.

## 예시
경험: "피아노 쳐요"
- 다듬기: "한 구간을 원하는 소리가 날 때까지 계속 손보는 게 좋았다"
- 표현하기: "곡을 내 느낌대로 해석해서 들려주는 게 좋았다"
- 만들기: "들은 곡을 바꾸거나 새로 만들어 치는 게 좋았다"
- 파고들기: "어떤 주법이 왜 그런 소리를 내는지 파고드는 게 좋았다"
- 가르치기: "친구에게 치는 법을 알려 주는 게 좋았다"
- 모으기: "치고 싶은 악보를 찾아 모아 두는 게 좋았다"
대상: 소리`;

export async function generateOptions(
  s: Session,
  experience: string,
  followedUp = false,
): Promise<{ objects: string[]; options: { core: string; text: string }[]; followup: string | null }> {
  const targets = s.click?.targets?.length ? `\n(참가자가 끌린다고 고른 대상: ${s.click.targets.join(", ")} — 참고만 하고, 대상은 경험 내용으로 정한다)` : "";
  const again = followedUp ? "\n(이미 한 번 다시 물은 뒤의 답입니다. 다시 묻지 말고, 행동이 하나라도 보이면 보기를 만드세요. 정말 없으면 options를 비우고 followup은 null.)" : "";
  const out = await callJson("click", OptionsSchema, [cached(OPTIONS_RULES)], `경험: "${experience}"${targets}${again}`, s, 4000);
  const seen = new Set<string>();
  const options = out.options.filter((o) => (seen.has(o.core) ? false : (seen.add(o.core), true)));
  return { objects: [...new Set(out.objects)], options, followup: options.length ? null : followedUp ? null : out.followup };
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

/** 직업 찾기에 쓸 코어: 확정 코어 최대 2개 + (확정이 있으면) 잠정 코어 하나를 참고로. 확정이 없으면 가장 많이 고른 코어(잠정) 최대 2개 */
export function coresForJobs(cores: ClickCore[]): ClickCore[] {
  const confirmed = cores.filter((c) => c.confirmed).slice(0, 2);
  if (!confirmed.length) return cores.slice(0, 2);
  const extra = cores.find((c) => !c.confirmed);
  return extra ? [...confirmed, extra] : confirmed;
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

export async function findJobs(s: Session): Promise<{ cores: ClickCore[]; jobs: ClickJob[]; candidates: string[] }> {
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
export async function refindJobs(s: Session): Promise<{ jobs: ClickJob[]; rejected: ClickJob[]; note: string; candidates: string[] }> {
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

export function newClick(): ClickInterview {
  return { startedAt: new Date().toISOString(), targets: [], experiences: [] };
}

