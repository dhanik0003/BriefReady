import { headers } from "next/headers";
import { redirect } from "next/navigation";

export function backendOrigin() {
  return new URL(process.env.BACKEND_URL || "http://localhost:4000").origin;
}

export async function serverApi(path: string, authenticated = false) {
  const cookie = authenticated ? (await headers()).get("cookie") : null;
  return fetch(`${backendOrigin()}/api/${path}`, {
    headers: cookie ? { cookie } : undefined,
    cache: "no-store",
    signal: AbortSignal.timeout(10000),
  });
}

export async function requireUser(): Promise<{ name?: string; email?: string }> {
  const response = await serverApi("profile", true);
  if (response.status === 401) redirect("/sign-in");
  if (!response.ok) throw new Error("The account service is unavailable.");
  return response.json();
}
