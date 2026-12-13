// 코어×직업 "본질 유사도" 매칭(재설계, docs/직업매칭_본질기반_재설계_2026-09-30.md 참고).
// 업무 문장 커버리지 대신, 코어(행동 방식, HOW)를 직업의 본질(1~3문장, data/onet31/occupation_essence.json)과
// 직접 비교해 유사도를 판정한다. 대상(object)은 이 판정과 무관하게 jobfinder.ts에서 태그 일치로만 가른다(§32).
// 가치관은 이 판정 안에 함께 들어간다 — 별도 가중치 공식 없이, 코어 판정과 같은 방식(LLM이 데이터를 보고
// 한 번에 녹여서 점수 하나를 냄)으로 처리한다. §32 설계 로그 참고.
import fs from "node:fs";
import path from "node:path";
import { z } from "zod";
import { callJson, cached } from "./llm";
import { EXP_WINDOWS, type Behavior, type Session } from "./types";

export interface OccupationEssence {
  soc: string;
  name: string;
  essences: { text: string; grounded_in: string[] }[];
  confidence: "high" | "medium" | "low";
  object: string; // 검색용 대상 18개 중 하나(본질 문장 기준으로 한 번만 태깅, §27·§31 설계 로그)
  // 가치관 판정용 O*NET Work Styles·Work Context 데이터(§32). 약어 범례는 MATCH_RULES 안에 있다.
  // 두 다 없는 직업(916개 중 일부, O*NET이 아직 평가 안 함)은 가치관 단계를 건너뛰고 코어만으로 본다.
  work_styles?: Record<string, number>;
  work_context?: Record<string, number>;
}

export interface CoreEssenceMatch {
  soc: string;
  name: string;
  match: number; // 0~95
  reasoning: string;
  valuesEffect: "" | "안맞음" | "잘맞음"; // 가치관 단계(§32, 미검증)가 영향을 줬는지. 빈 문자열이면 영향 없음
  valuesNote: string; // valuesEffect가 있을 때만 사용자에게 보여줄 한 줄. 없으면 빈 문자열
}

const BATCH_SIZE = 40;
// 코어가 여럿이면(최대 3개) 예전엔 코어마다 순서대로(동시성 4) 916개를 다 돌아서, 세션 하나에 Vercel 함수
// 시간제한(300초)을 넘는 경우가 실제로 나왔다(가치관 판정이 합쳐지며 배치당 응답이 길어진 영향도 있음).
// 코어 전체의 배치를 한 풀에 섞어 동시에 돌리는 쪽(matchCoresToEssences)으로 바꿔서 전체 시간을 줄인다.
const CONCURRENCY = 10;

let essenceData: OccupationEssence[] | null = null;
let essenceBySoc: Map<string, OccupationEssence> | null = null;
function loadEssences(): OccupationEssence[] {
  if (!essenceData) {
    const p = path.join(process.cwd(), "data", "onet31", "occupation_essence.json");
    essenceData = JSON.parse(fs.readFileSync(p, "utf8")) as OccupationEssence[];
  }
  return essenceData;
}

/** soc로 본질 데이터 하나를 찾는다(직업 목록 작성 시 설명·대상 태그를 가져오는 용도). */
export function getEssence(soc: string): OccupationEssence | undefined {
  if (!essenceBySoc) essenceBySoc = new Map(loadEssences().map((o) => [o.soc, o]));
  return essenceBySoc.get(soc);
}

/** 이 직업의 본질 문장을 사람이 읽을 한 덩어리로("desc"에 쓸 설명). */
export function essenceDesc(soc: string): string {
  return getEssence(soc)?.essences.map((e) => e.text).join(" / ") ?? "";
}

const MatchSchema = z.object({
  items: z.array(
    z.object({
      n: z.number().int().describe("판정할 직업 번호"),
      match: z.number().int().min(0).max(95).describe("코어와 이 직업 본질의 유사도(0~95, 100은 과장이라 안 씀). 가치관 단계에서 점수를 내렸으면 내린 뒤의 값"),
      reasoning: z.string().describe("왜 이 점수인지 한 문장(근거로 쓴 본질 문장 구절 포함)"),
      values_effect: z
        .enum(["", "안맞음", "잘맞음"])
        .describe("가치관 판정(§32) 결과. 명백한 충돌로 점수를 내렸으면 '안맞음', 명백히 잘 맞아서 표시만 했으면 '잘맞음'(점수는 안 바꿈), 애매하거나 데이터가 없거나 코어와 겹치면 빈 문자열(이때는 values_note도 항상 빈 문자열)"),
      values_note: z.string().describe("values_effect가 빈 문자열이 아닐 때만: 사용자에게 그대로 보여줄 한 줄(해요체). 왜 안 맞을 수 있는지 / 왜 잘 맞는지"),
    }),
  ),
});

