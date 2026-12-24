import TestStart from "@/components/TestStart";

export const metadata = { title: "코어 찾기" };

// 랜딩을 건너뛰고 바로 대상 고르기로 간다. 개인정보 동의 안내는 대상 고르기 첫 화면에 보여 준다(notice=1).
export default function TestStartPage() {
  return <TestStart />;
}
