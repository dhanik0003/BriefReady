import {
  members,
  reviews,
  clientAction,
  manage,
} from "../../../lib/collaboration";
import { scope } from "../../../lib/scope";
import { gitAction, exchange } from "../../../lib/github";
import { Prisma } from "@prisma/client";
import { credentials, passwordLogin } from "../../../lib/password-login";
import { judgeConfigured, isJudge, judgeSignIn } from "../../../lib/judge";
import { z } from "zod";
import { authConfigured, currentUser } from "../../../auth";
import { projectCategories, refinement } from "@briefready/contracts";
import { AppError } from "../../../lib/analysis";
import { aiConfigured } from "../../../lib/provider";
import { database } from "../../../lib/db";
import * as projects from "../../../lib/projects";

export const runtime = "nodejs";
export const maxDuration = 60;
const idSchema = z.uuid();
const newProject = z.object({
  title: z.string().trim().min(2).max(120),
  category: z.enum(projectCategories),
  request: z
    .string()
    .min(20)
    .max(12000)
    .refine((value) => value.trim().length >= 20),
});
const patchProject = z
  .object({
    title: newProject.shape.title.optional(),
    archived: z.boolean().optional(),
  })
  .strict()
  .refine((value) => Object.keys(value).length > 0);
const reply = (data: unknown, status = 200) =>
  Response.json(data, { status, headers: { "Cache-Control": "no-store" } });

async function body(request: Request) {
  if (!request.headers.get("content-type")?.startsWith("application/json"))
    throw new AppError(415, "Send JSON data.");
  const stream = request.body?.getReader();
  if (!stream) throw new AppError(400, "Request body is required.");
  const decoder = new TextDecoder();
  let size = 0;
  let value = "";
  try {
    while (true) {
      const chunk = await stream.read();
      if (chunk.done) break;
      size += chunk.value.byteLength;
      if (size > 65536) {
        await stream.cancel();
        throw new AppError(413, "Request is too large.");
      }
      value += decoder.decode(chunk.value, { stream: true });
    }
    return JSON.parse(value + decoder.decode()) as unknown;
  } catch (error) {
    if (error instanceof AppError) throw error;
    throw new AppError(400, "Invalid JSON.");
  } finally {
    stream.releaseLock();
  }
}

async function limitRequest(bucket: string, limit: number, message: string) {
  const url = process.env.UPSTASH_REDIS_REST_URL;
  const token = process.env.UPSTASH_REDIS_REST_TOKEN;
  if (!url && !token) return;
  if (!url || !token)
    throw new AppError(503, "Rate limit configuration is incomplete.");
  const key = `briefready:${bucket}`;
  const script =
    "local count=redis.call('INCR', KEYS[1]); if count==1 then redis.call('EXPIRE',KEYS[1],60) end; return count";
  try {
    const response = await fetch(url, {
      method: "POST",
      headers: {
        authorization: `Bearer ${token}`,
        "content-type": "application/json",
      },
      body: JSON.stringify(["EVAL", script, "1", key]),
      signal: AbortSignal.timeout(3000),
    });
    const result = await response.json();
    if (!response.ok || typeof result.result !== "number")
      throw new Error("Invalid rate-limit response");
    if (result.result > limit) throw new AppError(429, message);
  } catch (error) {
    if (error instanceof AppError) throw error;
    throw new AppError(503, "Analysis is temporarily unavailable.");
  }
}

