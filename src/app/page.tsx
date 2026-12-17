import LandingCore from "@/components/LandingCore";
import { env } from "@/lib/env";
import { MAX_SESSIONS } from "@/lib/config";
import { getStore } from "@/lib/store";

// 참가자 수 상한을 매번 확인해야 해서 미리 만들어 두지 않고 요청 때마다 그린다.
export const dynamic = "force-dynamic";

export default async function Home() {
  let full = false;
  try {
    full = (await getStore().count()) >= MAX_SESSIONS;
  } catch {
    // 저장소를 못 읽어도 첫 화면은 보여준다(시작할 때 다시 확인됨)
  }
  // 2026-12-17: MVP는 클릭형 인터뷰. 기본 첫 화면도 클릭형으로 시작한다(예전 흐름 /s/[id]는 하던 세션만 이어서).
  return <LandingCore needsCode={Boolean(env("BETA_CODE"))} full={full} flow="click" />;
}
