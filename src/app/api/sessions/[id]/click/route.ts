import { clientIp, json, rateLimited, withSession } from "@/lib/api";
import { ACTIVITIES, CORES, LIMITS, REPEAT_QUESTIONS, TARGETS, checkRepeats, classifyCustom, findJobs, refindJobs, generateOptions, judgeCores, newClick } from "@/lib/click";
import { logEvent } from "@/lib/pipeline";
import type { ClickInterview, ClickPick, Session } from "@/lib/types";

// 클릭형 인터뷰 API (2026-12-16). 한 경로에서 action으로 나눈다.
export const maxDuration = 300;

type Ctx = { params: Promise<{ id: string }> };

const view = (c: ClickInterview) => ({ click: c, meta: { targets: TARGETS, activities: ACTIVITIES, limits: LIMITS, repeatQs: REPEAT_QUESTIONS } });
// 참가자 글: 제어 문자를 지우고 공백을 하나로 모은 뒤 길이를 자른다
const clip = (v: unknown, n = LIMITS.textMax) =>
  String(v ?? "")
    .replace(/[\u0000-\u001f\u007f\u200b-\u200f\u2028\u2029\ufeff]/g, " ")
    .replace(/[<>]/g, " ") // 지시문에서 참가자 글을 <참가자_글> 태그로 감싸므로, 글 안에서 태그를 흉내 내지 못하게 한다
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, n);
const LLM_ACTIONS = ["options", "custom", "picks", "jobs", "refind"];
const coreNames = new Set<string>(CORES.map((c) => c.name));

function ensure(s: Session): ClickInterview {
  if (!s.click) s.click = newClick();
  return s.click;
}

export async function GET(_req: Request, { params }: Ctx) {
  const { id } = await params;
  return withSession(id, async (s) => json(view(ensure(s))));
}

