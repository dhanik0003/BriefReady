import { notFound } from "next/navigation";
import { serverApi } from "../../../lib/backend";

export const dynamic = "force-dynamic";
export const metadata = { title: "Shared brief | BriefReady", robots: { index: false, follow: false }, referrer: "no-referrer" };

export default async function SharedBrief({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  if (!/^[A-Za-z0-9_-]{43}$/.test(token)) notFound();
  const response = await serverApi(`shared/${token}`);
  if (response.status === 404) notFound();
  if (!response.ok) throw new Error("The shared brief is temporarily unavailable.");
  const brief: { title: string; sections: Record<string, string> } = await response.json();
  return <article className="narrow prose brief-print">
    <p className="eyebrow">Shared project brief</p><h1>{brief.title}</h1>
    {Object.entries(brief.sections).map(([title, value]) => <section key={title}><h2>{title}</h2><p className="preserve">{value}</p></section>)}
  </article>;
}
