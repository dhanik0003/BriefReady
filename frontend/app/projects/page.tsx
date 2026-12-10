import { requireUser } from "../../lib/backend";
import Dashboard from "../../components/dashboard";

export const dynamic = "force-dynamic";
export default async function Projects() {
  const user = await requireUser();
  return <Dashboard name={user.name ?? ""} email={user.email ?? ""} />;
}
