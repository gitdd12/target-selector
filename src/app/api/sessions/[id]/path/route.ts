import { json, withSession } from "@/lib/api";
import { logEvent, startWindow } from "@/lib/pipeline";
import { toPublic } from "@/lib/public";

type Ctx = { params: Promise<{ id: string }> };

// 검사 뒤 선택(질문흐름 v0.35 "검사 결과와 인터뷰"):
//  results   — 요약판을 본다(경로: results_first). 요약판 아래에서 인터뷰를 시작할 수 있다.
//  interview — 인터뷰를 시작한다. 선택 화면에서 바로 오면 경로는 interview_first, 요약판에서 오면 results_first 그대로.
// 인터뷰 화면 위에 코어 후보를 띄우므로 후보가 만들어진 뒤에만 시작한다(후보 만들기가 실패했으면 후보 없이 시작할 수 있다).
export async function POST(req: Request, { params }: Ctx) {
  const { id } = await params;
  const body = (await req.json().catch(() => null)) as { choice?: string } | null;
  const choice = body?.choice;
  return withSession(id, async (s) => {
    if (choice === "results") {
      if (s.phase !== "choice") return json(toPublic(s));
      s.traitPath = "results_first";
      s.phase = "summary";
      logEvent(s, "path_chosen", "results_first");
      return json(toPublic(s));
    }
    if (choice === "interview") {
      if (s.phase !== "choice" && s.phase !== "summary") return json(toPublic(s));
      if (!s.traitCandidates && !s.traitCandidatesError) {
        return json({ error: "not_ready", message: "코어 후보를 아직 만들고 있어요. 잠시만 기다려 주세요." }, 409);
      }
      if (!s.traitPath) s.traitPath = "interview_first";
      logEvent(s, "path_chosen", `interview (${s.traitPath})`);
      s.phase = "interview";
      startWindow(s, "exp1");
      return json(toPublic(s));
    }
    return json({ error: "bad_request" }, 400);
  });
}
