// 어떤 AI 모델을 어느 역할에 쓸지 한 곳에서 정한다. 바꾸려면 환경변수만 바꾸면 된다.
// 미묘한 판단이 핵심인 코어 판정(judge)·결과지 작성(writer)·직업 판정(jobs)은 Opus, 나머지는 더 빠르고 싼 Sonnet.
const OPUS = "claude-opus-5-5";
const SONNET = "claude-sonnet-5";
export const MODELS = {
  interviewer: process.env.MODEL_INTERVIEWER ?? SONNET,
  recorder: process.env.MODEL_RECORDER ?? SONNET,
  judge: process.env.MODEL_JUDGE ?? OPUS,
  writer: process.env.MODEL_WRITER ?? OPUS,
  // 직업 목록: 검색 문장 만들기·업무 판정·근거 재확인·근거 번역(docs/직업추천_재설계 2단계, 판정은 Opus)
  jobs: process.env.MODEL_JOBS ?? OPUS,
  celeb: process.env.MODEL_CELEB ?? SONNET,
  // 검사 1부 성향 점수 → 코어 후보(코어후보_지시문_v0.md). 정확도 우선이라 Opus
  deriver: process.env.MODEL_DERIVER ?? OPUS,
  // 인터뷰 코어와 성향 후보가 같은지 비교(1차 검증 기록용, 질문흐름 v0.35)
  compare: process.env.MODEL_COMPARE ?? SONNET,
  // 요약판 문구(한 줄 요약, 일상 장면, 직업 예시). 예시 문구라 Sonnet
  framer: process.env.MODEL_FRAMER ?? SONNET,
  // 클릭형 인터뷰(2026-12-16): 경험 → 코어 보기 만들기, 직접 입력 분류, 직업 후보 추리기. 응답 속도가 중요해서 Sonnet
  click: process.env.MODEL_CLICK ?? SONNET,
  // 클릭형 인터뷰의 직업 순위 매기기(추린 40개 → 10개)
  clickRank: process.env.MODEL_CLICK_RANK ?? OPUS,
};

export type Effort = "low" | "medium" | "high" | "xhigh" | "max";

// 생각을 얼마나 깊게 할지. 인터뷰는 응답 속도가 중요해서 medium, 판단·작성은 high.
export const EFFORT: Record<keyof typeof MODELS, Effort> = {
  interviewer: "medium",
  recorder: "medium",
  judge: "high",
  writer: "high",
  jobs: "low", // 업무 판정은 문장 수가 많아(사람당 약 1,300~2,300문장) 생각을 짧게 한다
  celeb: "high",
  deriver: "high",
  compare: "medium",
  framer: "medium",
  click: "low",
  clickRank: "medium",
};

// 베타 참가자 수 상한(AI 비용 보호용. 2026-12-24에 30 → 300). 환경변수 MAX_SESSIONS로 바꾼다.
export const MAX_SESSIONS = Number(process.env.MAX_SESSIONS ?? 300);

export const AGE_BANDS = ["10대", "20대 초반", "20대 후반", "30대", "40대 이상"] as const;

// 인터뷰 창 하나가 끝없이 길어지지 않게 하는 안전장치
export const LIMITS = {
  // 사용자 발화가 이만큼 넘으면 AI에게 "슬슬 재진술로 정리하라"고 알린다
  softUserTurns: { exp1: 24, exp2: 24, exp3: 24, exp4: 24, hardship: 10, advice: 10 },
  // 이만큼 넘으면 서버가 창을 강제로 닫는다
  hardUserTurns: { exp1: 45, exp2: 45, exp3: 45, exp4: 45, hardship: 22, advice: 22 },
  // AI가 너무 일찍 창을 닫지 못하게 하는 최소 사용자 발화 수
  minUserTurns: { exp1: 4, exp2: 4, exp3: 4, exp4: 4, hardship: 2, advice: 2 },
  maxUserChars: 2500, // 메시지 하나의 최대 글자 수
  // 두 번째 경험이 "없다"로 끝나려면 서로 다른 회상 경로를 두 번 시도한 뒤여야 한다(사용자가 세 번째로 없다고 답한 뒤)
  minTurnsNoExperience: 3,
  // 한 사람이 인터뷰 전체(4개 창)에서 쓸 수 있는 총량. 넘으면 그 창을 닫고 바로 결과지 단계로 넘어간다.
  totalUserTurns: 90, // 경험 3(선택)을 고른 사람도 끝까지 갈 수 있게 70에서 늘림(v0.32)
  totalUserChars: 58000,
  // 도배 방지: 같은 세션에서 메시지 사이 최소 간격, 같은 IP에서 10분 동안 보낼 수 있는 메시지 수
  minMsgIntervalMs: 1500,
  perIpChatsPer10Min: 90,
};

// 동의 안내문 버전. 문구를 바꾸면 올린다(누가 어느 버전에 동의했는지 기록됨).
export const CONSENT_VERSION = "2026-12-11"; // 검사 응답 저장·결과 바로 보기(에브리타임 출시 흐름)

// 업무 문장 검색용 임베딩. 업무 임베딩(data/onet31/task_emb_e5.f16)을 만든 모델과 반드시 같아야 한다.
// 모델을 바꾸면 업무 임베딩도 다시 만들어야 한다(data/onet31/README.md 참고).
export const EMBED = {
  model: "Xenova/e5-base-v2", // intfloat/e5-base-v2의 ONNX 변환본
  revision: "21f8d0e36fdfe76e6a023802dfb293fc6d750ad1", // 받는 파일이 바뀌지 않게 고정
  dtype: "fp16" as const,
  dim: 768,
  queryPrefix: "query: ", // e5 규칙: 검색 문장은 "query: ", 업무 문장은 "passage: "를 앞에 붙여 임베딩
  perQuery: 30, // 검색 문장 하나당 가져오는 업무 문장 수 [임시 숫자, 2026-09-25 시험 2개 행동 기준]
};

// 직업 목록 로직의 숫자들(docs/직업추천_재설계 "임시 숫자들"). 두 행동으로만 정한 임시값이라,
// 베타 사용자 결과(판정 결과가 곧 새 정답지)가 쌓이면 여기서 다시 맞춘다.
export const JOBS = {
  // 일치도(코어×본질 유사도, coreEssenceMatch.ts)의 노출 문턱. 밴드표 기준 45 미만(목적-수단 불일치·반상관·완전 무관)은
  // "이 코어가 통한다"는 뜻이 아니라 보여주면 오히려 잘못된 추천이 된다(§27 설계 로그). 20(옛 업무 커버리지 척도)에서 상향.
  minMatch: 45,
  listOne: 5, // 코어가 하나일 때 목록마다 직업 수(확인된 대상 / 아직 확인 안 된 대상)
  listTwo: 3, // 코어가 둘 이상일 때 코어마다 목록마다 직업 수
  // 검사부터 시작한 세션(2026-12-13): 확인된 대상과 고른 대상을 나누지 않고 한 목록으로 보여 준다
  mergedOne: 8,
  mergedTwo: 5,
};
