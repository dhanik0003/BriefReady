import { createHash, randomBytes } from "node:crypto";
import { z } from "zod";
import {
  feedback,
  invitation,
  signoff,
  refinement,
  type AnalysisState,
} from "@briefready/contracts";
import { database } from "./db";
import { AppError, refine } from "./analysis";
import { saveVersion } from "./projects";

export const digest = (s: string) =>
  createHash("sha256").update(s).digest("hex");
export const nonce = () => randomBytes(32).toString("base64url");
export function check(
  ok: unknown,
  message = "This review is unavailable.",
  status = 403,
): asserts ok {
  if (!ok) throw new AppError(status, message);
}
const fields = {
  id: true,
  name: true,
  email: true,
  expires: true,
  revoked: true,
  joined: true,
  createdAt: true,
};
const notes = { notes: { orderBy: { createdAt: "asc" as const } } };
export function members(projectId: string) {
  return database().clientAccess.findMany({
    where: { projectId },
    select: {
      ...fields,
      assignments: {
        include: { ...notes, analysis: { select: { version: true } } },
        orderBy: { createdAt: "desc" },
      },
    },
    orderBy: { createdAt: "desc" },
  });
}
export async function reviews(userId: string) {
  const list = await database().assignment.findMany({
    where: { access: { userId, revoked: null } },
    include: {
      ...notes,
      access: { select: { name: true } },
      analysis: {
        select: {
          version: true,
          snapshot: true,
          brief: true,
          project: { select: { title: true, version: true } },
        },
      },
    },
    orderBy: { createdAt: "desc" },
  });
  return list;
}
export async function clientAction(userId: string, op: string, body: unknown) {
  const db = database();
  if (op === "accept") {
    const { token } = z
      .object({ token: z.string().regex(/^[\w-]{43}$/) })
      .parse(body);
    const u = await db.user.findUniqueOrThrow({ where: { id: userId } });
    check(
      u.emailVerified && u.email,
      "Sign in with the invited Google email to verify it.",
    );
    const result = await db.clientAccess.updateMany({
      where: {
        email: u.email.toLowerCase(),
        hash: digest(token),
        userId: null,
        revoked: null,
        expires: { gt: new Date() },
        project: { ownerId: { not: userId } },
      },
      data: { hash: null, userId, joined: new Date() },
    });
    check(
      result.count,
      "Invitation expired, already used, revoked or for a different email.",
    );
    return { ok: true };
  }
  const { id } = z.object({ id: z.uuid() }).parse(body);
  return db.$transaction(
    async (tx) => {
      const a = await tx.assignment.findFirst({
        where: { id, access: { userId, revoked: null } },
        include: { analysis: { include: { project: true } }, access: true },
      });
      check(a);
      const { project, version } = a.analysis;
      check(
        version === project.version && !project.archived && !a.decision,
        "This review is closed.",
        409,
      );
      const state = a.analysis.snapshot as unknown as AnalysisState;
      const author = a.access.name + " <" + a.access.email + ">";
      if (op === "feedback") {
        const n = feedback.parse(body);
        check(
          n.kind === "ANSWER"
            ? state.questions.some(
                (q) => q.id === n.target && q.status === "PENDING",
              )
            : state.requirements.some((r) => r.id === n.target),
          "Invalid feedback target.",
          400,
        );
        await tx.feedback.create({ data: { ...n, assignmentId: id, author } });
      } else {
        check(op === "sign");
        const data = signoff.parse(body);
        check(
          (
            await tx.assignment.updateMany({
              where: { id, decision: null },
              data: { ...data, decidedAt: new Date(), reviewer: author },
            })
          ).count,
        );
        await tx.activityLog.create({
          data: {
            projectId: project.id,
            version,
            action: author + " · Client " + data.decision,
          },
        });
      }
      return { ok: true };
    },
    { isolationLevel: "Serializable" },
  );
}

