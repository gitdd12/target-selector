import { z } from "zod";
import type { CoreCandidates, Framing, TraitResult } from "./traits";

// 직업 검색용 대상 18개(docs/직업추천_재설계 1-1, 2026-10-02에 "몸·건강"을 "신체"에 합쳐 19→18 —
// 두 칸의 경계가 실제 태깅에서 반복적으로 애매했음, docs/직업매칭_본질기반_재설계_2026-09-30.md §31).
// 앞 15개는 10초 선택 화면의 대상, 뒤 3개는 검색 전용.
// 판정 단계가 업무마다 이 중 하나를 표시하고, 확인된 대상(A 목록)도 이 이름으로 적는다.
export const SEARCH_OBJECTS = [
  "신체",
  "재료",
  "기계·장비",
  "공간",
  "물건",
  "생물",
  "사람·관계",
  "글·문서",
  "데이터·숫자",
  "코드",
  "수식",
  "개념·전략·규칙",
  "그림·이미지·디자인",
  "소리·음악",
  "영상",
  "일정·절차",
  "돈·재무",
  "조직·프로젝트",
] as const;
export type SearchObject = (typeof SEARCH_OBJECTS)[number];

// 인터뷰 끝에 팝업에서 고르는 현재 상태(셋 중 하나)
export const SITUATIONS = ["working", "applying", "exploring"] as const;
export type Situation = (typeof SITUATIONS)[number];
export const SITUATION_LABEL: Record<Situation, string> = {
  working: "직장이 있다",
  applying: "가고 싶은 분야를 정했다",
  exploring: "진로 탐색 중이다",
};

// 결과지 문장에 끼워 쓰는 짧은 이름("○○으로 선택하셔서 …")
export const SITUATION_SHORT: Record<Situation, string> = {
  working: "직장이 있음",
  applying: "분야를 정함",
  exploring: "진로 탐색 중",
};

// 경험 3은 선택이다(v0.32): 경험 2가 끝나면 참가자가 "경험 하나 더 이야기하기"를 고를 때만 연다. 로직은 경험 2와 같다.
// hardship·advice는 2026-10-03부터 안 쓴다(§35) — 가치관 신호는 경험 1~3 안에서 ExperienceFields.values_signal로 받는다.
// 타입·기록은 예전 세션 호환을 위해 남겨둔다(WINDOW_ORDER에서만 뺌, 새 세션은 이 두 창을 절대 열지 않는다).
// v0.36(검사부터 시작한 세션): 경험 창은 최대 4개. 인터뷰 1(후보·대상 관련)과 인터뷰 2(관련 없어도 됨)에 나눠 쓴다(Session.expParts).
export type WindowKind = "exp1" | "exp2" | "exp3" | "exp4" | "hardship" | "advice";
export const WINDOW_ORDER: WindowKind[] = ["exp1", "exp2", "exp3", "exp4"];
export const EXP_WINDOWS = ["exp1", "exp2", "exp3", "exp4"] as const;
export type ExpWindow = (typeof EXP_WINDOWS)[number];
export const isExpWindow = (k: WindowKind): k is ExpWindow => (EXP_WINDOWS as readonly string[]).includes(k);
export const WINDOW_LABEL: Record<WindowKind, string> = {
  exp1: "경험 1",
  exp2: "경험 2",
  exp3: "경험 3",
  exp4: "경험 4",
  hardship: "견디기 힘들었던 상황",
  advice: "친구에게 해줄 조언",
};

export interface ChatMessage {
  role: "user" | "assistant";
  content: string;
  at: string;
  // restatement: 채팅 말풍선이 아니라 별도 카드("지금까지 이해한 내용")로 보여주는 재진술
  kind?: "restatement";
}

// 경험 창에서 스펙의 "받아야 할 정보 네 가지"(v0.34). 재진술 카드를 띄우기 전에 각각 확보됐거나 답 없음이어야 한다.
export const COVERAGE_KEYS = ["action", "added", "satisfaction", "repeat"] as const;
export type CoverageKey = (typeof COVERAGE_KEYS)[number];
export const COVERAGE_LABEL: Record<CoverageKey, string> = {
  action: "구체적인 행동과 다룬 대상",
  added: "스스로 보탠 것",
  satisfaction: "만족",
  repeat: "같은 방식이 다시 나온 것",
};
// 예전 세션(v0.33까지)의 확보 항목 이름. 운영자 검토 화면에서만 쓴다.
export const LEGACY_COVERAGE_LABEL: Record<string, string> = {
  scene: "장면",
  actions: "실제 한 행동",
  chosen_parts: "요구받은 것과 본인이 정한 것",
  extra_effort: "요구 이상으로 들인 수고",
  fulfillment: "과정이나 결과물 자체에서 온 만족",
  same_action_diff_object: "같은 행동·다른 대상",
};
export type CoverageValue = "미확보" | "확보" | "답 없음";

export interface Target {
  id: number;
  category: string;
  name: string;
}

// 10초 대상 선택 결과. 반응 시간·시간초과는 스펙상 "사용성 자료"로만 저장한다(코어 점수에 쓰지 않음).
export interface TargetSelection {
  survivors: Target[];
  scores: Record<number, number>;
  timedOut: Record<number, boolean>;
  answerMs: Record<number, number>;
  passedCount: number;
  eliminatedCount: number;
  totalMs: number;
}

