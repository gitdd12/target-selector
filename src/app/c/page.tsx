import LandingCore from "@/components/LandingCore";
import { env } from "@/lib/env";
import { MAX_SESSIONS } from "@/lib/config";
import { getStore } from "@/lib/store";

export const metadata = { title: "코어 찾기" };

// 클릭형 인터뷰 첫 화면. 기본 첫 화면(/)과 같은 이야기형 랜딩이고, 시작하면 대상 검사 → /c/[id]로 간다.
export const dynamic = "force-dynamic";

export default async function ClickStartPage() {
  let full = false;
  try {
    full = (await getStore().count()) >= MAX_SESSIONS;
  } catch {
    // 저장소를 못 읽어도 첫 화면은 보여준다(시작할 때 다시 확인됨)
  }
  return <LandingCore needsCode={Boolean(env("BETA_CODE"))} full={full} flow="click" />;
}