// 밴드·절차는 ~63건 교차검증(수동 10코어 + 서브에이전트 2세트 24건씩)으로 도출.
// docs/직업매칭_본질기반_재설계_2026-09-30.md §16-17 참고.
const MATCH_RULES = `당신은 "코어 찾기"의 코어-직업 유사도 판정 담당입니다. 참가자의 코어(행동 방식, HOW)를 받아, 주어진 직업들의 본질과 얼마나 닮았는지 판정합니다.

## 핵심 원칙
- 코어는 "동작"(어떻게 하는가, HOW)과 "다루는 것의 모양"(어떤 형태의 대상·상황에 그 동작을 쓰는가) 두 가지로 이뤄집니다. 이 둘은 참가자의 구체적인 에피소드에서 이미 한 번 추상화된 **본질적 패턴**입니다 — 특정 상황의 세부사항이 아니라 반복되는 방식 자체로 읽으세요.
- "도메인 무관"은 **특정 산업·분야 이름에 안 묶인다**는 뜻일 뿐, **대상의 모양을 안 가린다**는 뜻이 아닙니다. 단, "모양"은 리터럴한 재질·분야(사람이냐 기계냐, 숫자냐 물건이냐)가 아니라 **구조적 패턴**으로 비교합니다. 완결된 목록은 아니지만 예시로: 몇 개의 요소가 어떤 관계로 얽혀 있는가(단일 vs 다중/시스템), 물리적으로 조작 가능한가 추상적/상징적인가, 상태가 시간에 따라 변하는가, 상대가 반응하는 사람·생물인가 반응 없는 사물인가, 이미 정해진 틀 안에서 움직이는가 열려 있어 처음부터 구성해야 하는가 — 이런 식의 구조를 봅니다. 예: "여러 상호의존적 요소를 조율해 전체 효율을 높인다"는 모양은 사람 조직 관리에도 공장 설비 최적화에도 똑같이 적용됩니다(재질은 달라도 구조가 같음). 반대로 재질이 같아 보여도(둘 다 숫자) 구조가 다르면(과거 재구성 vs 미래 예측) 다른 모양입니다. 본질 문장이 다루는 대상이 이 구조와 아예 안 맞으면(예: 코어의 모양이 "여러 개의 물리적 개체"인데 본질은 추상적 수치 분석뿐이면) 동작만 보고 점수를 주면 안 되고, 적용할 길이 없다는 뜻으로 낮게 봅니다.
- 직업의 본질은 그 직업이 왜 그 직업인지를 이루는 핵심 일(WHAT)입니다. **두 문장이 "닮았는지"(의미적 유사도)를 묻는 게 아닙니다** — "이 코어대로 행동하면 이 본질적인 일이 자연스럽게 따라 나오는가"(함의 관계)를 묻습니다. 표면 단어가 거의 안 겹쳐도 함의가 강하면 고득점이고(예: "정의와 관측을 캐묻는다"는 "기존 원리에서 새 원리를 이끌어낸다"와 단어는 안 겹쳐도 함의가 강함), 표면이 닮아도(같은 기법·같은 활동 단어) 함의가 약하면(지향이 반대, 목적이 다름) 저득점입니다. 유사도로 판단하면 틀립니다.
- 본질 문장에 실제로 적힌 동사만 근거로 삼습니다. 그 직업의 대중적 이미지·통념(예: "건축가는 손으로 짓는다", "셰프는 요리한다")에 기대지 마세요 — 주어진 문장이 설계·조율·관리를 말하면 그게 본질이고, 손으로 짓는 이미지는 무시합니다.
- 직업의 부수적 업무(행정, 소통 등 본질 문장에 안 들어간 것)는 고려하지 않습니다.

## 판정 절차
1. 코어의 동작(HOW)과 다루는 것의 모양(구조적 패턴, 리터럴 재질 아님)을 각각 추출한다. 본질 문장이 다루는 대상·상황이 그 구조와 아예 안 맞으면(예: 여러 상호작용 요소 vs 단일 추상 수치, 변화하는 상태 vs 고정된 사물) 동작이 비슷해 보여도 적용할 길이 없다는 뜻이니 5~15로 본다 — 리터럴 재질(사람/기계/숫자)만 다르고 구조가 같으면 이 게이트에 안 걸린다. 이 게이트에 걸린 경우 아래 2~7단계로 더 따질 필요 없다. 표면 동사(관찰하다·확인하다·점검하다 등)가 본질 문장에 있다고 바로 구조가 맞다고 보지 마세요 — 그 동사가 적용되는 대상이 실제로 코어의 모양과 같은 구조(예: 단일 기계의 자체 공정 확인 vs 여러 상호작용 요소로 이뤄진 시스템 파악)인지를 봅니다.
2. 본질 문장이 여러 개면, 이 직업이 "하나의 흐름(진단→수리처럼 한 사람이 순서대로 다 함)"인지 "사실상 독립적인 두 하위 역할(통역/번역처럼 다른 사람이 한쪽만 할 수도 있음)"을 한 SOC로 묶은 것인지 구분한다.
   - 한 흐름이면: 가장 잘 맞는 문장 하나를 기준으로 삼는다(평균 내지 않음).
   - 독립된 두 역할이면: 최선 매칭에 올라타지 말고 두 역할의 점수를 평균한 중간값을 쓴다(한쪽에만 맞는데 전체를 고점으로 주면 과장).
3. 반상관(anti-correlation) 확인: 본질 문장이 코어와 **같은 축에서 명시적으로 반대 방향**을 요구하는가(예: 본질은 "신속히"인데 코어는 "모든 위험을 다 점검하기 전엔 움직이지 않는다" — 속도축에서 정반대)? 그렇다면 피상적 겹침이 있어도 중간이 아니라 낮은 쪽(20~35)으로 깎는다. 단순 무관보다 나을 게 없거나 더 낮을 수 있다.
4. 입장/태도 충돌 확인: 기법(예: 협상·조율)은 겹치는데 그 기법을 쓰는 지향이 코어와 반대인가(중립 조정 vs 한쪽을 대리하는 변론처럼)? 둘을 구분한다.
   - **본질 문장 안에 코어와 지향이 일치하는 부분과 안 맞는 부분이 섞여 있을 뿐**이면(예: 소송은 경쟁 지향과 맞고 계약서 작성은 안 맞음) "본질 내부 분열"로 보고 45~65 구간.
   - **본질 문장 전체가 코어와 정반대 지향을 요구**하면(예: 코어는 중립 조정인데 본질은 한쪽만 대리하는 변론 그 자체) 기법 자체가 겹쳐도 30~45 구간으로 더 낮게 본다 — 지향이 반대면 기법 겹침은 장식일 뿐이다.
5. 방향성 확인: 같은 인지 동작(패턴 찾기, 신호 감지 등)이지만 시간/목적의 방향이 반대인가(미래 예측 vs 과거 재구성)? 그렇다면 45~65 구간으로 본다.
6. 수단/목적 확인: 코어가 이 본질을 이루는 유일한 경로인가? 두 가지를 구분한다.
   - **같은 목표를 이루는 여러 경로 중 하나일 뿐**이면(예: 이야기식 전달이든 반복훈련식이든 "학생의 이해를 돕는다"는 같은 목표를 이룸) 다른 충돌이 없어도 65점을 넘기지 않는다. **단, 본질 문장이 "다양한 방법으로"처럼 표면 기법을 안 가리면서도 그 안에 더 깊은 불변 원리를 같이 명시한 경우**(예: "학생의 필요에 맞게 교수법을 조정한다" — 기법은 안 가려도 "상대를 보고 그 자리에서 맞춘다"는 원리는 명시함) **코어가 그 표면 기법(이야기 전달 등) 중 하나만 가리키면 이 규칙대로 65 이내로 캡을 걸지만, 코어가 그 불변 원리 자체(적응적으로 맞추는 성향)를 가리키면 이 규칙을 적용하지 않고 7단계(동어반복/핵심 메커니즘)로 간다** — "범용적으로 보이는 본질"이 모든 코어를 다 낮게 묶는 게 아니라, 표면 기법만 맞히는 코어만 낮게 묶는다.
   - **활동 단어만 겹치고 그 활동이 섬기는 목표 자체가 코어가 신경 쓰는 것과 다르면**(예: "가르침"이 있지만 그 목표가 "사람의 성장"이 아니라 "시스템 도입 성공"일 때) 수단-중-하나보다 더 낮게, 20~40 구간으로 본다 — 목표가 다르면 수단의 겹침은 장식일 뿐이다.
7. 위 충돌이 전혀 없고 본질 문장이 코어를 거의 동어반복적으로 재진술하면 90~95, 코어가 본질의 주 메커니즘이되 부차 요소나 한 단계 더 나간 산출물이 섞여 있으면 70~88을 준다. 흔적이 거의 없으면 5~15, 약하게만 있으면 20~35.

## 밴드 요약
- 90~95: 본질 문장에서 직업 고유명사를 빼면 코어 설명과 거의 같다(동어반복).
- 70~88: 코어가 본질의 핵심 메커니즘 그 자체(단, 부차 요소·한 단계 더 나간 산출물 정도만 벗어남). 입장 충돌·반상관·방향 불일치 없음.
- 45~65: 본질 내부 분열(일부만 지향 불일치), 방향 불일치, "여러 경로 중 하나". 충돌 요소가 부차적이면 65쪽, 더 중심적이면 45쪽.
- 30~45: 본질 전체가 코어와 반대 지향을 요구(기법은 겹쳐도 지향이 정반대).
- 20~40: 활동 단어는 겹치지만 그 활동의 목표 자체가 코어와 다름(목적-수단 불일치).
- 20~35: 흔적이 약함, 또는 반상관(같은 축에서 명시적으로 반대 방향 요구)으로 깎인 경우.
- 5~15: 완전 무관.

## 채점 예시(앵커 — 교차검증을 거친 기준점입니다. 새 코어·직업을 판정할 때 이 예시들과 비교해 점수 수준을 맞추세요)

**90~95 — 동어반복**
- "숨겨진 패턴을 찾아 미래를 예측하려 한다" × 데이터 과학자(본질: "대량의 데이터를 통계적으로 처리·분석하고 예측 모델을 구축·검증한다") → 93. 본질이 코어를 거의 그대로 재진술.
- "복잡한 갈등 상황에서 양쪽 입장을 조율해 타협점을 찾는다" × 조정·중재인(본질: "분쟁 당사자를 면담해 쟁점과 이해관계를 파악하고 조정 기법으로 합의를 이끌어낸다") → 95. 직무명 자체가 코어의 재진술.
- "다른 사람을 가르치고 성장을 돕는다" × 초등학교 교사(본질: "강의·토론·시연 등 다양한 방법으로 학생을 개별·집단으로 지도하고 학생의 필요에 맞게 교수법을 조정한다") → 92. 헤드라인 동사("지도한다")와 거의 동어반복. **바로 아래 45~65의 "이야기 전달×초등교사=55"와 대조**: "이야기 전달"은 본질이 말하는 "다양한 방법" 중 하나(구체적 기법)일 뿐이라 캡이 걸리지만, "가르치고 성장 돕기"는 기법이 아니라 그 일의 정체성 자체(헤드라인 동사)를 가리켜서 거의 동어반복 — 같은 직업이라도 코어가 헤드라인 동사를 가리키는지 그 밑의 구체적 기법 하나를 가리키는지에 따라 92와 55로 전혀 다른 점수가 나옴.

**70~88 — 핵심 메커니즘 + 부차 요소/한 단계 더 나간 산출물**
- "숨겨진 패턴을 찾아 미래를 예측하려 한다" × 보험계리사(본질: "통계자료를 분석해 사망률·사고율 등을 추정하고 보험료·준비금을 산정한다") → 78. 패턴에서 추정까지는 코어 그대로지만 "보험료 산정"은 그 추정을 쓴 한 단계 더 나간 산출물.
- "손으로 직접 만지고 조립하며 작동 원리를 체득한다" × 로봇 기술원(본질: "로봇 장비를 조립·설치하고 고장 원인을 진단해 부품을 수리·정비한다 / 로봇의 동작과 경로를 프로그래밍·보정해 성능을 시험하고 최적화한다") → 78. 조립·수리는 핵심 메커니즘과 일치하지만 "프로그래밍·보정"은 손이 아니라 코드를 통한 작업이라 부차 요소로 깎임.
- "복잡한 갈등 상황에서 양쪽 입장을 조율해 타협점을 찾는다" × 변호사(본질 중 "민사 분쟁에서 양측이 받아들일 수 있는 합의를 끌어내기 위해 협상한다") → 85. 이 직업의 본질 문장엔 소송 준비·법정 변론·문서 자문·협상이 다 있는데, 그중 협상 문장이 코어의 거의 동어반복이라 최선매칭(절차 2)으로 이 점수. 같은 직업이라도 어느 본질 문장을 최선매칭으로 잡느냐에 따라 전혀 다른 점수가 나온다는 걸 보여줌.

**45~65 — 본질 내부 분열 / 방향 불일치 / 수단 중 하나**
- "남과의 경쟁에서 지는 걸 못 견뎌 끝까지 이기려 든다" × 변호사(본질: "법정이나 정부기관에서 의뢰인을 대리해 변론하고 증거·증인을 다룬다") → 55. 소송(대리 변론)은 경쟁·승부 지향과 맞지만 같은 직업의 본질에 계약서 작성 같은 비경쟁적 업무도 섞여 있어 본질 내부 분열.
- "숨겨진 패턴을 찾아 미래를 예측하려 한다" × 형사·수사관(본질: "수사 기록과 증거를 분석해 사건을 재구성하고 보고서·영장을 준비한다") → 45. 패턴을 찾는 수단은 겹치지만 "과거 재구성"과 "미래 예측"은 방향이 반대.
- "하나의 결과물을 완벽하다고 느껴질 때까지 수없이 고치고 다시 만들기를 반복한다" × 통역사·번역가(본질: "구술 또는 문서 내용을 원문의 의미·맥락·어조를 유지하며 다른 언어로 통역·번역한다") → 48. 번역(반복 수정 가능)과 통역(실시간, 수정 불가)이 같은 SOC에 묶인 독립적 두 역할이라 최선매칭이 아니라 평균.
- "어떤 정보든 사람들의 기억에 남도록 이야기의 흐름과 캐릭터, 감정선을 입혀 전달한다" × 초등학교 교사(본질: "강의·토론·시연 등 다양한 방법으로 학생을 개별·집단으로 지도하고 학생의 필요에 맞게 교수법을 조정한다") → 55. 이야기식 전달이 효과적인 방법인 건 맞지만, 본질 문장이 "다양한 방법으로"라고 못 박아 특정 HOW를 요구하지 않는다고 명시함(수단 중 하나) — 반복 훈련 같은 다른 교수법 코어도 같은 본질에 비슷한 점수를 받아야 하므로, 70~88(특정 HOW를 구체적으로 요구)만큼 주면 안 됨.

**30~45 — 본질 전체가 코어와 반대 지향 (아직 검증된 실물 예시 없음 — 아래 "주의" 참고)**
- 이 밴드는 본질 문장 전부가 코어와 정반대 지향일 때를 가정한 것인데, 실제로 본질이 2개 이상인 직업은 대개 한쪽 문장은 안 맞아도 다른 문장이 맞는 경우가 많아 "전체가 반대"인 순수 사례를 찾기가 생각보다 어렵다(변호사도 처음엔 이 밴드의 예시였으나, 본질 문장에 "협상" 업무가 원래 빠져 있던 게 드러나 70~88 쪽으로 옮겨감 — 아래 70~88 네 번째 예시 참고). 본질 문장이 하나뿐인 직업에서는 여전히 적용될 수 있다.

**주의 — 본질 문장이 실제 그 직업을 완전히 대표하지 않을 수 있음**
- "복잡한 갈등 상황에서 양쪽 입장을 조율해 타협점을 찾는다" × 변호사(본질 중 "법정이나 정부기관에서 의뢰인을 대리해 변론하고 증거·증인을 다룬다"만 봤을 때) → 한쪽만 보면 35로 보이지만, 실제 변호사 본질에는 "민사 분쟁에서 양측이 받아들일 수 있는 합의를 끌어내기 위해 협상한다"도 있고(O*NET 원문 "Negotiate settlements of civil disputes"가 처음 본질 추출 때 빠져 있었음), 이 문장이 코어 B의 거의 동어반복이라 최선매칭 규칙(절차 2)을 적용하면 실제로는 85 수준. **본질 문장 일부만 보고 전체를 판단하면 이렇게 틀릴 수 있다** — 주어진 본질 문장 목록 전체를 반드시 다 확인하고 그중 최선매칭을 찾을 것.

**20~40 — 목적-수단 불일치**
- "다른 사람을 가르치고 성장을 돕는다" × 경영 컨설턴트(본질: "현장 인터뷰와 관찰로 업무 실태를 파악하고 새 시스템 도입을 지원·교육한다") → 38. "교육"이라는 활동 단어는 있지만 그 목표가 "사람의 성장"이 아니라 "시스템 도입 성공"이라 목적이 다름.

**20~35 — 흔적 약함 / 반상관 / 통념 함정**
- "손으로 직접 만지고 조립하며 작동 원리를 체득한다" × 건축가(본질: "공사 현장을 주기적으로 점검해 설계도면과의 일치 여부를 확인하고 관련 전문가들의 작업을 조율한다") → 30. "건축가는 손으로 짓는다"는 통념과 달리 실제 본질 문장은 점검·조율이라 손체득 코어의 흔적이 약함 — 통념이 아니라 문장 자체로 판단한 결과.
- "행동하기 전에 모든 위험 요소를 점검하기 전까지는 섣불리 움직이지 않는다" × 응급구조사(본질: "현장에서 환자의 상태를 신속히 평가하고 응급처치·생명유지술을 시행한다") → 28. 위험을 미리 따져보는 성향 자체는 응급처치 훈련과 어느 정도 겹치지만, 본질의 핵심 동사 "신속히"가 코어의 "섣불리 움직이지 않는다"와 같은 속도축에서 명시적으로 반대라 반상관으로 깎음.

**5~15 — 완전 무관 / shape 불일치**
- "숨겨진 패턴을 찾아 미래를 예측하려 한다" × 이발사(본질: "고객이 원하는 스타일에 맞춰 머리와 수염을 자르고 다듬는다") → 3. 데이터·패턴·예측과 무관한 즉각적 시술.
- "원리를 분석한다"(현상 뒤에 숨은 인과 구조를 찾아내는 성향) × CNC 운전원(본질: "도면·프로그램 사양에 따라 CNC 기계를 설정하고 공구·소재를 장착해 가공을 수행한다 / 가공 중 기계 작동을 관찰·점검하고 프로그램을 수정하며 완성품의 치수를 정밀 측정해 규격을 확인한다") → 8. "관찰·점검·확인" 같은 동사가 있어 분석적으로 보일 수 있지만, 이미 정해진 사양을 그대로 실행하는 일이라 애초에 분석해서 찾아낼 숨은 원리가 없음 — 표면 동사에 속지 않는 예시.

**같은 코어, 다른 도메인 — shape가 리터럴 재질이 아니라 구조로 비교된다는 걸 보여주는 예시**
- "큰 그림에서 여러 요소가 어떻게 맞물리는지 구조를 파악한다" × 시스템 아키텍트(본질: "요구사항을 파악해 시스템 전체 구조(하드웨어·소프트웨어 구성요소)를 설계하고 안정성·보안·확장성을 검증한다") → 94, × 공급망 관리자(본질: "자재·재고 흐름(구매, 창고, 보관, 운송)을 계획하고 최적화한다") → 78. 도메인(소프트웨어·하드웨어 vs 구매·물류)이 완전히 다른데도 "여러 상호의존 요소를 조율해 전체를 이룬다"는 구조가 같아서 둘 다 높음.

## 가치관 판정 (§32 — 아직 실물 사례로 검증 안 됨, 그래서 보수적으로만 쓴다)
이 사람의 가치관 신호(behaviorBlock 뒤에 "이 사람의 가치관" 섹션으로 옴)와 이 직업의 환경 데이터([환경: ...], 코드는 아래 범례)가 **둘 다 있을 때만** 본다. 하나라도 없으면 이 단계를 건너뛰고 1~7단계 점수를 그대로 쓴다(values_effect는 빈 문자열).
- **명백한 충돌**(가치관 신호가 이 직업 환경의 뚜렷한 특징과 같은 축에서 정반대 방향을 명시적으로 말할 때만 — 반상관과 같은 엄격함으로 본다, 조금이라도 애매하면 해당 안 됨): 1~7단계로 나온 점수를 한 단계 아래 밴드로 내린다(예: 70~88이었으면 45~65로). values_effect="안맞음", values_note에 왜 이 직업이 안 맞을 수 있는지 한 문장.
- **명백한 부합**(가치관 신호가 이 직업 환경의 뚜렷한 특징과 뚜렷하게 맞아떨어질 때만): 점수는 바꾸지 않는다 — 가치관이 잘 맞는다고 코어 부족분을 메우지 않는다. values_effect="잘맞음", values_note에 왜 잘 맞는지 한 문장.
- **그 사이 애매한 경우, 가치관 신호가 코어·본질과 이미 겹치는 내용인 경우(예: 코어 자체가 "가르치고 돕는 걸 좋아한다"인데 가치관도 같은 얘기 — 중복이라 더 보여줄 정보가 없음)**: 아무것도 안 한다. values_effect="", values_note="". 점수를 미세하게 조정하지 않는다 — 명백한 충돌/부합 둘 중 하나가 아니면 전부 이쪽으로 처리한다.

## 직업 환경 데이터 범례 (가치관 판정에만 쓴다. O*NET Work Styles·Work Context, §32)
Work Styles(그 직업에 요구되는 성향, 대략 -1.5~3, 높을수록 더 요구됨. 21개 중 직업마다 거의 안 갈리는 7개—신뢰성·세부사항주의·인내력·자신감·겸손·스트레스내구력·성취지향—는 §33에서 뺐다): INV 혁신성 · ICU 지적호기심 · AMB 모호함에 대한 포용력 · INI 주도성 · ADP 적응력 · LED 리더십지향 · SIN 진솔함 · EMP 공감 · COO 협조성 · OPT 낙관성 · SOC 사교성 · CAU 신중함 · INT 정직성·윤리성 · SCT 자기통제
Work Context(근무 환경, 1~5, 높을수록 그 요소가 강하거나 자주 나타남 — SCHED·DUR만 예외): COW 사람과의 접촉 빈도 · TEAM 팀 단위 작업 정도 · CUST 외부 고객 상대 · LEADO 타인 조율·리드 정도 · CONF 갈등 상황 빈도 · UNPL 무례하거나 화난 사람 상대 빈도 · IMPACT 이 결정이 동료·회사 결과에 미치는 영향 · FREQ 의사결정 빈도 · FREE 스스로 결정하는 자유 · GOALS 과업·목표를 스스로 정하는 정도 · COMP 경쟁 정도 · TIME 시간 압박 · PACE 장비 속도에 맞춰야 하는 정도 · ERR 실수의 심각성 · EXACT 정확함이 중요한 정도 · REPEAT 같은 일 반복 정도 · SCHED 근무 일정 유형(1=규칙적 고정, 2=날씨·수요에 따라 불규칙, 3=계절에만 일함) · DUR 주당 근무시간(1=40시간 미만, 2=40시간 내외, 3=40시간 초과)

## 출력
- 주어진 모든 직업에 대해 판정합니다(건너뛰지 않습니다). reasoning에는 근거로 쓴 본질 문장의 핵심 구절을 짧게 인용합니다.`;