export type WindowStatus = "pending" | "active" | "done" | "skipped";
// declined: 경험 3을 고르지 않음(창을 열지 않고 건너뜀)
export type CloseReason = "completed" | "no_experience" | "user_stopped" | "turn_limit" | "misuse" | "declined";

export interface WindowState {
  kind: WindowKind;
  status: WindowStatus;
  messages: ChatMessage[];
  closeReason?: CloseReason;
  // 창이 끝났고 기록 정리(분석)까지 마쳤는지
  recorded: boolean;
  // 재진술 카드가 떠 있고 사용자가 버튼을 누르기를 기다리는 중
  pendingRestatement?: boolean;
  // 이 창에서 재진술 카드가 한 번이라도 떴는지. 뜬 뒤에는 카드가 사라져도 "다음 질문으로 넘어가기" 버튼이 계속 남는다.
  restatedOnce?: boolean;
  // 경험 창의 확보 현황(인터뷰어가 매 턴 갱신, 운영자 검토용)
  coverage?: Partial<Record<CoverageKey, CoverageValue>>;
}

// ── 기록 필드(질문흐름 스펙의 "기록 필드") ─────────────────────────
// 분석자 정리/분석자 항목은 전부 AI가 채운다. 비어 있으면 추정하지 않고 "미상".
const WeightSignal = z.object({ present: z.boolean(), evidence: z.string().describe("대화 속 근거(사용자 표현 인용). 없으면 빈 문자열") });

export const ExperienceFieldsSchema = z.object({
  scene_title: z.string().describe("이 경험을 가리키는 짧은 제목(사용자 표현 위주, 해석 금지)"),
  context_and_objects: z.string(),
  starting_state: z.string().describe("손대기 전 대상의 모습(사용자 표현). 무엇을 가지고 시작했나(이미 있던 것 / 흩어진 재료 / 머릿속 생각 / 모르던 것 / 사람의 상태 등). 따로 묻지 않으므로 이야기에 나온 만큼만 적고, 끝났을 때의 모습도 알면 함께 적는다. 없으면 미상"),
  actions: z.string(),
  required_parts: z.string(),
  added_parts: z.string().describe("스스로 보탠 것: 그 일이 요구하지 않았는데 본인이 정하거나 더 한 부분(방법·순서·범위를 정함, 더 오래·더 여러 번, 따로 알아보거나 도구 마련). 없으면 없음(사용자 답변)"),
  desired_change: z.string(),
  stopping_reason: z.string(),
  fulfillment_signal: z.string(),
  reengagement: z.string().describe("반복 질문의 답: 이번 방식이 나온 다른 실제 경험(무엇에서, 언제, 어떻게, 시켜서 한 것인지). 없으면 없음"),
  external_conditions: z.string(),
  candidate_interpretations: z.array(
    z.object({
      behavior: z.string().describe("가능한 코어 후보를 행동으로(동작 + 다루는 것의 모양 + 기준, 대상 이름 없이). 이름·유형을 붙이지 않는다"),
      evidence: z.string(),
    }),
  ),
  competing_interpretations: z.array(
    z.object({ explanation: z.string(), evidence: z.string() }),
  ),
  comparison_result: z
    .string()
    .describe("반복(같은 방식이 다시 나왔는지) 질문 결과. 없으면 미상"),
  // 확정 기본 조건(스펙 v0.28): 구체 행동이 확보돼 있는가. 흔한 행동이라는 이유로 미충족 판정하지 않는다.
  concrete_action_confirmed: z.boolean().describe("기본 조건: 그 경험에서 이 사람이 실제로 한 구체적인 행동이 확보됐다. 평가·성격 표현만 있고 행동이 없으면 false"),
  // 무게 신호 세 가지(스펙 v0.34 "확정의 실제 조건"). 두 개 이상이면 단일 경험으로 확정. status는 코드가 이 값으로 다시 계산한다.
  // 근거 하나는 신호 하나에만 쓴다(같은 발화를 두 신호의 근거로 겹쳐 쓰지 않는다).
  weight_signals: z.object({
    added: WeightSignal.describe("보탬: 그 일이 원래 요구하는 것 말고 본인이 정하거나 더 한 부분(방법·순서·범위를 직접 정함, 요구보다 더 오래·더 여러 번, 그 방식을 위해 따로 알아보기·도구 마련). 그 일을 하기로 한 것 자체와 마감·평가 때문에 어쩔 수 없이 한 분량은 제외(그 안에서 방식을 스스로 고른 부분은 포함). 오래 했다는 사실은 요구보다 더 한 것일 때만"),
    satisfaction: WeightSignal.describe("만족: 좋았던 이유가 '내가 하려던 게 됐다'거나 '하는 동안 재미있었다'이고 어느 순간 무엇이 좋았는지 짚었다(상대가 괜찮아진 것처럼 사람의 변화가 하려던 결과인 경우 포함). 남의 평가가 같이 있어도 된다. 남의 평가뿐이거나 끝난 후련함뿐이거나 무엇인지 짚지 못하면 제외"),
    repeated: WeightSignal.describe("반복: 이번 방식이 다른 때에, 그 방식을 시키지 않았는데 다시 나왔다. 일 자체는 시켰어도 된다. 대상은 같아도(다른 자소서) 비슷해도(보고서) 멀어도(영상) 된다. 해야 해서 다시 한 것과 하고 싶다는 의향은 제외"),
  }),
  // 확정 신호가 아닌 기록(스펙). 비교 선호는 직업 추천에서, 다른 대상 표시는 직업 추천의 확인된 대상 칸에 쓴다(코어 문장은 대상 이름 없이 쓴다).
  comparison_preference: z.object({
    tried_other_action: z.boolean().describe("같은 대상에서 다른 행동을 직접 해 봤다고 사용자가 스스로 말했다(따로 묻지 않는다). 생각만 했거나 말이 없으면 false"),
    less_engaging: z.enum(["덜 끌림", "똑같이 끌림", "더 끌림", "미상"]).describe("직접 해 본 그 다른 행동이 이 행동과 비교해 어땠나. 해 보지 않았으면 미상"),
    evidence: z.string().describe("사용자 표현 인용. 없으면 빈 문자열"),
  }),
  other_object: z.object({
    present: z.boolean().describe("반복이 나왔다(반복의 근거가 곧 다른 대상이다)"),
    objects: z.string().describe("그 다른 대상(사용자 표현)과 이번 대상과 비슷한지·거리가 먼지. 없으면 빈 문자열"),
    evidence: z.string().describe("사용자 표현 인용. 없으면 빈 문자열"),
  }),
  // 가치관 신호(§35, 2026-10-03부터). 코어 확정과 무관 — 직업 매칭의 가치관 단계(coreEssenceMatch.ts §32)에서만 쓴다.
  // 이 경험에서 유독 좋았거나 힘들었던 주변 조건, 또는 본인도 의식 못 한 성향이 드러났으면 사용자 표현으로 적는다. 없으면 빈 문자열(미묘하거나 애매하면 억지로 채우지 않는다).
  values_signal: z.string().describe("이 경험에서 드러난 가치관·성향 신호(사용자 표현 인용). 없으면 빈 문자열"),
  next_question_and_reason: z.string(),
  status: z.enum(["근거 부족", "후보", "확정(단일 경험)"]),
});
export type ExperienceFields = z.infer<typeof ExperienceFieldsSchema>;