export async function manage(
  ownerId: string,
  projectId: string,
  op: string,
  body: unknown,
) {
  return database().$transaction(
    async (tx) => {
      const p = await tx.project.findFirst({
        where: { id: projectId, ownerId, archived: false },
      });
      check(p);
      const a = await tx.analysis.findFirst({
        where: { projectId, version: p.version },
      });
      check(a, "Analyze the project first.", 409);
      const assignment = { analysisId: a.id };
      if (op === "invite") {
        const input = invitation.parse(body);
        const invitingUser = await tx.user.findUniqueOrThrow({
          where: { id: ownerId },
        });
        check(
          input.email !== invitingUser.email?.toLowerCase() &&
            !input.email.endsWith(".invalid"),
          "Invite a different, verified Google email.",
          400,
        );
        check(input.version === p.version, "Refresh the project.", 409);
        check(
          !(await tx.clientAccess.findFirst({
            where: {
              projectId,
              email: input.email,
              revoked: null,
              OR: [{ userId: { not: null } }, { expires: { gt: new Date() } }],
            },
          })),
          "This email already has access or a pending invitation.",
          409,
        );
        const token = nonce();
        await tx.clientAccess.create({
          data: {
            projectId,
            name: input.name,
            email: input.email,
            hash: digest(token),
            expires: new Date(Date.now() + input.hours * 3600000),
            assignments: { create: assignment },
          },
        });
        return { token };
      }
      const { id } = z.object({ id: z.uuid() }).parse(body);
      if (op === "incorporate-all") {
        const input = z
          .object({
            version: z.number().int(),
            ids: z.array(z.uuid()).min(2).max(60),
          })
          .parse(body);
        check(
          input.version === p.version,
          "Refresh before incorporating feedback.",
          409,
        );
        const batch = await tx.assignment.findFirst({
          where: { id, access: { projectId, revoked: null } },
          include: {
            notes: {
              where: {
                kind: "ANSWER",
                resolvedAt: null,
                id: { in: input.ids },
              },
            },
            analysis: { select: { version: true } },
          },
        });
        check(
          batch && batch.notes.length === input.ids.length,
          "Answers changed. Refresh decisions.",
          409,
        );
        const previous = a.snapshot as unknown as AnalysisState;
        const targets = new Set<string>();
        const answers = batch.notes.map((n) => {
          const q = previous.questions.find(
            (q) => q.id === n.target && q.status === "PENDING",
          );
          check(
            q && !targets.has(q.requirementId),
            "A question changed or has multiple answers. Review individually.",
            409,
          );
          targets.add(q.requirementId);
          return { questionId: q.id, action: "answer", answer: n.content };
        });
        const next = refine(
          previous,
          refinement.parse({ version: p.version, answers }),
        );
        for (const n of batch.notes) {
          const q = previous.questions.find((q) => q.id === n.target)!;
          next.requirements
            .find((r) => r.id === q.requirementId)!
            .evidence.push({ source: "CLIENT", text: n.content });
        }
        await saveVersion(
          tx,
          p,
          next,
          false,
          `Incorporated ${answers.length} answers from ${batch.notes[0].author} on v${batch.analysis.version}`,
        );
        const updated = await tx.feedback.updateMany({
          where: { assignmentId: id, id: { in: input.ids }, resolvedAt: null },
          data: {
            resolution: "Applied in v" + (p.version + 1),
            resolvedAt: new Date(),
          },
        });
        check(
          updated.count === answers.length,
          "Answers changed. Refresh decisions.",
          409,
        );
        return { ok: true };
      }
      if (op === "assign" || op === "revoke") {
        const access = await tx.clientAccess.findFirst({
          where: { id, projectId, revoked: null },
        });
        check(access);
        if (op === "assign") {
          check(
            access.userId &&
              z.object({ version: z.number() }).parse(body).version ===
                p.version,
          );
          await tx.assignment.create({ data: { ...assignment, accessId: id } });
        } else
          await tx.clientAccess.update({
            where: { id },
            data: { revoked: new Date(), hash: null },
          });
        return { ok: true };
      }
      const n = await tx.feedback.findFirst({
        where: { id, resolvedAt: null, assignment: { access: { projectId } } },
        include: { assignment: { include: { analysis: true } } },
      });
      check(n);
      const applied = op === "incorporate";
      check(applied || op === "resolve");
      if (applied) {
        const input = z
          .object({
            version: z.number(),
            wording: z.string().trim().min(1).max(1200),
          })
          .parse(body);
        check(
          input.version === p.version,
          "Refresh before incorporating feedback.",
          409,
        );
        const previous = a.snapshot as unknown as AnalysisState;
        const answer = n.kind === "ANSWER";
        const key = answer
          ? previous.questions.find((q) => q.id === n.target)?.requirementId
          : n.target;
        const item = previous.requirements.find((r) => r.id === key);
        check(item, "This requirement has changed. Review it manually.", 409);
        const next = refine(
          previous,
          refinement.parse({
            version: p.version,
            ...(answer
              ? {
                  answers: [
                    {
                      questionId: n.target,
                      action: "answer",
                      answer: n.content,
                    },
                  ],
                }
              : {
                  edits: [
                    {
                      ...item,
                      description: input.wording,
                      status: "CONFIRMED",
                    },
                  ],
                }),
          }),
        );
        const updated = next.requirements.find((r) => r.id === key)!;
        updated.evidence.push({
          source: "CLIENT",
          text: n.content,
        });
        await saveVersion(
          tx,
          p,
          next,
          false,
          "Incorporated feedback from " +
            n.author +
            " on v" +
            n.assignment.analysis.version,
        );
      }
      await tx.feedback.update({
        where: { id },
        data: {
          resolution: applied ? "Applied in v" + (p.version + 1) : "Resolved",
          resolvedAt: new Date(),
        },
      });
      return { ok: true };
    },
    { isolationLevel: "Serializable", timeout: 15000 },
  );
}