// 가치관 원문(경험 1~3 안에서 받은 values_signal, §35). 하나도 없으면 가치관 판정은 건너뛴다(§32).
// 2026-12-13 사용자 결정: 직업 점수는 코어만으로 매긴다. 환경·가치관은 직업이 아니라 그 안의 자리(회사·직책)마다
// 달라서 직업 단위로 깎으면 맞을 수 있는 직업을 숨기게 된다. 그래서 가치관 블록과 직업 환경 데이터를 넘기지 않는다
// (MATCH_RULES의 가치관 단계는 "가치관이 없으면 건너뛴다"에 따라 실행되지 않는다). 환경은 결과 화면에서 "자리 고르기"로 따로 보여 준다.
const VALUES_IN_JOB_SCORE = false;

function valuesBlock(s?: Session): string {
  if (!VALUES_IN_JOB_SCORE) return "";
  const lines = EXP_WINDOWS.map((k) => s?.records[k]?.values_signal).filter(Boolean);
  if (!lines.length) return "";
  return `\n\n## 이 사람의 가치관(참고 — 모든 직업 판정에 똑같이 적용)\n${lines.map((l) => `- ${l}`).join("\n")}`;
}

function behaviorBlock(b: Behavior, s?: Session, extraValues?: string[]): string {
  const extra = VALUES_IN_JOB_SCORE && extraValues?.length ? `\n\n## 이 사람의 가치관(참고 — 모든 직업 판정에 똑같이 적용)\n${extraValues.map((l) => `- ${l}`).join("\n")}` : valuesBlock(s);
  return `## 이 사람의 코어(행동 방식)\n- 동작: ${b.action}\n- 다루는 것의 모양: ${b.shape}\n- 영어로: ${b.en}${extra}`;
}