export const ValuesFieldsSchema = z.object({
  values_signal: z.string().describe("이 질문에서 드러난 가치관·성향 근거. 사용자 표현을 인용"),
  concrete_scene: z.string().describe("답이 가리키는 실제 장면이 있으면 사실 그대로, 없으면 미상"),
});
export type ValuesFields = z.infer<typeof ValuesFieldsSchema>;

const CoreSignal = z.object({
  present: z.boolean(),
  quote: z.string().describe("근거가 된 사용자 표현(원문 그대로 짧게). 없으면 빈 문자열"),
});

// ── 코어 판정(모든 창이 끝난 뒤) ───────────────────────────────
// 코어 이름(여섯 단어)은 쓰지 않는다(v0.31). 코어는 행동 설명(동작·다루는 것의 모양)으로 적고,
// 이 행동 설명이 직업 목록의 검색·판정 기준이 된다(docs/직업추천_재설계 0단계).
export const BehaviorSchema = z.object({
  action: z.string().describe("동작(한국어, 짧게). 끝나는 모습이 이 사람의 방식을 가르면 여기에 넣는다. 예: 흐름이 이어지게 순서·배치를 바꾼다 / 원리가 이해될 때까지 파고든다"),
  shape: z.string().describe("② 다루는 것의 모양(대상 이름 없이). 예: 이미 있는 여러 조각 / 힘들어하는 사람의 상태"),
  // v0.35부터 쓰지 않는다(예전 세션 호환용으로 칸만 남김). 끝나는 모습이 이 사람의 방식을 가르는 경우에만 동작 문장 안에 넣는다.
  criterion: z.string().describe("항상 빈 문자열. 끝나는 모습이 중요하면 action 문장 안에 넣는다(예: 원리가 이해될 때까지 파고든다)"),
  en: z
    .string()
    .describe("동작과 다루는 것의 모양을 합친 영어 한 문장. 대상 자리는 일반화(existing parts, a person 등)하고 방식은 구체적으로 남긴다. 업무 문장 판정의 기준이 된다"),
});
export type Behavior = z.infer<typeof BehaviorSchema>;