type Context = { params: Promise<{ path?: string[] }> };
async function handle(request: Request, context: Context) {
  try {
    const path = (await context.params).path ?? [];
    if (path.length > 4) throw new AppError(404, "Endpoint not found.");
    const [resource, id, action, link] = path;
    const method = request.method;
    const url = new URL(request.url);
    if (method !== "GET") {
      const expected = process.env.AUTH_URL
        ? new URL(process.env.AUTH_URL).origin
        : url.origin;
      if (request.headers.get("origin") !== expected)
        throw new AppError(403, "Request origin is not allowed.");
    }
    if (resource === "health" && !id && method === "GET") {
      return reply({
        status: "ok",
        aiConfigured: aiConfigured(),
        authConfigured: authConfigured(),
        judgeConfigured: judgeConfigured(),
      });
    }
    if (resource === "judge-login" && !id && method === "POST") {
      await limitRequest(
        "judge-sign-in",
        20,
        "Too many demo sign-ins. Try again in one minute.",
      );
      return await judgeSignIn();
    }
    if (
      (resource === "password-login" || resource === "password-register") &&
      !id &&
      method === "POST"
    ) {
      const input = credentials.parse(await body(request));
      await limitRequest(
        `password:${input.email}`,
        8,
        "Too many sign-in attempts. Try again in one minute.",
      );
      return await passwordLogin(input, resource === "password-register");
    }
    if (resource === "shared" && id && !action && method === "GET") {
      const brief = await projects.publicBrief(id);
      if (!brief) throw new AppError(404, "Brief not found.");
      return reply(brief);
    }
    if (
      resource !== "projects" &&
      resource !== "profile" &&
      resource !== "reviews" &&
      resource !== "github"
    )
      throw new AppError(404, "Endpoint not found.");
    const user = await currentUser();
    if (!user) throw new AppError(401, "Sign in to access saved projects.");
    if (resource === "reviews") {
      if (method === "GET" && !id) return reply(await reviews(user.id));
      if (method === "POST" && id) {
        await limitRequest(
          "reviews:" + user.id,
          40,
          "Slow down and try again.",
        );
        return reply(await clientAction(user.id, id, await body(request)));
      }
    }
    if (resource === "github" && id === "callback" && method === "POST")
      return reply(await exchange(user.id, await body(request)));
    if (
      resource === "projects" &&
      id &&
      link &&
      method === "POST" &&
      action &&
      ["clients", "scope", "github"].includes(action)
    ) {
      const pid = idSchema.parse(id);
      await projects.ownedProject(user.id, pid);
      if (["analyze", "suggest", "publish", "connect", "invite"].includes(link))
        await limitRequest(
          "workflow:" + user.id,
          15,
          "Too many requests. Try again shortly.",
        );
      const input = await body(request);
      if (action === "clients")
        return reply(
          link === "list"
            ? await members(pid)
            : await manage(user.id, pid, link, input),
        );
      if (action === "scope")
        return reply(await scope(user.id, pid, link, input));
      return reply(await gitAction(user.id, pid, link, input));
    }
    if (resource === "profile" && !id && method === "GET")
      return reply({ name: user.name, email: user.email });
    if (resource === "profile" && !id && method === "PATCH") {
      const { name } = z
        .object({ name: z.string().trim().min(1).max(100) })
        .parse(await body(request));
      await database().user.update({ where: { id: user.id }, data: { name } });
      return reply({ ok: true });
    }
    if (resource === "profile" && !id && method === "DELETE") {
      z.object({ confirm: z.literal(true) }).parse(await body(request));
      await database().user.delete({ where: { id: user.id } });
      return reply({ ok: true });
    }
    if (resource !== "projects") throw new AppError(404, "Endpoint not found.");
    if (!id && method === "GET")
      return reply(
        await projects.listProjects(
          user.id,
          (url.searchParams.get("q") ?? "").slice(0, 120),
          url.searchParams.get("archived") === "true",
        ),
      );
    if (!id && method === "POST")
      return reply(
        await projects.createProject(
          user.id,
          newProject.parse(await body(request)),
        ),
        201,
      );
    if (link && action !== "share")
      throw new AppError(404, "Endpoint not found.");
    const projectId = idSchema.parse(id);
    if (!action && method === "GET")
      return reply(await projects.projectDetail(user.id, projectId));
    if (!action && method === "PATCH") {
      await projects.updateProject(
        user.id,
        projectId,
        patchProject.parse(await body(request)),
      );
      return reply({ ok: true });
    }
    if (!action && method === "DELETE") {
      await projects.deleteProject(user.id, projectId);
      return reply({ ok: true });
    }
    if (action === "duplicate" && method === "POST")
      return reply(await projects.duplicateProject(user.id, projectId), 201);
    if (action === "analyze" && method === "POST") {
      await projects.ownedProject(user.id, projectId);
      await limitRequest(
        isJudge(user.email) ? "analysis:judge" : `analysis:${user.id}`,
        6,
        "Too many analyses. Try again in one minute.",
      );
      return reply(await projects.runAnalysis(user.id, projectId), 201);
    }
    if (action === "refine" && method === "POST")
      return reply(
        await projects.refineProject(
          user.id,
          projectId,
          refinement.parse(await body(request)),
        ),
        201,
      );
    if (
      action === "history" &&
      method === "GET" &&
      url.searchParams.has("version")
    ) {
      const version = z.coerce
        .number()
        .int()
        .positive()
        .parse(url.searchParams.get("version"));
      const entry = await projects.projectVersion(user.id, projectId, version);
      if (!entry) throw new AppError(404, "Analysis version not found.");
      return reply(entry);
    }
    if ((action === "history" || action === "readiness") && method === "GET") {
      const detail = await projects.projectDetail(user.id, projectId);
      return reply(
        action === "history"
          ? detail.history
          : detail.history.map((row) => row.readiness).filter(Boolean),
      );
    }
    if (action === "brief" && method === "GET") {
      const selected = url.searchParams.get("version");
      const result = await projects.projectVersion(
        user.id,
        projectId,
        selected
          ? z.coerce.number().int().positive().parse(selected)
          : undefined,
      );
      if (!result?.brief) throw new AppError(404, "Brief not found.");
      return reply(result.brief);
    }
    if (action === "share" && !link && method === "POST") {
      const { version, expiration } = z
        .object({
          version: z.number().int().positive(),
          expiration: z.iso.datetime().optional(),
          confirmed: z.literal(true),
        })
        .parse(await body(request));
      return reply(
        await projects.createShare(user.id, projectId, version, expiration),
        201,
      );
    }
    if (action === "share" && link && method === "DELETE") {
      await projects.revokeShare(user.id, projectId, idSchema.parse(link));
      return reply({ ok: true });
    }
    throw new AppError(404, "Endpoint not found.");
  } catch (error) {
    if (error instanceof AppError)
      return reply({ error: { message: error.message } }, error.status);
    if (
      error instanceof Prisma.PrismaClientKnownRequestError &&
      (error.code === "P2022" || error.code === "P2021")
    ) {
      return reply(
        {
          error: {
            message:
              "The database schema is out of date. Apply the backend migrations.",
          },
        },
        503,
      );
    }
    if (error instanceof z.ZodError)
      return reply(
        { error: { message: "Check the submitted fields and try again." } },
        400,
      );
    return reply(
      { error: { message: "The operation failed. Try again." } },
      500,
    );
  }
}
export { handle as GET, handle as POST, handle as PATCH, handle as DELETE };