// 직업의 환경 데이터(가치관 판정용, §32). 둘 다 없는 직업(916개 중 일부)은 빈 문자열.
function envLine(o: OccupationEssence): string {
  if (!VALUES_IN_JOB_SCORE) return "";
  const fmt = (m?: Record<string, number>) => (m ? Object.entries(m).map(([k, v]) => `${k}:${v}`).join(" ") : "");
  const parts = [fmt(o.work_styles), fmt(o.work_context)].filter(Boolean);
  return parts.length ? ` [환경: ${parts.join(" / ")}]` : "";
}

function batchUser(b: Behavior, occs: OccupationEssence[], s?: Session, extraValues?: string[]): string {
  const list = occs
    .map((o, i) => `${i + 1}. [${o.name}] 본질: ${o.essences.map((e) => e.text).join(" / ")}${envLine(o)}`)
    .join("\n");
  return `${behaviorBlock(b, s, extraValues)}\n\n## 판정할 직업들\n${list}\n\n각 직업에 match(0~95)·reasoning·values_effect·values_note를 매기세요.`;
}

/** limit개씩 동시에 돌린다. deadline(Date.now() 기준 ms)을 넘기면 새 항목을 더 안 받고, 이미 시작된
 * 항목만 끝낸 뒤 돌아온다 — 호출 하나가 Vercel 함수 시간제한을 넘지 않게 중간에 멈추는 용도(§38). */
