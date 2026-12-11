import { json, withSession } from "@/lib/api";
import { logEvent } from "@/lib/pipeline";

type Ctx = { params: Promise<{ id: string }> };

// 최종 결과 화면의 피드백(선택): 일치 점수(1~7, 참고용)와 "결과에 빠진 게 있나요?"
export async function POST(req: Request, { params }: Ctx) {
  const { id } = await params;
  const body = (await req.json().catch(() => null)) as { agreement?: unknown; missing?: unknown } | null;
  const agreement = Number(body?.agreement);
  const missing = typeof body?.missing === "string" ? body.missing.trim().slice(0, 2000) : "";
  const hasAgree = Number.isInteger(agreement) && agreement >= 1 && agreement <= 7;
  if (!hasAgree && !missing) return json({ error: "bad_request", message: "점수나 내용을 하나 이상 남겨 주세요." }, 400);
  return withSession(id, async (s) => {
    if (s.phase !== "complete") return json({ error: "wrong_phase" }, 409);
    s.feedback = {
      agreement: hasAgree ? agreement : s.feedback?.agreement,
      missing: missing || s.feedback?.missing,
      at: new Date().toISOString(),
    };
    logEvent(s, "feedback", `${s.feedback.agreement ?? "-"} / ${missing ? missing.length + "자" : "-"}`);
    return json({ ok: true, feedback: s.feedback });
  });
}