export const FinalJudgmentSchema = z.object({
  // 경험끼리 같은 코어인지(0-1단계). 두 경험 모두 코어 후보 이상인 쌍마다 판정한다(경험이 셋이면 최대 세 쌍).
  same_core: z
    .array(
      z.object({
        experiences: z.array(z.number().int()).describe("비교한 두 경험의 번호(experience_id). 예: [1, 2]"),
        result: z.enum(["같은 코어", "다른 코어"]),
        quotes: z.array(z.string()).describe("두 경험에서 판정 근거가 된 사용자 표현 인용(experiences와 같은 순서로 두 개)"),
        reasoning: z.string(),
      }),
    )
    .describe("비교할 쌍이 없으면(코어 후보 이상인 경험이 하나 이하) 빈 배열"),
  cores: z.array(
    z.object({
      status: z.enum(["확정(단일 경험)", "확정(반복 확인)"]),
      basis_experiences: z.array(z.number().int()),
      reasoning: z.string(),
      scope_note: z.string().describe("어디까지 확인됐고 어디부터 추정인지"),
      // 이 코어에 실제로 인정한 무게 신호(신뢰도 등급을 코드가 이 값으로 센다). 경험 기록의 신호를 그대로 옮기지 않고,
      // 이 코어의 방식에 해당하는 것만 인정한다(예: 반복 근거가 다른 코어로 판정된 방식이면 false).
      signals: z
        .object({
          added: CoreSignal.describe("보탬"),
          satisfaction: CoreSignal.describe("만족"),
          repeated: CoreSignal.describe("반복"),
        })
        .optional(),
      behavior: BehaviorSchema,
      objects: z.object({
        experience: z.string().describe("이 코어가 실제로 나온 대상(사용자 표현). 반복으로 확인된 다른 대상도 함께"),
        confirmed: z
          .array(z.enum(SEARCH_OBJECTS))
          .describe("확인된 대상: 경험의 대상 + 반복으로 확인된 다른 대상을 검색용 대상 18개로 옮긴 것(중복 없이)"),
      }),
    }),
  ),
  unresolved: z.array(z.object({ label: z.string().describe("보류한 후보를 행동으로 짧게"), reason: z.string() })),
  // 코어 후보(결과지 v0.28): 구체 행동이 있고 무게 신호가 정확히 하나인 행동. 결과지의 "코어 후보" 칸과 해 볼 일(코어 확인)에 쓴다.
  candidates: z
    .array(
      z.object({
        experience: z.number().int().describe("이 후보가 나온 경험의 experience_id"),
        label: z.string().describe("후보를 행동으로 짧게(대상 이름 없이)"),
        signals: z.object({ added: CoreSignal, satisfaction: CoreSignal, repeated: CoreSignal }),
      }),
    )
    .describe("unresolved 중 구체 행동이 있고 무게 신호가 정확히 하나인 것만(근거가 뚜렷한 순, 최대 2개). 신호가 없거나 행동이 불명확하거나 경험끼리 모순인 것은 넣지 않는다. 없으면 빈 배열")
    .optional(),
  cross_experience_pattern: z.string(),
  hold_summary: z
    .string()
    .describe("확정된 코어가 하나도 없을 때: 현재 이야기로는 무엇을 구별하기 어려운가. 있으면 빈 문자열"),
});
export type FinalJudgment = z.infer<typeof FinalJudgmentSchema>;

// ── 결과지 ──────────────────────────────────────────────────
// 결과지 초안. 화면에는 코어 행동 문장(behavior)이 코어의 제목으로 나온다. 코어 이름·유형은 어디에도 쓰지 않는다.
export const ReportSchema = z.object({
  cores: z.array(
    z.object({
      behavior: z.string().describe("이 사람의 코어 행동을 한 문장으로(해요체, 20~30자). 이름이나 유형이 아니라 하는 행동. 대상 이름 없이. 예: 끊긴 흐름이 이어질 때까지 앞뒤를 맞춰 봐요"),
      restatement: z.string().describe("경험: 실제로 있었던 일을 짧은 문장 2~3개로. 문장마다 줄바꿈(\n)으로 구분. 문장당 45자 안팎, 사용자 표현 인용은 짧게"),
      pattern: z.string().describe("파악한 코어: 그 경험에서 파악한 행동 방식을 1~2문장(해요체). 짧고 바로 알아듣게, 센스 있게. 작성 메모·범위 안내·이름 붙이기 금지"),
      cost_note: z.string().describe("이 방식이 힘들어질 때 1문장(해요체): 이 행동 자체가 낳는 부작용(예: 내 몫 밖까지 손대다 시간이 더 듦)만. 못 견디는 상황(가치관 쪽)과 겹치면 쓰지 않는다. 기록에 근거가 없으면 빈 문자열"),
      say: z.string().describe("면접에서 이 경험을 한 문장으로 말한다면(해요체, 큰따옴표 없이, 경험 그대로 요약). 저장만 하고 화면에는 아직 안 나온다"),
    }),
  ),
  // 가치관: 결과지에서 코어와 나란히 놓이는 별도 항목
  values: z.object({
    short: z.string().describe("공식 칸에 들어갈 짧은 문구(20자 안팎, 명사구나 '~하는' 꼴). 없으면 빈 문자열"),
    summary: z.string().describe("가치관을 한 문장으로(해요체)"),
    important: z.string().describe("중요하게 여기는 것 1~2문장(사용자 표현 인용). 근거가 없으면 빈 문자열"),
    hard: z.string().describe("못 견디는 것 1~2문장: 사용자 표현 인용 + 그래서 답답해질 수 있는 상황까지 한꺼번에. 근거가 없으면 빈 문자열"),
    alive: z.string().describe("가치관과 코어가 만나 살아나는 일·환경 1~2문장"),
    stuck: z.string().describe("사용하지 않는다(못 견디는 것에 통합). 항상 빈 문자열"),
  }),
  // 코어 후보 칸(결과지 v0.28): 코어 판정의 candidates와 같은 순서·개수. 어떤 신호가 부족한지는 쓰지 않는다(참가자가 기준에 맞추게 되므로).
  candidates: z
    .array(
      z.object({
        behavior: z.string().describe("후보 행동 한 문장(해요체, 20~30자, 대상 이름 없이). 코어 행동 문장과 같은 방식으로 쓴다"),
        scene: z.string().describe("이 행동이 나온 장면 한 줄(해요체, 45자 안팎, 사실 그대로)"),
      }),
    )
    .describe("코어 판정의 candidates와 같은 순서·같은 개수. 없으면 빈 배열"),
  // 직접 해 보기: 진로 탐색 중일 때만 채운다(직장이 있다·가고 싶은 분야를 정했다는 고정 문구를 코드가 붙인다). 그 외에는 items를 빈 배열로.
  // 해 볼 일은 코드가 정한 칸(slot)마다 하나씩 쓴다. 칸의 종류(코어 확인 / 대상 탐색)와 묶음별 이유는 고정 문구라 코드가 붙인다.
  explore: z.object({
    items: z
      .array(
        z.object({
          slot: z.number().int().describe("사용자 메시지의 '해 볼 일 칸' 번호 그대로"),
          kind: z.enum(["확인", "탐색"]).describe("칸의 종류 그대로"),
          object: z.string().describe("해 볼 대상(칸에 적힌 대상 이름 그대로, 또는 칸이 정해 준 범위 안에서 고른 비슷한 대상)"),
          title: z.string().describe("해 볼 일의 이름(짧게, 만든 용어 금지)"),
          do: z.string().describe("지금 혼자 바로 할 수 있는 일 한 문장(\"~해 보세요\"). 같은 행동을 그 대상에 옮긴 작은 일. 표시·기록·적기가 아니라 직접 하는 일. 시간 조건은 쓰지 않는다"),
          why: z.string().describe("탐색 칸: 그 대상의 직업과 잇는 한 문장. 예: 이게 끌리면 영상 편집자 같은 일에서도 이 행동이 쓰여요. 확인 칸: 빈 문자열"),
        }),
      )
      .describe("진로 탐색 중이면 '해 볼 일 칸'마다 하나씩 칸 순서대로, 아니면 빈 배열"),
  }),
  hold_note: z.string(),
});
export type Report = z.infer<typeof ReportSchema>;

