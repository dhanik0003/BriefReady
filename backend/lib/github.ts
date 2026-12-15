import {
  createCipheriv,
  createDecipheriv,
  randomBytes,
  createHash,
} from "node:crypto";
import {
  draft,
  type Draft,
  type Requirement,
  type AnalysisState,
} from "@briefready/contracts";
import { z } from "zod";
import { database } from "./db";
import { AppError } from "./analysis";
import { check, digest, nonce } from "./collaboration";
import { approved } from "./scope";
import { ownedProject } from "./projects";
import { structured } from "./provider";

const origin = () => new URL(process.env.AUTH_URL!).origin;
const callback = () => origin() + "/github/callback";
function config() {
  const {
    GITHUB_CLIENT_ID: client_id,
    GITHUB_CLIENT_SECRET: client_secret,
    GITHUB_TOKEN_ENCRYPTION_KEY: key,
    GITHUB_APP_SLUG: slug,
  } = process.env;
  check(
    client_id &&
      client_secret &&
      key &&
      /^[a-f0-9]{64}$/i.test(key) &&
      slug &&
      /^[\w-]+$/.test(slug),
    "GitHub App setup required. Drafts remain available.",
    503,
  );
  return { client_id, client_secret, key: Buffer.from(key, "hex"), slug };
}
function encrypt(value: string, uid: string) {
  const iv = randomBytes(12),
    cipher = createCipheriv("aes-256-gcm", config().key, iv);
  cipher.setAAD(Buffer.from(uid));
  return Buffer.concat([
    iv,
    cipher.update(value),
    cipher.final(),
    cipher.getAuthTag(),
  ]).toString("base64");
}
function decrypt(value: string, uid: string) {
  const data = Buffer.from(value, "base64"),
    cipher = createDecipheriv(
      "aes-256-gcm",
      config().key,
      data.subarray(0, 12),
    );
  cipher.setAAD(Buffer.from(uid));
  cipher.setAuthTag(data.subarray(-16));
  return Buffer.concat([
    cipher.update(data.subarray(12, -16)),
    cipher.final(),
  ]).toString();
}
class GithubError extends AppError {
  definitive: boolean;
  constructor(status: number) {
    super(
      502,
      status === 401
        ? "GitHub authorization expired. Reconnect."
        : status === 404
          ? "Repository or installation unavailable."
          : status === 403 || status === 429
            ? "Check GitHub permissions or wait for the rate limit to reset."
            : status === 422
              ? "GitHub rejected the issue. Check repository settings and labels."
              : "GitHub response uncertain. Check export history.",
    );
    this.definitive = [401, 403, 404, 410, 422, 429].includes(status);
  }
}
async function github<T>(
  token: string,
  path: string,
  schema: z.ZodType<T>,
  data?: unknown,
) {
  const response = await fetch("https://api.github.com" + path, {
    headers: {
      Authorization: "Bearer " + token,
      Accept: "application/vnd.github+json",
      "Content-Type": "application/json",
    },
    method: data ? "POST" : "GET",
    body: data ? JSON.stringify(data) : undefined,
    signal: AbortSignal.timeout(8000),
    cache: "no-store",
    redirect: "error",
  }).catch(() => {
    throw new GithubError(0);
  });
  if (!response.ok) throw new GithubError(response.status);
  const parsed = schema.safeParse(await response.json().catch(() => null));
  if (!parsed.success) throw new GithubError(0);
  return parsed.data;
}
export async function authorize(uid: string, projectId: string) {
  const { client_id } = config(),
    state = nonce(),
    verifier = nonce();
  const data = {
    challenge: digest(state),
    verifier: encrypt(JSON.stringify({ verifier, projectId }), uid),
    until: new Date(Date.now() + 600000),
  };
  await database().gitConnection.upsert({
    where: { userId: uid },
    create: { userId: uid, ...data },
    update: data,
  });
  return {
    url:
      "https://github.com/login/oauth/authorize?" +
      new URLSearchParams({
        client_id,
        state,
        redirect_uri: callback(),
        code_challenge: createHash("sha256")
          .update(verifier)
          .digest("base64url"),
        code_challenge_method: "S256",
      }),
  };
}
export async function exchange(uid: string, input: unknown) {
  const { code, state } = z
    .object({ code: z.string().min(1).max(300), state: z.string().length(43) })
    .parse(input);
  const { client_id, client_secret } = config(),
    db = database();
  const where = {
    userId: uid,
    challenge: digest(state),
    until: { gt: new Date() },
  };
  const saved = await db.gitConnection.findFirst({ where });
  check(
    saved?.verifier &&
      (
        await db.gitConnection.updateMany({
          where: { ...where, verifier: saved.verifier },
          data: { verifier: null },
        })
      ).count,
    "Authorization expired or already used. Connect again.",
  );
  const { projectId, verifier } = JSON.parse(decrypt(saved.verifier, uid));
  await ownedProject(uid, projectId);
  const response = await fetch("https://github.com/login/oauth/access_token", {
    method: "POST",
    headers: { Accept: "application/json" },
    body: new URLSearchParams({
      client_id,
      client_secret,
      code,
      redirect_uri: callback(),
      code_verifier: verifier,
    }),
    signal: AbortSignal.timeout(10000),
  });
  const token = z
    .object({
      access_token: z.string().min(1),
      expires_in: z.number().positive().optional(),
    })
    .safeParse(await response.json());
  check(
    response.ok && token.success,
    "GitHub authorization failed. Reconnect.",
    400,
  );
  const login = await github(
    token.data.access_token,
    "/user",
    z.object({ login: z.string() }),
  );
  check(
    (
      await db.gitConnection.updateMany({
        where,
        data: {
          challenge: null,
          until: null,
          login: login.login,
          secret: encrypt(token.data.access_token, uid),
          expires: new Date(
            Date.now() + (token.data.expires_in ?? 28800) * 1000,
          ),
        },
      })
    ).count,
  );
  return { projectId };
}
const repoSchema = z.object({
  id: z.number(),
  full_name: z.string().regex(/^[\w.-]+\/[\w.-]+$/),
  has_issues: z.boolean(),
  archived: z.boolean(),
  permissions: z.object({ push: z.boolean() }).optional(),
});
async function repositories(token: string) {
  const repos = new Map<
    number,
    { name: string; id: string; enabled: boolean }
  >();
  for (let page = 1; page <= 10; page++) {
    const { installations } = await github(
      token,
      "/user/installations?per_page=100&page=" + page,
      z.object({
        installations: z.array(
          z.object({
            id: z.number(),
            permissions: z.object({ issues: z.string().optional() }),
          }),
        ),
      }),
    );
    for (const inst of installations) {
      for (let i = 1; i <= 20; i++) {
        const result = await github(
          token,
          "/user/installations/" +
            inst.id +
            "/repositories?per_page=100&page=" +
            i,
          z.object({ repositories: z.array(repoSchema) }),
        );
        for (const r of result.repositories)
          repos.set(r.id, {
            name: r.full_name,
            id: String(r.id),
            enabled:
              r.has_issues &&
              !r.archived &&
              inst.permissions.issues === "write",
          });
        if (result.repositories.length < 100) break;
      }
    }
    if (installations.length < 100) break;
  }
  return [...repos.values()];
}
export function eligible(state: AnalysisState) {
  return state.requirements.filter(
    (r) =>
      r.status === "CONFIRMED" &&
      r.evidence.length &&
      !state.exclusions[r.category] &&
      !state.contradictions.some(
        (c) => !c.resolved && c.requirementIds.includes(r.id),
      ),
  );
}
function rowsForDependencies(state: AnalysisState, r: Requirement) {
  return eligible(state)
    .filter((item) => item.id !== r.id && item.category === "Technical")
    .map((item) => item.description)
    .join("\n")
    .slice(0, 1200);
}
export function issueBody(
  d: Draft,
  r: Requirement,
  projectId: string,
  version: number,
  marker: string,
) {
  return [
    d.description,
    "## Implementation objective",
    r.description,
    "## Acceptance criteria",
    d.criteria,
    "## Dependencies",
    d.dependencies || "No dependencies specified.",
    "[BriefReady · v" +
      version +
      "](" +
      origin() +
      "/projects/" +
      projectId +
      "?version=" +
      version +
      ")",
    "Requirement " + r.id,
    marker,
  ].join("\n\n");
}
const issue = z.object({
  id: z.number(),
  number: z.number(),
  html_url: z
    .string()
    .regex(/^https:\/\/github\.com\/[\w.-]+\/[\w.-]+\/issues\/\d+$/),
});
async function findIssue(token: string, path: string, marker: string) {
  for (let page = 1; page <= 10; page++) {
    const rows = await github(
      token,
      path + "?state=all&per_page=100&page=" + page,
      z.array(
        z
          .object({
            body: z.string().nullish(),
            pull_request: z.unknown().optional(),
          })
          .passthrough(),
      ),
    );
    const match = rows.find((r) => !r.pull_request && r.body?.includes(marker));
    if (match) return issue.parse(match);
    if (rows.length < 100) break;
  }
}
export async function publish(
  uid: string,
  projectId: string,
  repo: { id: string; name: string },
  token: string,
  version: number,
  r: Requirement,
  requirementId: string,
  d: Draft,
) {
  const db = database(),
    identity = { projectId, key: r.id, repoId: repo.id },
    where = { projectId_key_repoId: identity };
  const path = "/repos/" + repo.name + "/issues",
    marker = "<!-- briefready:" + digest(JSON.stringify(identity)) + " -->";
  const old = await db.taskExport.findUnique({ where });
  if (old?.status === "PUBLISHED") return old;
  const reconcile = old && old.status !== "FAILED";
  const data = {
    ...identity,
    actor: uid,
    repo: repo.name,
    requirementId,
    status: "PENDING",
    reason: null,
  };
  if (old) {
    check(
      !reconcile ||
        old.status !== "PENDING" ||
        Date.now() - old.updatedAt.getTime() > 90000,
      "Publication in progress.",
      409,
    );
    check(
      (
        await db.taskExport.updateMany({
          where: { id: old.id, updatedAt: old.updatedAt, status: old.status },
          data: reconcile ? { status: "PENDING" } : data,
        })
      ).count,
      "Concurrent export.",
      409,
    );
  } else await db.taskExport.create({ data });
  try {
    const created = reconcile
      ? await findIssue(token, path, marker)
      : await github(token, path, issue, {
          title: d.title,
          body: issueBody(d, r, projectId, version, marker),
          labels: d.labels,
        });
    if (!created) throw new GithubError(0);
    return await db.taskExport.update({
      where,
      data: {
        status: "PUBLISHED",
        issueId: String(created.id),
        number: created.number,
        url: created.html_url,
        reason: null,
      },
    });
  } catch (err) {
    return db.taskExport.update({
      where,
      data: {
        status:
          !reconcile && err instanceof GithubError && err.definitive
            ? "FAILED"
            : "RECONCILE",
        reason:
          err instanceof GithubError
            ? err.message
            : "Confirm the issue on GitHub before retrying.",
      },
    });
  }
}
export async function gitAction(
  uid: string,
  projectId: string,
  op: string,
  input: unknown,
) {
  const p = await ownedProject(uid, projectId),
    db = database();
  const conn = await db.gitConnection.findUnique({ where: { userId: uid } });
  const connected = !!(
    conn?.secret &&
    conn.expires &&
    conn.expires > new Date()
  );
  if (op === "status") {
    let install = "";
    try {
      install =
        "https://github.com/apps/" + config().slug + "/installations/new";
    } catch {}
    const history = await db.taskExport.findMany({
      where: { projectId },
      include: {
        requirement: {
          select: {
            title: true,
            description: true,
            analysis: { select: { version: true } },
          },
        },
      },
      orderBy: { updatedAt: "desc" },
    });
    return {
      login: connected ? conn?.login : null,
      install,
      repo: p.repository,
      history,
    };
  }
  if (op === "disconnect") {
    await db.gitConnection.deleteMany({ where: { userId: uid } });
    return { ok: true };
  }
  if (op === "connect") return authorize(uid, projectId);
  if (op === "drafts" || op === "suggest") {
    const { version, keys } = z
      .object({
        version: z.number().int(),
        keys: z.array(z.uuid()).max(80).optional(),
      })
      .parse(input);
    const a = await approved(uid, projectId, version);
    const rows = eligible(a.state).filter((r) => !keys || keys.includes(r.id));
    if (op === "suggest") {
      const result = await structured(
        "Suggest concise issue titles only. Return {titles:[{key,title}]} for each exact key. Preserve meaning, use only the approved description and add no obligations.",
        rows.map((r) => ({ key: r.id, description: r.description })),
        z.object({
          titles: z
            .array(z.object({ key: z.uuid(), title: draft.shape.title }))
            .length(rows.length),
        }),
      );
      check(
        rows.every((r) => result.titles.some((t) => t.key === r.id)),
        "Invalid draft references.",
        502,
      );
      return result.titles;
    }
    return rows.map((r) => ({
      key: r.id,
      title: r.title,
      description: r.description,
      criteria: r.category === "Acceptance" ? r.description : "",
      dependencies: rowsForDependencies(a.state, r),
      labels: [],
    }));
  }
  check(connected && conn?.secret, "Connect GitHub first.", 403);
  const token = decrypt(conn.secret, uid);
  const repos = await repositories(token);
  if (op === "repos") return repos;
  const { repoId } = z.object({ repoId: z.string() }).parse(input);
  const repo = repos.find((r) => r.id === repoId);
  check(
    repo?.enabled,
    "Repository inaccessible, archived, issues disabled or missing Issues write permission.",
  );
  if (op === "bind") {
    const labels = await github(
      token,
      "/repos/" + repo.name + "/labels?per_page=100",
      z.array(z.object({ name: z.string() })),
    );
    await db.project.update({
      where: { id: projectId, ownerId: uid },
      data: { repository: repoId },
    });
    return { labels: labels.map((l) => l.name) };
  }
  check(op === "publish" && repoId === p.repository);
  const { version, drafts } = z
    .object({
      version: z.number().int(),
      confirm: z.literal(true),
      drafts: z.array(draft).min(1).max(5),
    })
    .parse(input);
  const a = await approved(uid, projectId, version);
  const rows = eligible(a.state);
  check(
    drafts.every((d) => rows.some((r) => r.id === d.key)) &&
      new Set(drafts.map((d) => d.key)).size === drafts.length,
    "Select distinct approved requirements.",
    400,
  );
  const results = [];
  for (const d of drafts) {
    try {
      const record = await publish(
        uid,
        projectId,
        repo,
        token,
        version,
        rows.find((r) => r.id === d.key)!,
        a.requirements.find((r) => r.key === d.key)!.id,
        d,
      );
      results.push({ key: d.key, status: record.status });
    } catch {
      results.push({ key: d.key, status: "Check history before retrying" });
    }
  }
  return results;
}
