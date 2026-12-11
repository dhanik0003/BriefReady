import type { NextRequest } from "next/server";
import { handlers } from "../../../../auth";
import { isolateLogin } from "../../../../lib/google-login";

export const runtime = "nodejs";

function handle(request: NextRequest) {
  if (/\/callback\/google\/?$/.test(request.nextUrl.pathname)) {
    isolateLogin(request.cookies);
  }
  return request.method === "POST" ? handlers.POST(request) : handlers.GET(request);
}

export { handle as GET, handle as POST };
