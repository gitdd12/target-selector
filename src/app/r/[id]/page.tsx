import type { Metadata } from "next";
import { notFound } from "next/navigation";
import ResultView from "@/components/ResultView";
import FeedbackBox from "@/components/FeedbackBox";
import { onetTitle } from "@/lib/coreEssenceMatch";
import { env } from "@/lib/env";
import { isReviewer } from "@/lib/reviewAuth";
import { getStore, isValidId } from "@/lib/store";

export const dynamic = "force-dynamic";

// 직업 이름 옆에 O*NET 영어 이름을 붙인다(예전 세션도 화면에서 바로 보이게 여기서 채운다).
function withEnglishTitles<T extends { jobLists?: { confirmed: { soc: string }[]; other: { soc: string }[] }[] }>(s: T): T {
  if (!s.jobLists) return s;
  const add = <J extends { soc: string }>(j: J) => ({ ...j, en: onetTitle(j.soc) });
  return { ...s, jobLists: s.jobLists.map((c) => ({ ...c, confirmed: c.confirmed.map(add), other: c.other.map(add) })) };
}
export const metadata: Metadata = { title: "코어 찾기 · 결과지", robots: { index: false, follow: false } };

// 참가자가 이메일로 받은 링크로 여는 결과지. 운영자가 검토를 마치고 공개하기 전에는 열리지 않는다.
export default async function ResultPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ preview?: string }> }) {
  const { id } = await params;
  const sp = await searchParams;
  if (!isValidId(id)) notFound();
  const s = await getStore().get(id);
  if (!s) notFound();
  const preview = sp.preview === "1" && (await isReviewer());
  if (!s.report || !(s.published || preview)) {
    return (
      <div className="app" style={{ paddingTop: 90, textAlign: "center" }}>
        <div className="q-title">결과지를 다듬는 중이에요</div>
        <div className="q-sub">검토를 마치는 대로 이메일로 알려드릴게요.</div>
      </div>
    );
  }
  return (
    <>
      <style>{`.stage{max-width:620px}`}</style>
      {s.trait && (
        <div className="app" style={{ paddingBottom: 0 }}>
          <span className="beta-badge">시험판</span>
          <div className="q-note" style={{ marginTop: 8 }}>
            아직 다듬는 중인 결과예요. 참고용으로 봐 주세요.
          </div>
        </div>
      )}
      <ResultView session={withEnglishTitles(s)} contact={env("CONTACT_EMAIL")} preview={preview && !s.published} />
      {s.trait && s.phase === "complete" && (
        <div className="app">
          <FeedbackBox id={s.id} initial={s.feedback ?? null} />
        </div>
      )}
    </>
  );
}
