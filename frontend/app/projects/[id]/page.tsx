import { notFound } from "next/navigation";
import { requireUser } from "../../../lib/backend";
import Project from "../../../components/project";

export const dynamic = "force-dynamic";
export default async function ProjectPage({ params }: { params: Promise<{ id: string }> }) {
  await requireUser();
  const { id } = await params;
  if (!/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(id)) notFound();
  return <Project id={id} />;
}
