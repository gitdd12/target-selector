import { json, rateLimited, withSession } from "@/lib/api";
import { ACTIVITIES, CORES, LIMITS, TARGETS, classifyCustom, findJobs, generateOptions, judgeCores, newClick } from "@/lib/click";
import { logEvent } from "@/lib/pipeline";
import type { ClickInterview, ClickPick, Session } from "@/lib/types";

// 클릭형 인터뷰 API (2026-12-16). 한 경로에서 action으로 나눈다.
export const maxDuration = 300;

type Ctx = { params: Promise<{ id: string }> };

const view = (c: ClickInterview) => ({ click: c, meta: { targets: TARGETS, activities: ACTIVITIES, limits: LIMITS } });
const clip = (v: unknown, n = LIMITS.textMax) => String(v ?? "").trim().slice(0, n);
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
  const body = (await req.json().catch(() => ({}))) as Record<string, unknown>;
  const action = String(body.action ?? "");
  if (["options", "custom", "jobs"].includes(action) && rateLimited(`click:${id}`, 30, 10 * 60 * 1000)) {
    return json({ error: "busy", message: "잠시 뒤에 다시 시도해주세요." }, 429);
  }
  return withSession(id, async (s) => {
    const c = ensure(s);
    const exp = (i: unknown) => c.experiences[Number(i)];

    switch (action) {
      case "targets": {
        const allowed = new Set(TARGETS.map((t) => t.short));
        const list = Array.isArray(body.targets) ? body.targets.map((x) => String(x)).filter((x) => allowed.has(x)) : [];
        c.targets = [...new Set(list)].slice(0, 5);
        logEvent(s, "click_targets", c.targets.join(" / "));
        return json(view(c));
      }
      case "options": {
        const text = clip(body.experience);
        if (text.length < 1) return json({ error: "bad_request", message: "경험을 적어 주세요." }, 400);
        if (c.experiences.length >= LIMITS.experiences) return json({ error: "bad_request", message: "경험은 최대 3개까지예요." }, 400);
        if (c.jobs) return json({ error: "bad_request", message: "이미 결과가 나왔어요." }, 400);
        const out = await generateOptions(s, text);
        c.experiences.push({ text, objects: out.objects, options: out.options, picks: [], at: new Date().toISOString() });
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
            repeat: Array.isArray(p.repeat) ? p.repeat.map((x) => clip(x, 40)).filter(Boolean).slice(0, 10) : [],
          }));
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
      case "feedback": {
        if (body.value === "yes" || body.value === "no") c.feedback = body.value;
        if (body.note) c.feedbackNote = clip(body.note, 500);
        logEvent(s, "click_feedback", `${c.feedback ?? ""} ${c.feedbackNote ?? ""}`.trim());
        return json(view(c));
      }
      default:
        return json({ error: "bad_request" }, 400);
    }
  });
}
