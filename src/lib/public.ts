import type { ChatMessage, Phase, ResultFeedback, Session, Target, WindowKind } from "./types";
import { publicTrait, type PublicTrait } from "./traits";
import { EXP_WINDOWS, WINDOW_ORDER, isExpWindow } from "./types";

// 화면에 내려보내는 세션 모습. 분석 기록·결과지 초안·유명인 사례는 참가자에게 절대 내려보내지 않는다
// (결과지는 운영자 검토 후 이메일로만 나간다).
export interface PublicSession {
  id: string;
  phase: Phase;
  finalizeStep?: Session["finalizeStep"];
  currentWindow: WindowKind;
  windowIndex: number; // 0부터
  windowCount: number; // 4개(경험 3을 고르면 5개)
  extraOffer: boolean; // 경험 2 뒤 "경험 하나 더 이야기하기" 선택 카드를 보여줄 때(검사 세션은 "또 있나요?" 빠른 답 버튼)
  part: 1 | 2 | null; // 검사 세션의 인터뷰 1/2(경험 창이 아니거나 예전 세션이면 null)
  awaitingAdvance: boolean; // 창이 끝났고 다음으로 넘어가기를 기다리는 중
  pendingRestatement: boolean; // 재진술 카드가 떠 있고 버튼을 기다리는 중
  canProceed: boolean; // 카드를 한 번 본 뒤라 "다음 질문으로 넘어가기"를 언제든 누를 수 있음
  messages: ChatMessage[];
  targets: Target[] | null;
  emailSubmitted: boolean;
  situation: Session["situation"] | null; // 인터뷰 끝 팝업에서 고른 현재 상태(아직 안 골랐으면 null)
  // ── 검사(v0.35) ──
  trait: PublicTrait | null; // 요약판에 보여줄 것(후보가 다 만들어진 뒤에만)
  candidatesPending: boolean; // 검사는 냈고 후보를 만드는 중
  candidatesError: boolean; // 후보 만들기가 실패함(다시 시도 버튼)
  traitPath: Session["traitPath"] | null;
  cueCandidates: string[] | null; // 인터뷰 화면 위에 띄우는 코어 후보 문장(경험 창에서만)
  resultReady: boolean; // 결과지가 다 만들어져 /r/{id}에서 볼 수 있음
  feedback: ResultFeedback | null;
}

/** 검사 세션: 같은 인터뷰(1 또는 2)의 경험 창 대화를 이어 붙여 하나의 대화처럼 보여준다(기록은 창마다 따로). */
function partMessages(s: Session): ChatMessage[] {
  const cur = s.currentWindow;
  if (!s.traitPath || !isExpWindow(cur)) return s.windows[cur].messages;
  const part = s.expParts?.[cur] ?? 1;
  return EXP_WINDOWS.filter((k) => (s.expParts?.[k] ?? 0) === part && s.windows[k] && s.windows[k].status !== "pending").flatMap(
    (k) => s.windows[k].messages,
  );
}

export function toPublic(s: Session): PublicSession {
  const w = s.windows[s.currentWindow];
  const part = s.traitPath && isExpWindow(s.currentWindow) ? (s.expParts?.[s.currentWindow] ?? 1) : null;
  const showTargets = isExpWindow(s.currentWindow);
  // 진행 표시: 경험 3을 고른 사람만 5단계, 나머지는 4단계
  const order = WINDOW_ORDER.filter((k) => k !== "exp3" || s.extraOffer === "yes");
  return {
    id: s.id,
    phase: s.phase,
    finalizeStep: s.finalizeStep,
    currentWindow: s.currentWindow,
    windowIndex: part ? part - 1 : Math.max(0, order.indexOf(s.currentWindow)),
    windowCount: part ? 2 : order.length,
    part,
    extraOffer: s.phase === "interview" && s.extraOffer === "pending",
    awaitingAdvance: s.phase === "interview" && (w.status === "done" || w.status === "skipped") && !w.recorded,
    pendingRestatement: Boolean(w.pendingRestatement),
    canProceed: Boolean(w.restatedOnce) && !w.pendingRestatement && w.status === "active",
    messages: partMessages(s),
    targets: s.targets && showTargets ? s.targets.survivors : null,
    emailSubmitted: s.emailSubmitted,
    situation: s.situation ?? null,
    trait: publicTrait(s),
    candidatesPending: Boolean(s.trait && !s.traitCandidates && !s.traitCandidatesError),
    candidatesError: Boolean(s.trait && !s.traitCandidates && s.traitCandidatesError),
    traitPath: s.traitPath ?? null,
    cueCandidates:
      s.traitCandidates && showTargets
        ? s.traitCandidates.candidates.map((c, i) => s.traitFraming?.cards[i]?.core || c.core) // 요약판과 같은 화면용 문장
        : null,
    resultReady: s.phase === "complete" && Boolean(s.report) && Boolean(s.published),
    feedback: s.feedback ?? null,
  };
}