// 예전 결과지(v0.26까지)에만 있던 칸. 예전 세션을 화면에 그대로 보여주려고 형태만 남긴다.
export interface LegacyReportCore {
  core?: string;
  bridge?: { usable: string; unknown: string; say: string };
}
export interface LegacyReport {
  object?: { label: string; note: string };
  explore?: { common_why?: string; items?: { title?: string; do: string; why: string }[] };
}

// 인물 사례 초안. 운영자가 출처를 확인해 승인한 것만 참가자에게 보인다.
export const CelebDraftSchema = z.object({
  candidates: z.array(
    z.object({
      name: z.string(),
      field_and_era: z.string(),
      for_pattern: z.string().describe("어느 패턴 문구에 대한 사례인지"),
      why_similar: z.string().describe("이 사람이 결과지 속 방식과 어떻게 닮았는지 한 문장(해요체)"),
      scenes: z
        .array(
          z.object({
            title: z.string().describe("장면 제목 8~16자"),
            scene: z.string().describe("이 방식이 드러난 구체 장면 2~3문장(해요체). 확실히 아는 것만"),
            strength: z.string().describe("그 방식의 강점 한 문장"),
            cost: z.string().describe("그 장면에서 실제로 기록된 대가·문제가 있을 때만 한 문장. 없으면 빈 문자열(억지로 만들지 않는다)"),
          }),
        )
        .describe("장면 1~3개"),
      at_your_scale: z.string().describe("사용자의 실제 장면과 자연스럽게 이어질 때만 한 줄. 억지스러우면 빈 문자열"),
      source_hint: z.string().describe("출처 후보(자서전·인터뷰·전기 등 종류와 제목)"),
      verification_queries: z.array(z.string()).describe("운영자가 검증할 때 쓸 검색어"),
      confidence: z.enum(["높음", "보통", "낮음"]),
    }),
  ),
  notes: z.string().describe("검토자가 알아야 할 점(불확실한 부분, 매칭이 약한 이유 등)"),
});
export type CelebDraft = z.infer<typeof CelebDraftSchema>;

