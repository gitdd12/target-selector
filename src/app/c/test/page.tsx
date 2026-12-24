import { notFound } from "next/navigation";
import TestStart from "@/components/TestStart";

export const metadata = { title: "코어 찾기 · 테스트" };
export const dynamic = "force-dynamic";

// 운영자 테스트용: 랜딩을 건너뛰고 바로 대상 고르기로 간다.
// 랜딩의 개인정보 동의 안내를 거치지 않으므로 정식 사이트에서는 열리지 않는다.
export default function TestStartPage() {
  if (process.env.VERCEL_ENV === "production") notFound();
  return <TestStart />;
}
