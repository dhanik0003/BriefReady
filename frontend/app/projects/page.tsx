import { requireUser } from "../../lib/backend";
import Dashboard from "../../components/dashboard";

export const dynamic = "force-dynamic";
export default async function Projects() {
  await requireUser();
  return <Dashboard />;
}