export const JobPickSchema = z.object({
  picks: z.array(
    z.object({
      code: z.string(),
      title_en: z.string(),
      title_ko: z.string(),
      tasks: z.array(z.string()).describe("실제 하는 일: 후보 목록에 적힌 '실제 업무' 중 이 사용자와 가장 닿는 2~3개를 한국어 한 문장씩(해요체 아닌 '~한다'가 아니라 명사형 끝맺음 가능)으로 옮긴 것. 목록에 없는 업무를 지어내지 않는다"),
      why: z.string().describe("연결되는 부분: 이 직업의 일 중 사용자의 코어 행동과 닿는 부분을 한 문장(해요체)"),
      unknown: z.string().describe("아직 확인 안 된 부분: 이 직업에서 이번 경험만으로는 확인되지 않은 것을 한 문장(해요체)"),
      scene_question: z.string().describe("떠올려 볼 장면: 사용자의 실제 경험 장면에 빗대어, 이 직업의 어느 부분이 자기에게 닿는지 가릴 수 있는 질문 한 문장(해요체)"),
      qualification_note: z.string().describe("항상 빈 문자열"),
    }),
  ),
  next_question: z
    .object({
      question: z.string().describe("세 직업을 한꺼번에 가르는 질문 한 문장. 사용자의 실제 경험 장면에서 '어느 순간이 가장 좋았나요?' 꼴"),
      choices: z
        .array(z.object({ when: z.string().describe("그 순간(해요체)"), meaning: z.string().describe("그렇다면 어느 방향에 닿는지 한 문장(해요체). 직업이 맞다/틀리다고 단정하지 않는다") }))
        .describe("선택지 3개. 마지막은 이번에 확인하지 못한 다른 방식일 수 있다는 쪽"),
    })
    .describe("직업 카드 아래에 그대로 보여줄 질문. 답을 받는 기능은 없고 사용자가 스스로 떠올려 본다"),
  excluded: z.array(z.object({ code: z.string(), reason: z.string() })),
});
export type JobPick = z.infer<typeof JobPickSchema>;

// 예전 방식(6개 코어 점수표)의 직업 후보. 예전 세션 검토 화면용으로만 남긴다.
export interface JobCandidate {
  code: string;
  title: string;
  percentiles: Record<string, number>;
  gap: number;
}

// ── 직업 목록(본질 유사도 방식, docs/직업매칭_본질기반_재설계_2026-09-30.md) ─────────────────────
export interface JobEntry {
  soc: string;
  name: string; // 한국어 이름
  en?: string; // O*NET 영어 이름(화면에서 붙여 보여 줌)
  desc: string; // 이 직업의 본질 문장(들), O*NET 기반으로 재생성됨(occupation_essence.json)
  match: number; // 코어×본질 유사도(0~95). 가치관 단계에서 내렸으면 내린 뒤의 값
  object: string; // 이 직업의 대상(본질 기준으로 미리 태깅됨, 18개 중 하나)
  both?: boolean; // 두 코어 모두에서 쓰이는 일(점수 높은 코어 쪽에만 남김)
  // 가치관 판정(§32, 아직 미검증)이 명백한 충돌/부합으로 영향을 줬을 때만. 애매하거나 데이터가 없으면 없음
  valuesFit?: "안맞음" | "잘맞음";
  valuesNote?: string;
}

export interface CoreJobs {
  core: number; // final.cores 순번(0부터)
  confirmed: JobEntry[]; // 확인된 대상에서 이어지는 일(A)
  other: JobEntry[]; // 아직 확인 안 된 대상에서 쓰이는 일(B−A)
  // 2026-12-13, 검사부터 시작한 세션: 확인된 대상 + 고른 대상을 한 목록(confirmed)으로 보여 주고 other는 비운다
  merged?: boolean;
  // 직접 해 보기 후보: 아직 확인 안 된 대상마다 1등 직업(일치도 순, 문턱 이상만)
  exploreObjects: { object: string; soc: string; name: string; match: number }[];
}

// 직업 목록 만들기의 중간 상태(코어마다 매칭을 한 번만 돌리면 되므로 단순함)
export interface JobWork {
  cores: {
    // matchCoresToEssences 결과(배치가 끝날 때마다 누적됨, 최종 정렬은 다 끝난 뒤 jobfinder.ts가 함).
    // valuesFit/valuesNote는 §32 가치관 판정이 영향을 줬을 때만
    matches?: { soc: string; name: string; match: number; valuesFit?: "안맞음" | "잘맞음"; valuesNote?: string }[];
    // 916개 직업을 나눈 배치 중 몇 번째까지 끝났는지(§38, 중간 저장). 전체 배치 수와 같아지면 이 코어는 끝남
    doneBatches?: number[];
  }[];
  stage: "match" | "lists" | "done";
  both?: string[]; // 두 코어 모두에 걸린 직업 코드
}

// (v0.35 흐름) quiz: 검사(1부 성향 + 2부 대상)를 하는 중 / choice: 검사를 마치고 [결과 보기]·[인터뷰] 중 고르는 중 /
// summary: 요약판(성향 코어 후보·환경·대상)을 보는 중 / interview / finalizing: 결과지를 만드는 중 / complete: 결과지 완성
// targets는 예전 흐름(10초 대상 고르기)이다. 예전 세션 호환용으로 남긴다.
export type Phase = "quiz" | "choice" | "summary" | "targets" | "interview" | "finalizing" | "complete";

// 최종 결과 화면의 피드백(선택): 일치 점수(동그라미 7개, 참고용)와 "결과에 빠진 게 있나요?"
export interface ResultFeedback {
  agreement?: number; // 1~7
  missing?: string;
  at: string;
}

// 인터뷰 코어와 성향 후보 비교(1차 검증 기록, 질문흐름 v0.35 interview_vs_trait). 참가자에게는 안 보인다.
export const TraitCompareSchema = z.object({
  pairs: z.array(
    z.object({
      core: z.number().int().describe("final.cores 순번(0부터)"),
      candidate: z.number().int().describe("성향 후보 순번(0부터). 가장 가까운 것. 아무것도 안 닮았으면 -1"),
      result: z.enum(["같음", "일부", "다름"]),
      reasoning: z.string(),
    }),
  ),
  note: z.string().describe("전체 한 줄 메모"),
});
export type TraitCompare = z.infer<typeof TraitCompareSchema>;

