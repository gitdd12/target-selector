import Link from "next/link";

// 개인정보 수집·이용 안내. Landing(v1)과 LandingV2Cta에서 같은 내용을 쓴다.
export default function PrivacyNotice({
  contact,
  className,
  listClassName,
  linkWrapClassName,
}: {
  contact: string;
  className?: string;
  listClassName?: string;
  linkWrapClassName?: string;
}) {
  return (
    <details className={className}>
      <summary>개인정보 수집·이용 안내</summary>
      <dl className={listClassName}>
        <dt>받는 정보</dt>
        <dd>
          검사 응답(성향 52문항, 대상 19개), 채팅으로 적어준 내용(인터뷰를 한 경우), 결과에 남긴 피드백과 반응. 이메일은 받지 않아요(예전 베타에서 받은 이메일은 대화 기록과 따로
          저장돼 있어요). 이름·연락처·회사명은 받지 않아요.
        </dd>
        <dt>쓰는 목적</dt>
        <dd>결과지 생성, 그리고 검사·질문·결과지를 개선하기 위한 분석(검사로 본 코어 후보와 인터뷰로 찾은 코어가 맞는지 비교하는 것 포함).</dd>
        <dt>운영자가 보는 것</dt>
        <dd>결과는 검사가 끝나면 바로 보여드려요(시험판, 인터뷰는 선택). 검사와 결과지를 개선하려고 운영자가 검사 응답과 대화 내용을 직접 읽을 수 있어요.</dd>
        <dt>보관 기간</dt>
        <dd>검사 응답과 대화 기록 원본은 베타가 끝난 뒤 90일 안에 삭제해요. 누구인지 알 수 없게 처리한 정보(검사 점수, 결과로 나온 코어와 직업, 반응)는 개선을 위한 통계·연구에 계속 쓸 수 있어요(채팅 원문 제외). 원하면 문의 메일로 알려주면 바로 지워드려요.</dd>
        <dt>AI 처리와 해외 전송</dt>
        <dd>
          AI가 답변과 결과지 초안을 만들려면 적어준 내용이 AI 회사(Anthropic, 미국)의 서버로 전송돼 처리돼요. 이 회사가 이 내용을 자기 목적으로 쓰지
          않도록 서비스 이용 조건에 따라 처리를 맡기고 있어요.
        </dd>
        <dt>참여 조건</dt>
        <dd>만 14세 이상이면 참여할 수 있어요. 건강·종교·정치 성향 같은 민감한 내용은 적지 않아도 돼요.</dd>
        <dt>문의·삭제 요청</dt>
        <dd>{contact ? contact : "운영자에게 직접 알려주세요."}</dd>
      </dl>
      <div className={linkWrapClassName} style={{ marginTop: 10 }}>
        <Link href="/privacy">개인정보 처리 안내 전문</Link>
      </div>
    </details>
  );
}
