import { isDeepStrictEqual } from "node:util";
import { createHash, randomBytes, randomUUID } from "node:crypto";
import { Prisma } from "@prisma/client";
import { AppError, briefSections, readiness, refine, type AnalysisState, type Refinement } from "./analysis";
import { analyze } from "./provider";
import { database } from "./db";

type Tx = Prisma.TransactionClient;
type ProjectInput = { title: string; category: string; request: string };
const json = (value: unknown) => JSON.parse(JSON.stringify(value)) as Prisma.InputJsonValue;
const tokenHash = (token: string) => createHash("sha256").update(token).digest("hex");

export async function ownedProject(ownerId: string, id: string) {
  const project = await database().project.findFirst({ where: { id, ownerId } });
  if (!project) throw new AppError(404, "Project not found.");
  return project;
}

export function listProjects(ownerId: string, search: string, archived: boolean) {
  return database().project.findMany({
    where: { ownerId, archived, title: { contains: search, mode: "insensitive" } },
    select: { id: true, title: true, category: true, version: true, score: true, unresolved: true, updatedAt: true },
    orderBy: [{ updatedAt: "desc" }, { id: "asc" }],
  });
}

export function createProject(ownerId: string, input: ProjectInput) {
  return database().project.create({ data: {
    ownerId, title: input.title, category: input.category, originalRequest: input.request,
    activities: { create: { action: "Created project" } },
  }, select: { id: true } });
}

export async function updateProject(ownerId: string, id: string, data: { title?: string; archived?: boolean }) {
  return database().$transaction(async tx => {
    const updated = await tx.project.updateMany({ where: { id, ownerId }, data });
    if (!updated.count) throw new AppError(404, "Project not found.");
    await tx.activityLog.create({ data: { projectId: id, action: data.archived === undefined ? "Renamed project" : data.archived ? "Archived project" : "Restored project" } });
  });
}

export async function deleteProject(ownerId: string, id: string) {
  if (!(await database().project.deleteMany({ where: { id, ownerId } })).count) throw new AppError(404, "Project not found.");
}

export async function saveVersion(tx: Tx, project: Awaited<ReturnType<typeof ownedProject>>, state: AnalysisState, approved: boolean, action: string) {
  const version = project.version + 1;
  const score = readiness(state);
  const unresolved = state.requirements.filter(row => row.status !== "CONFIRMED" && !state.exclusions[row.category]).length;
  const result = await tx.project.updateMany({
    where: { id: project.id, ownerId: project.ownerId, version: project.version, archived: false },
    data: { version, score: score.overall, unresolved },
  });
  if (!result.count) throw new AppError(409, "The project changed. Reload before trying again.");
  const analysis = await tx.analysis.create({
    data: {
      projectId: project.id, version, mode: state.mode, snapshot: json(state),
      ambiguities: { create: state.ambiguities.map(issue => ({ resolved: issue.resolved, details: json(issue) })) },
      contradictions: { create: state.contradictions.map(issue => ({ resolved: issue.resolved, severity: issue.severity, details: json(issue) })) },
      risks: { create: state.risks.map(risk => ({ resolved: risk.resolved, severity: risk.severity, details: json(risk) })) },
      readiness: { create: {
        analysisVersion: version, overall: score.overall, categoryScores: json(score.categoryScores),
        contradictionPenalty: score.contradictionPenalty, methodologyVersion: score.methodologyVersion,
      } },
      brief: { create: { title: project.title, sections: json(briefSections(state)), approved } },
    }, select: { id: true },
  });

  const answerRows = new Map<string, string>();
  const questions = state.questions.map(question => ({ question, rowId: randomUUID() }));
  await tx.clarificationQuestion.createMany({ data: questions.map(({ question, rowId }) => ({
    id: rowId, analysisId: analysis.id, key: question.id, question: question.question,
    reason: question.reason, status: question.status, priority: question.priority, answerType: question.answerType, details: json({ requirementId: question.requirementId, options: question.options }),
  })) });
  const answers = questions.flatMap(({ question, rowId }) => question.answers.map(answer => {
    const id = randomUUID();
    answerRows.set(answer.id, id);
    return { id, questionId: rowId, answer: answer.answer, createdAt: new Date(answer.createdAt) };
  }));
  if (answers.length) await tx.clarificationAnswer.createMany({ data: answers });

  const requirements = state.requirements.map(({ evidence, id, ...fields }) => ({
    evidence, row: { ...fields, id: randomUUID(), analysisId: analysis.id, key: id },
  }));
  if (requirements.length) await tx.requirement.createMany({ data: requirements.map(({ row }) => row) });
  const evidence = requirements.flatMap(({ evidence, row }) => evidence.map(({ answerId, ...item }) => ({
    ...item, requirementId: row.id, answerId: answerId ? answerRows.get(answerId) : undefined,
  })));
  if (evidence.length) await tx.evidence.createMany({ data: evidence });
  await tx.activityLog.create({ data: { projectId: project.id, action, version } });
  return { version, analysisId:analysis.id };
}