// ── 클릭형 인터뷰 (2026-12-16, src/lib/click.ts) ──
export interface ClickPick {
  core: string; // 코어 이름(17개 중)
  text: string; // 참가자가 고른 보기 문장, 또는 직접 입력
  custom?: boolean; // 직접 입력이었는지
  voluntary?: "self" | "required"; // 보탬: 스스로 더 했다 / 해야 해서 했다
  repeat?: string[]; // 반복: 다른 데서도 했다고 직접 적은 것(빈 배열 = 없어요)
  repeatOk?: boolean; // 적은 것이 정말 이 코어의 행동인지(AI 확인). false면 반복으로 세지 않는다. 없으면 예전 기록(확인 안 함)
}
export interface ClickExperience {
  text: string; // "시키지 않아도 자꾸 하게 되는 것"
  objects: string[]; // 이 경험이 다루는 대상(대상 19개의 짧은 이름)
  options: { core: string; text: string }[]; // 보기(그럴듯한 순서)
  picks: ClickPick[];
  skipped?: boolean; // "잘 모르겠어요"로 넘김
  title?: string; // 여러 활동을 한꺼번에 적어 나눴을 때, 이 활동의 짧은 이름
  raw?: string; // 나누기 전 원래 글(첫 경험에만)
  queued?: boolean; // 앞 글에서 나눠 둔 활동
  at: string;
}
export interface ClickCore {
  core: string;
  signals: string[]; // 만족 / 보탬 / 반복
  confirmed: boolean; // 신호 2개 이상
  picks: number;
  phrases: string[];
  repeatPlaces: string[];
  crossExperience: boolean; // 다른 경험에서도 고름(H1 기록용)
}
export interface ClickJob {
  soc: string; // 직업 구분용 id. O*NET 방식이면 SOC 코드, AI 추천이면 "ai:직무명"
  name: string;
  core: string;
  fit: "잘 맞음" | "어느 정도" | "약함";
  reason: string;
  essence?: string; // O*NET 업무 첫 문장(예전 방식 결과에만 있음)
  coreUse?: string; // 코어가 이 일의 어느 업무에 쓰이는지(AI 추천, 내부 확인용)
  shape?: string; // 일의 모양 한 줄(결과가 나오는 속도, 혼자/사람, 틀 등 가장 두드러진 점)
  reaction?: "like" | "dislike"; // 결과 화면에서 끌려요 / 안 끌려요
  object?: string; // 이 직업이 주로 다루는 대상(대상 19개 중 하나). 같은 대상은 3개까지
  family?: string; // 직업 갈래(비슷한 직업이 몰리지 않게 셀 때 씀)
  fresh?: boolean; // 다시 찾기로 새로 들어온 직업
}
export interface ClickInterview {
  startedAt: string;
  targets: string[]; // 끌린다고 고른 대상(짧은 이름) — 기존 대상 검사(quiz.html?mode=click)에서 남긴 것
  targetRatings?: Record<string, number>; // 대상마다 끌림 점수(1~7)
  experiences: ClickExperience[];
  queue?: { title: string; text: string }[]; // 한 글에 여러 활동을 적었을 때, 이어서 볼 나머지 활동
  cores?: ClickCore[];
  jobs?: ClickJob[];
  jobsError?: string;
  candidates?: string[]; // 1차로 추린 후보 SOC(예전 O*NET 방식에서만)
  rejected?: ClickJob[]; // 안 끌린다고 해서 빠진 직업(기록)
  refindNote?: string; // 다시 찾기에서 반영한 점 한 줄
  refinds?: number;
  finishedAt?: string;
  feedbackScore?: number; // "이 결과가 얼마나 나 같나요?" 1~7(대상 검사와 같은 원 7개)
  feedback?: "yes" | "no"; // 2026-12-24 전 결과에만 있음
  feedbackNote?: string;
}