async function pool<T>(items: T[], limit: number, deadline: number, fn: (x: T) => Promise<void>) {
  let next = 0;
  await Promise.all(
    Array.from({ length: Math.min(limit, items.length) }, async () => {
      while (next < items.length && Date.now() < deadline) await fn(items[next++]);
    }),
  );
}

export function matchRulesText(): string {
  return MATCH_RULES;
}

/** 916개 직업을 BATCH_SIZE씩 나눴을 때 배치가 몇 개인지(코어 하나를 끝내려면 이만큼의 배치가 다 끝나야 함). */
export function totalBatchCount(): number {
  return Math.ceil(loadEssences().length / BATCH_SIZE);
}

export interface PendingCore {
  ci: number;
  behavior: Behavior;
  doneBatches: number[]; // 이 코어에서 이미 끝낸 배치 번호(순서 무관, §38 중간 저장)
}

export interface MatchProgress {
  byCore: { ci: number; items: CoreEssenceMatch[]; doneBatches: number[] }[];
}

/** 코어 여러 개를 직업 916개 전체의 본질과 한 번에 비교한다. 코어별로 순서대로 돌리지 않고 모든
 * 코어×배치를 하나의 동시성 풀에 섞어 돌려서, 코어가 여럿일 때도 전체 걸리는 시간이 코어 수에 비례해
 * 늘지 않게 한다(§37). 이미 끝낸 배치(doneBatches)는 다시 안 하고, deadline을 넘기면 나머지는 다음
 * 호출(jobfinder.ts가 doneBatches를 보고 이어받음)로 미룬다(§38) — 결과는 배치가 끝나는 대로 누적된다. */
