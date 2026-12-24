import { errorResponse, json } from "@/lib/api";
import { isReviewer } from "@/lib/reviewAuth";
import { getStore } from "@/lib/store";

export const maxDuration = 60;

// 참가자 기록 전체 삭제(운영자만, 되돌릴 수 없음). 화면을 연 뒤에 새로 시작한 사람은 지우지 않도록 before까지만 지운다.
export async function POST(req: Request) {
  if (!(await isReviewer())) return json({ error: "forbidden", message: "다시 로그인해 주세요." }, 403);
  const body = (await req.json().catch(() => null)) as { confirm?: string; before?: string } | null;
  const before = Date.parse(body?.before ?? "");
  if (body?.confirm !== "삭제" || Number.isNaN(before)) return json({ error: "bad_request", message: "'삭제'라고 적어 주세요." }, 400);
  try {
    const store = getStore();
    const ids = (await store.list()).filter((s) => Date.parse(s.createdAt) <= before).map((s) => s.id);
    for (let i = 0; i < ids.length; i += 5) await Promise.all(ids.slice(i, i + 5).map((id) => store.del(id)));
    return json({ ok: true, deleted: ids.length });
  } catch (e) {
    return errorResponse(e);
  }
}