export async function projectVersion(ownerId: string, id: string, version?: number) {
  return database().analysis.findFirst({
    where: { projectId: id, project: { ownerId }, ...(version === undefined ? {} : { version }) },
    orderBy: { version: "desc" }, include: { readiness: true, brief: true },
  });
}

export async function projectDetail(ownerId: string, id: string) {
  const project = await ownedProject(ownerId, id);
  const [analysis, history, activity, shares] = await Promise.all([
    projectVersion(ownerId, id, project.version),
    database().analysis.findMany({
      where: { projectId: id, project: { ownerId }, version: { lte: project.version } }, orderBy: { version: "asc" },
      select: { version: true, createdAt: true, readiness: true, brief: { select: { approved: true } } },
    }),
    database().activityLog.findMany({ where: { projectId: id, project: { ownerId } }, orderBy: { createdAt: "desc" }, take: 30 }),
    database().shareLink.findMany({
      where: { brief: { analysis: { projectId: id, project: { ownerId } } } }, orderBy: { createdAt: "desc" },
      select: { id: true, createdAt: true, expiresAt: true, revokedAt: true, brief: { select: { analysis: { select: { version: true } } } } },
    }),
  ]);
  return { project, analysis, history, activity, shares };
}

export async function runAnalysis(ownerId: string, id: string) {
  const project = await ownedProject(ownerId, id);
  if (project.version || project.archived) throw new AppError(409, "Only an active, unanalyzed project can start analysis.");
  const state = await analyze(project.originalRequest, project.category);
  return database().$transaction(tx => saveVersion(tx, project, state, false, "Analyzed client request"), { timeout: 15000 });
}

export async function refineProject(ownerId: string, id: string, input: Refinement) {
  const project = await ownedProject(ownerId, id);
  if (project.version !== input.version || project.archived) throw new AppError(409, "The project changed. Reload before refining.");
  const previous = await projectVersion(ownerId, id, input.version);
  if (!previous) throw new AppError(404, "Analysis not found.");
  const state = refine(previous.snapshot as unknown as AnalysisState, input);
  if (!input.approve && isDeepStrictEqual(state, previous.snapshot)) return { version: project.version };
  const action = input.approve ? "Approved project brief" : input.edits.some(edit => edit.scope === "expansion") ? "Recorded scope expansion" : "Refined project";
  return database().$transaction(tx => saveVersion(tx, project, state, input.approve, action), { timeout: 15000 });
}

export async function duplicateProject(ownerId: string, id: string) {
  const source = await ownedProject(ownerId, id);
  const latest = source.version ? await projectVersion(ownerId, id, source.version) : null;
  return database().$transaction(async tx => {
    const project = await tx.project.create({ data: { ownerId, title: `${source.title.slice(0, 108)} (copy)`, category: source.category, originalRequest: source.originalRequest } });
    if (latest) await saveVersion(tx, project, latest.snapshot as unknown as AnalysisState, false, "Duplicated project and current analysis");
    else await tx.activityLog.create({ data: { projectId: project.id, action: "Duplicated project" } });
    return { id: project.id };
  }, { timeout: 15000 });
}

export async function createShare(ownerId: string, id: string, version: number, expiration?: string) {
  const token = randomBytes(32).toString("base64url");
  const expiresAt = expiration ? new Date(expiration) : undefined;
  if (expiresAt && expiresAt <= new Date()) throw new AppError(400, "Choose a future expiration.");
  await database().$transaction(async tx => {
    const brief = await tx.projectBrief.findFirst({
      where: { approved: true, analysis: { version, projectId: id, project: { ownerId } } }, select: { id: true },
    });
    if (!brief) throw new AppError(404, "Approve the selected brief version before sharing.");
    await tx.shareLink.create({ data: { briefId: brief.id, tokenHash: tokenHash(token), expiresAt } });
    await tx.activityLog.create({ data: { projectId: id, action: "Created brief link", version } });
  });
  return { path: `/share/${token}` };
}

export async function revokeShare(ownerId: string, id: string, linkId: string) {
  await database().$transaction(async tx => {
    const result = await tx.shareLink.updateMany({
      where: { id: linkId, revokedAt: null, brief: { analysis: { projectId: id, project: { ownerId } } } },
      data: { revokedAt: new Date() },
    });
    if (!result.count) throw new AppError(404, "Active share link not found.");
    await tx.activityLog.create({ data: { projectId: id, action: "Revoked brief link" } });
  });
}

export async function publicBrief(token: string) {
  if (!/^[A-Za-z0-9_-]{43}$/.test(token)) return null;
  const link = await database().shareLink.findFirst({
    where: { tokenHash: tokenHash(token), revokedAt: null, OR: [{ expiresAt: null }, { expiresAt: { gt: new Date() } }] },
    select: { brief: { select: { title: true, sections: true } } },
  });
  return link?.brief ?? null;
}