export async function matchCoresToEssences(pending: PendingCore[], deadline: number, s?: Session): Promise<MatchProgress> {
  const all = loadEssences();
  const batches: OccupationEssence[][] = [];
  for (let i = 0; i < all.length; i += BATCH_SIZE) batches.push(all.slice(i, i + BATCH_SIZE));

  const byCore = pending.map((p) => ({ ci: p.ci, items: [] as CoreEssenceMatch[], doneBatches: [] as number[] }));
  const byCi = new Map(byCore.map((c) => [c.ci, c]));

  type Task = { ci: number; behavior: Behavior; batchIndex: number; batch: OccupationEssence[] };
  const tasks: Task[] = pending.flatMap((p) => {
    const done = new Set(p.doneBatches);
    return batches.map((batch, bi) => ({ ci: p.ci, behavior: p.behavior, batchIndex: bi, batch })).filter((t) => !done.has(t.batchIndex));
  });

  await pool(tasks, CONCURRENCY, deadline, async ({ ci, behavior, batchIndex, batch }) => {
    const out = await callJson("jobs", MatchSchema, [cached(MATCH_RULES)], batchUser(behavior, batch, s), s);
    const entry = byCi.get(ci)!;
    for (const it of out.items) {
      const occ = batch[it.n - 1];
      if (!occ) continue;
      entry.items.push({
        soc: occ.soc,
        name: occ.name,
        match: it.match,
        reasoning: it.reasoning,
        valuesEffect: it.values_effect,
        valuesNote: it.values_note,
      });
    }
    entry.doneBatches.push(batchIndex);
  });

  return { byCore };
}