export interface Session {
  id: string;
  createdAt: string;
  updatedAt: string;
  // 저장 경쟁(같은 세션에 동시에 두 요청이 들어와 하나가 다른 하나를 덮어쓰는 것) 방지용 버전 번호(§40).
  // 없으면(예전 세션) 0으로 본다. store.ts의 put()이 저장할 때마다 1씩 올리고, 불러온 값과 다르면 거부한다.
  rev?: number;
  consent: { at: string; version: string };
  specVersions: { interview: string; result: string };
  models: Record<string, string>;
  phase: Phase;
  currentWindow: WindowKind;
  // 인터뷰 시작 전 입력(선택). 유명인 사례의 시대·분야를 맞추는 데만 쓴다.
  profile: { ageBand?: string };
  targets?: TargetSelection;
  click?: ClickInterview; // 클릭형 인터뷰(2026-12-16)
  // ── 검사(질문흐름 v0.35) ──
  trait?: TraitResult;
  // 성향 점수로 만든 코어 후보(지시문 출력 그대로 + 지시문 버전). 요약판과 인터뷰 단서로 쓴다
  traitCandidates?: CoreCandidates & { promptVersion: string; at: string };
  traitFraming?: Framing; // 요약판 문구(한 줄 요약, 후보마다 장면·직업 예시·잘 맞는/힘든 자리, 지시문 v0.5)
  // 검사 결과의 직무 적합도(2026-12-13): 요약판 문구가 후보마다 추린 직업(10개 안팎)만 코어×본질로 점수를 매긴 것
  traitJobs?: { candidate: number; soc: string; match: number; valuesFit?: "안맞음" | "잘맞음"; valuesNote?: string }[];
  traitCandidatesError?: string; // 후보 만들기가 실패했을 때(화면은 다시 시도 버튼을 보여준다)
  // 인터뷰 전에 요약판을 봤는지(results_first) 바로 인터뷰로 갔는지(interview_first). 1차 검증에서 경로별로 나눠 본다
  traitPath?: "results_first" | "interview_first";
  traitCompare?: TraitCompare;
  // 검사 결과 직업과 인터뷰 결과 직업이 얼마나 겹치는지(2026-12-13, 1차 검증: 성향 조합으로 만든 문장이 실제 행동 문장과 같은 직업을 가리키는가)
  traitJobOverlap?: {
    quiz: string[]; // 검사 결과의 직업(점수 순, 중복 없이, 문턱 이상, 최대 10개)
    interview: string[]; // 인터뷰 결과지에 보이는 직업(코어 순서대로, 중복 없이)
    interviewTop20: string[]; // 인터뷰 코어 판정 전체(대상 거르기 전)의 점수 상위 20개
    shared: number; // quiz ∩ interview
    sharedTop20: number; // quiz ∩ interviewTop20
    at: string;
  };
  feedback?: ResultFeedback;
  windows: Record<WindowKind, WindowState>;
  records: {
    exp1?: ExperienceFields;
    exp2?: ExperienceFields;
    exp3?: ExperienceFields;
    exp4?: ExperienceFields;
    hardship?: ValuesFields;
    advice?: ValuesFields;
  };
  final?: FinalJudgment;
  // 예전 방식의 직업 추천(v0.26까지). 새 세션에는 없다
  jobCandidates?: JobCandidate[];
  jobPick?: JobPick;
  // 새 방식의 직업 목록(코어마다)
  jobWork?: JobWork;
  jobLists?: CoreJobs[];
  report?: Report;
  // 코어별 신뢰도(report.cores와 같은 순서). 무게 신호 개수로 코드가 정한다: 2개 = 중, 3개 = 상(v0.34). "최상"은 신호가 네 개였던 예전 세션에만 있다
  reliability?: { grade: "중" | "상" | "최상"; met: string[]; quotes?: string[] }[];
  celebDraft?: CelebDraft;
  // 운영자가 검토를 마치고 결과지를 공개했는지, 그리고 출처를 확인해 승인한 인물 사례(candidates 순번)
  published?: boolean;
  publishedAt?: string;
  approvedCelebs?: number[];
  // 경험 2가 끝난 뒤 "경험 하나 더 이야기하기" 선택: pending(버튼을 기다림) / yes(경험 3 창을 엶) / no(건너뜀)
  // v0.36(검사 세션): 경험 하나가 끝날 때마다 "또 있나요?"를 묻는 데도 쓴다(pending일 때 [또 있어요]/[없어요] 버튼)
  extraOffer?: "pending" | "yes" | "no";
  // v0.36: 경험 창마다 인터뷰 1(코어 후보·고른 대상과 관련된 경험)인지 2(관련 없어도 되는 경험)인지
  expParts?: Partial<Record<ExpWindow, 1 | 2>>;
  // 인터뷰가 끝난 뒤 참가자가 고른 현재 상태. 결과지의 "직접 해 보기"가 이 선택에 맞춰진다.
  situation?: Situation;
  // 이메일은 대화 기록과 분리해 저장한다(store의 contacts). 여기에는 받았는지 여부만 둔다.
  emailSubmitted: boolean;
  // 비용 추적: 이 세션에서 AI를 부른 횟수와 토큰 사용량
  usage: { calls: number; input: number; output: number; cacheRead: number; cacheWrite: number };
  // budget: 총량 상한에 걸림(인터뷰를 거기서 마무리) / misuse: 인터뷰와 무관한 요청·오용이 반복돼 중단(결과지 초안을 만들지 않음)
  flagged?: "budget" | "misuse";
  // 마지막 단계 진행 상황(새로고침해도 이어서 하도록)
  // 새 순서: judge → jobs → write → celeb. 직업 목록은 결과지 작성(직접 해 보기)에 쓰여서 먼저 만든다.
  finalizeStep?: "judge" | "write" | "jobs" | "celeb" | "done";
  // 직업 매칭이 한 번의 서버 호출(Vercel 함수 시간제한) 안에 못 끝나서 스스로 이어서 호출한 횟수(§38).
  // 무한 반복 방지용 — 이 값이 너무 커지면(진짜 끝나지 않는 문제) 더 이상 스스로 잇지 않고 멈춘다.
  finalizeContinuations?: number;
  log: { at: string; event: string; detail?: string }[];
}