export async function POST(req: Request, { params }: Ctx) {
  const { id } = await params;
  // 화면에서 보내는 요청은 몇 KB를 넘지 않는다. 그보다 크면 읽지 않는다.
  if (Number(req.headers.get("content-length") ?? 0) > 20_000) return json({ error: "too_large", message: "글이 너무 길어요." }, 413);
  const raw = await req.text().catch(() => "");
  if (raw.length > 20_000) return json({ error: "too_large", message: "글이 너무 길어요." }, 413);
  let body: Record<string, unknown> = {};
  try {
    body = JSON.parse(raw || "{}") as Record<string, unknown>;
  } catch {}
  const action = String(body.action ?? "");
  // AI를 부르는 요청은 세션마다, 그리고 접속한 곳(IP)마다 횟수를 제한한다(세션을 바꿔 가며 부르는 것 방지)
  if (
    LLM_ACTIONS.includes(action) &&
    (rateLimited(`click:${id}`, 30, 10 * 60 * 1000) || rateLimited(`clickip:${clientIp(req)}`, 80, 60 * 60 * 1000))
  ) {
    return json({ error: "busy", message: "잠시 뒤에 다시 시도해주세요." }, 429);
  }
  return withSession(id, async (s) => {
    const c = ensure(s);
    const exp = (i: unknown) => c.experiences[Number(i)];

    switch (action) {
      case "quizTargets": {
        // 기존 대상 검사(public/quiz.html?mode=click)의 결과: 대상마다 끌림 점수(1~7)와 지우고 남긴 대상 id
        const byId = new Map(TARGETS.map((t) => [t.id, t.short]));
        const kept = Array.isArray(body.kept) ? body.kept.map((x) => byId.get(Number(x))).filter((x): x is string => !!x) : [];
        if (!kept.length) return json({ error: "bad_request", message: "대상을 하나 이상 남겨 주세요." }, 400);
        c.targets = [...new Set(kept)].slice(0, 6);
        const ratings: Record<string, number> = {};
        if (body.objects && typeof body.objects === "object") {
          for (const [k, v] of Object.entries(body.objects as Record<string, unknown>)) {
            const name = byId.get(Number(k));
            if (name && typeof v === "number") ratings[name] = v;
          }
        }
        c.targetRatings = ratings;
        logEvent(s, "click_targets", c.targets.join(" / "));
        return json(view(c));
      }
      case "options": {
        // 다시 물은 뒤에는 처음 답 + 질문 + 새 답이 함께 오므로 그만큼 더 받는다
        // fromQueue면 앞 글에서 나눠 둔 다음 활동으로 이어 간다
        const queued = body.fromQueue === true ? c.queue?.[0] : undefined;
        if (body.fromQueue === true && !queued) return json(view(c));
        const text = queued ? queued.text : clip(body.experience, body.followedUp === true ? LIMITS.textMax * 2 + 200 : LIMITS.textMax);
        if (text.length < 1) return json({ error: "bad_request", message: "경험을 적어 주세요." }, 400);
        // 앞 답에서 나눈 활동은 경험 횟수로 세지 않는다
        if (!queued && c.experiences.filter((e) => !e.queued).length >= LIMITS.experiences) return json({ error: "bad_request", message: "경험은 최대 3개까지예요." }, 400);
        if (c.jobs) return json({ error: "bad_request", message: "이미 결과가 나왔어요." }, 400);
        const followedUp = body.followedUp === true;
        const out = await generateOptions(s, text, followedUp, followedUp || !!queued);
        if (queued) c.queue = c.queue!.slice(1);
        if (!out.options.length) {
          logEvent(s, "click_followup", `${text} → ${out.followup ?? "(보기 없음)"}`);
          // 보기를 못 만들면 경험을 저장하지 않고 다시 묻는다(한 번). 그래도 없으면 다른 경험을 부탁한다.
          if (queued) return json({ ...view(c), followup: null, noOptions: true });
          return json({ ...view(c), followup: out.followup ?? null, noOptions: !out.followup });
        }
        const split = out.others.length > 0;
        c.experiences.push({
          text: split && out.main ? out.main : text,
          ...(split ? { title: out.title, raw: text } : {}),
          ...(queued ? { title: queued.title, queued: true } : {}),
          objects: out.objects,
          options: out.options,
          picks: [],
          at: new Date().toISOString(),
        });
        if (split) c.queue = out.others;
        logEvent(s, "click_experience", `${text} → ${out.options.map((o) => o.core).join(",")}`);
        return json(view(c));
      }
      case "custom": {
        const e = exp(body.index);
        const text = clip(body.text, 200);
        if (!e || !text) return json({ error: "bad_request" }, 400);
        const core = await classifyCustom(s, e.text, text);
        return json({ ...view(c), custom: { text, core } });
      }
      case "picks": {
        const e = exp(body.index);
        if (!e || !Array.isArray(body.picks)) return json({ error: "bad_request" }, 400);
        const picks: ClickPick[] = (body.picks as Record<string, unknown>[])
          .slice(0, LIMITS.picks + 1) // 보기 2개 + 직접 입력 1개까지
          .filter((p) => coreNames.has(String(p.core)))
          .map((p) => ({
            core: String(p.core),
            text: clip(p.text, 200),
            ...(p.custom ? { custom: true } : {}),
            ...(p.voluntary === "self" || p.voluntary === "required" ? { voluntary: p.voluntary } : {}),
            repeat: Array.isArray(p.repeat) ? p.repeat.map((x) => clip(x, 120)).filter(Boolean).slice(0, 5) : [],
          }));
        await checkRepeats(s, picks);
        e.picks = picks;
        e.skipped = picks.length === 0;
        c.cores = judgeCores(c);
        logEvent(s, "click_picks", picks.map((p) => `${p.core}(${p.voluntary ?? "-"}/${(p.repeat ?? []).length})`).join(", ") || "건너뜀");
        return json(view(c));
      }
      case "skip": {
        const e = exp(body.index);
        if (!e) return json({ error: "bad_request" }, 400);
        e.picks = [];
        e.skipped = true;
        c.cores = judgeCores(c);
        return json(view(c));
      }
      case "jobs": {
        if (c.jobs && !body.retry) return json(view(c));
        c.jobsError = undefined;
        try {
          const out = await findJobs(s);
          c.cores = out.cores;
          c.jobs = out.jobs;
          c.finishedAt = new Date().toISOString();
          logEvent(s, "click_jobs", out.jobs.map((j) => `${j.name}(${j.fit})`).join(", "));
        } catch (err) {
          c.jobsError = "직업 목록을 만들지 못했어요. 다시 시도해주세요.";
          logEvent(s, "click_jobs_error", err instanceof Error ? err.message.slice(0, 200) : "unknown");
          throw err;
        }
        return json(view(c));
      }
      case "react": {
        // 결과 화면의 끌려요 / 안 끌려요(다시 누르면 취소)
        const j = c.jobs?.find((x) => x.soc === String(body.soc));
        if (!j) return json({ error: "bad_request" }, 400);
        if (body.value === "like" || body.value === "dislike") j.reaction = body.value;
        else delete j.reaction;
        return json(view(c));
      }
      case "refind": {
        if (!c.jobs?.some((j) => j.reaction === "dislike")) return json({ error: "bad_request", message: "안 끌리는 직업을 하나 이상 표시해 주세요." }, 400);
        if ((c.refinds ?? 0) >= 5) return json({ error: "bad_request", message: "다시 찾기는 다섯 번까지예요." }, 400);
        const before = c.jobs.filter((j) => j.reaction === "dislike").map((j) => j.name);
        const out = await refindJobs(s);
        c.jobs = out.jobs;
        c.rejected = out.rejected;
        c.refindNote = out.note;
        c.refinds = (c.refinds ?? 0) + 1;
        logEvent(s, "click_refind", `안 끌림: ${before.join(", ")} → 새로: ${out.jobs.filter((j) => j.fresh).map((j) => j.name).join(", ")} / ${out.note}`);
        return json(view(c));
      }
      case "feedback": {
        const score = Number(body.value);
        if (Number.isInteger(score) && score >= 1 && score <= 7) c.feedbackScore = score;
        if (body.note) c.feedbackNote = clip(body.note, 500);
        logEvent(s, "click_feedback", `${c.feedbackScore ?? ""} ${c.feedbackNote ?? ""}`.trim());
        return json(view(c));
      }
      default:
        return json({ error: "bad_request" }, 400);
    }
  });
}
