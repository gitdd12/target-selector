import ClickInterview from "@/components/ClickInterview";

export default async function ClickPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <ClickInterview id={id} />;
}
