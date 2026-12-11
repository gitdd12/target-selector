import { after } from "next/server";
import { json, withSession } from "@/lib/api";
import { logEvent } from "@/lib/pipeline";
import { toPublic } from "@/lib/public";
import { runDerive } from "@/lib/traits";

type Ctx = { params: Promise<{ id: string }> };

export const maxDuration = 300;

// 코어 후보 만들기가 실패했을 때 다시 시도한다(화면의 "다시 시도" 버튼).
export async function POST(_req: Request, { params }: Ctx) {
  const { id } = await params;
  let started = false;
  const res = await withSession(id, async (s) => {
    if (!s.trait || s.traitCandidates) return json(toPublic(s));
    if (s.traitCandidatesError) {
      delete s.traitCandidatesError;
      logEvent(s, "derive_retry");
      started = true;
    }
    return json(toPublic(s));
  });
  if (started) after(() => runDerive(id));
  return res;
}
