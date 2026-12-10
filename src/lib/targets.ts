import type { Target } from "./types";

// 대상 목록 v2 (2026-12-08). 처음 15개는 index.html에서 가져왔고, 이름을 다듬고 몇 개를 나누거나 더했다.
// 대상으로 넣는 기준 (셋 다 통과해야 한다):
//  1. 손가락으로 가리킬 수 있다. ("구조, 시스템"은 다루는 방식이라 코어 쪽이다. 그래서 뺐다.)
//  2. 누구나 좋아하는 것이 아니다. ("돈"은 누구나 좋아해서 뺐다.)
//  3. 성향 조각으로 다 설명되지 않는다. (숫자·기록은 질서·경쟁심으로 일부만 설명돼서 남겼다.)
// 바꾼 것: 재료 → 음식 / 공예로 나눔, "개념, 전략, 규칙" → 자연의 원리 / 사회로 바꿈,
//          "데이터, 숫자" → "숫자, 기록, 표 (엑셀, 그래프)", 이야기·세계관과 투자·장사를 더함.
export const TARGET_LIST: Target[] = [
  { id: 1, category: "물질", name: "신체 (움직임, 자세, 체력, 건강)" },
  { id: 2, category: "물질", name: "음식 (요리, 맛, 식재료)" },
  { id: 3, category: "물질", name: "기계·장비 (가전, 차량, 공구, 설비)" },
  { id: 4, category: "물질", name: "공간 (방, 매장, 건물, 무대)" },
  { id: 5, category: "물질", name: "물건 (수집품, 옷, 장비, 상품)" },
  { id: 6, category: "물질", name: "생물 (식물, 동물)" },
  { id: 7, category: "사람", name: "사람, 관계" },
  { id: 8, category: "기호", name: "글, 문서" },
  { id: 9, category: "기호", name: "숫자, 기록, 표 (엑셀, 그래프)" },
  { id: 10, category: "기호", name: "코드" },
  { id: 11, category: "기호", name: "수식" },
  { id: 12, category: "기호", name: "자연의 원리 (물리, 화학, 우주)" },
  { id: 13, category: "기호", name: "그림, 이미지, 디자인" },
  { id: 14, category: "기호", name: "소리, 음악" },
  { id: 15, category: "기호", name: "영상" },
  { id: 16, category: "물질", name: "공예 (목공, 바느질, 가죽, 도자기, 금속)" },
  { id: 17, category: "기호", name: "이야기, 세계관 (소설, 웹툰, 게임 설정, 떡밥)" },
  { id: 18, category: "기호", name: "사회 (역사, 정치, 경제, 제도)" },
  { id: 19, category: "기호", name: "투자, 장사" },
];

// 대상 평가 안내문에 붙이는 문장. 돈이 걸려서 끌리는 것을 걸러 낸다.
export const TARGET_INSTRUCTION = "돈이나 직업을 떠나서, 그것 자체가 얼마나 끌리는지 골라 주세요.";

export const SCALE_LABELS: Record<number, string> = {
  1: "매우 안 끌린다",
  2: "안 끌린다",
  3: "아주 조금 안 끌린다",
  4: "보통이다",
  5: "아주 조금 끌린다",
  6: "끌린다",
  7: "매우 끌린다",
};

export const RATE_SECONDS = 10; // 대상마다 10초 안에 답한다
export const TARGET_COUNT = 4; // 이 개수 이하가 되면 멈출 수 있다(더 지워도 된다)