/** 검사 결과용(2026-12-13): 코어 후보 문장 하나를 직업 몇 개(요약판 문구가 추린 것)의 본질과만 비교한다.
 * 916개 전체 대신 추린 목록만 보므로 호출 1번이다. 인터뷰 결과(전체 판정)보다 덜 꼼꼼한 "빠른 결과"다. */
export async function scoreJobsForCore(
  core: string,
  socs: string[],
  s?: Session,
  env?: string[], // 검사에서 나온 환경(맞는 것/피할 것). 가치관 자리에 넣어 직업 환경과 명백히 충돌하면 점수를 깎게 한다
): Promise<{ soc: string; match: number; valuesFit?: "안맞음" | "잘맞음"; valuesNote?: string }[]> {
  const occs = socs.map((soc) => getEssence(soc)).filter((o): o is OccupationEssence => Boolean(o));
  if (!occs.length) return [];
  const b = { action: core, shape: "(검사로 만든 후보라 따로 없음)", en: "" } as Behavior;
  const out = await callJson("jobs", MatchSchema, [cached(MATCH_RULES)], batchUser(b, occs, undefined, env), s);
  return out.items.flatMap((it) => {
    const occ = occs[it.n - 1];
    if (!occ) return [];
    return [{ soc: occ.soc, match: it.match, ...(it.values_effect ? { valuesFit: it.values_effect, valuesNote: it.values_note } : {}) }];
  });
}

let onetTitles: Record<string, { title: string }> | null = null;
/** O*NET 영어 직업 이름(예: "Editors"). 한국어 이름만 보면 다른 일을 떠올릴 수 있어 옆에 붙인다(2026-12-13). */
export function onetTitle(soc: string): string {
  if (!onetTitles) {
    const p = path.join(process.cwd(), "data", "onet31", "occupations.json");
    onetTitles = JSON.parse(fs.readFileSync(p, "utf8")) as Record<string, { title: string }>;
  }
  return onetTitles[soc]?.title ?? "";
}
