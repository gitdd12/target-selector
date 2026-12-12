import { after } from "next/server";
import { json, withSession } from "@/lib/api";
import { logEvent } from "@/lib/pipeline";
import { toPublic } from "@/lib/public";
import { keptTargets, QuizPayloadSchema, runDerive, scoreQuiz } from "@/lib/traits";

type Ctx = { params: Promise<{ id: string }> };

export const maxDuration = 300;

// 검사(public/quiz.html)가 끝나면 답을 받는다: 점수를 내고, 2부에서 남긴 대상을 인터뷰 대상으로 저장하고,
// 요약판으로 넘긴다(v0.5부터 선택 창 없음). 성향 → 코어 후보(AI, 느림)는 응답을 막지 않고 뒤에서 만든다.
export async function POST(req: Request, { params }: Ctx) {
  const { id } = await params;
  const parsed = QuizPayloadSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return json({ error: "bad_request", message: "답을 읽지 못했어요. 다시 시도해 주세요." }, 400);
  let started = false;
  const res = await withSession(id, async (s) => {
    if (s.phase !== "quiz") return json(toPublic(s)); // 이미 냈으면(새로고침·중복 클릭) 그대로 둔다
    const scored = scoreQuiz(parsed.data);
    if ("error" in scored) return json({ error: "incomplete", message: scored.error }, 400);
    const t = scored.result;
    s.trait = t;
    const survivors = keptTargets(t);
    const pool = Object.values(t.objects).filter((v) => v >= 4).length || survivors.length;
    s.targets = {
      survivors,
      scores: Object.fromEntries(Object.entries(t.objects).map(([k, v]) => [Number(k), v])),
      timedOut: Object.fromEntries(Object.entries(t.objectTimeout).map(([k, v]) => [Number(k), v])),
      answerMs: {},
      passedCount: pool,
      eliminatedCount: Math.max(0, pool - survivors.length),
      totalMs: 0,
    };
    // v0.5: 선택 창 없이 모두 요약판을 먼저 본다(경로는 모두 results_first)
    s.phase = "summary";
    s.traitPath = "results_first";
    logEvent(s, "quiz_submitted", `${t.quizVersion} · 대상 ${survivors.map((x) => x.name).join(" / ")}`);
    started = true;
    return json(toPublic(s));
  });
  if (started) after(() => runDerive(id));
  return res;
}
