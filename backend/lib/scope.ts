import { z } from "zod";
import { randomUUID } from "node:crypto";
import {
  categories,
  change,
  decision,
  impact,
  factors,
  refinement,
  type AnalysisState,
  type ChangeItem,
} from "@briefready/contracts";
import { structured } from "./provider";
import { briefSections, refine, AppError, readiness } from "./analysis";
import { database } from "./db";
import { saveVersion, ownedProject } from "./projects";
import { check } from "./collaboration";

export async function approved(
  ownerId: string,
  projectId: string,
  version: number,
) {
  const a = await database().analysis.findFirst({
    where: {
      projectId,
      version,
      project: { ownerId, archived: false },
      OR: [
        { brief: { approved: true } },
        { assignments: { some: { decision: "APPROVED" } } },
      ],
    },
    include: { requirements: true },
  });
  check(a, "Choose an approved version.", 409);
  return { ...a, state: a.snapshot as unknown as AnalysisState };
}
const comparisons = z.object({ changes: z.array(change).max(20) });
export function validateChanges(
  state: AnalysisState,
  message: string,
  raw: z.infer<typeof comparisons>,
) {
  const keys = new Set<string>();
  return raw.changes.map((c) => {
    const old = state.requirements.find((r) => r.id === c.key);
    check(
      c.kind === "ADDED" ? c.key === null : !!old,
      "Invalid baseline reference from AI.",
      502,
    );
    check(
      message.includes(c.quote) && c.quote.length >= 3,
      "Unverified change evidence. Please retry.",
      502,
    );
    if (c.kind === "REMOVED") {
      const terms =
        (old!.title + " " + old!.description)
          .toLowerCase()
          .match(/[a-z0-9]{3,}/g) ?? [];
      const words = c.quote.toLowerCase().split(/[^a-z0-9]+/);
      check(
        terms.some(
          (w) =>
            ![
              "the",
              "for",
              "and",
              "with",
              "need",
              "page",
              "must",
              "should",
              "have",
              "from",
              "that",
              "can",
              "this",
              "are",
              "will",
              "add",
              "remove",
            ].includes(w) && words.includes(w),
        ),
        "Removal evidence must name the affected requirement.",
        502,
      );
      check(
        /\b(remove|drop|delete|eliminate|replace|discontinue|omit|exclude|no longer|without|cancel|instead of|don't need|do not need)\b/i.test(
          c.quote,
        ) &&
          !/\b(?:don't|never|do not|not to)\s+(?:remove|drop|delete|replace|cancel)\b/i.test(
            c.quote,
          ),
        "Removal needs explicit client wording.",
        502,
      );
    } else if (c.kind !== "UNCHANGED")
      check(c.proposed, "Missing proposal.", 502);
    const k = c.key ?? c.proposed.toLowerCase();
    check(!keys.has(k), "Overlapping changes. Please clarify and retry.", 502);
    keys.add(k);
    return {
      ...c,
      id: randomUUID(),
      before: old?.description ?? "",
      proposed: c.kind === "REMOVED" ? "" : c.proposed,
    };
  });
}
export async function analyzeChanges(state: AnalysisState, message: string) {
  const baseline = state.requirements.map(
    ({ id, title, category, description, status }) => ({
      id,
      title,
      category,
      description,
      status,
    }),
  );
  const raw = await structured(
    `Compare the message with the baseline. Return {changes:[{kind,key,title,category,proposed,quote,explanation,dependencies,questions}]}. kind ADDED, MODIFIED, REMOVED, CONFLICTING or UNCHANGED. key is exact baseline UUID, null only for ADDED. Omit unmentioned items entirely. Never infer removal from omission. REMOVED needs explicit removal words and the item in quote. Use one change per existing key. For each distinct new feature use a separate change. quote must be a verbatim substring of message. proposed is concise revised requirement text grounded only in that quote, empty string for removal. dependencies and questions are string arrays. category one of ${categories.join(", ")}. Titles max 120 characters. No numerical forecasts.`,
    { baseline, message, exclusions: state.exclusions, sections: state.edits },
    comparisons,
  );
  const items = validateChanges(state, message, raw);
  if (!items.length) return [];
  const result = await structured(
    `Evaluate qualitative impacts of the supplied changes. Return {assessments:[{id,impact}]} with one exact change id per record. impact is an object keyed by all six fields ${factors.join(", ")}. Each value is {level,reason}. level is HIGH, MEDIUM, LOW or UNKNOWN. Give short reasons under 120 characters. Explain missing information for UNKNOWN. Never estimate amounts, dates or durations. No numerical estimates.`,
    { message, items },
    z.object({
      assessments: z
        .array(z.object({ id: z.uuid(), impact }))
        .length(items.length),
    }),
  );
  return items.map((c) => {
    const match = result.assessments.find((a) => a.id === c.id);
    check(
      match &&
        !Object.values(match.impact).some((x) => /\d|[$₹€£]/.test(x.reason)),
      "Unverified impact assessment. Please retry.",
      502,
    );
    return { ...c, impact: match.impact };
  });
}
export function applyChanges(
  previous: AnalysisState,
  items: ChangeItem[],
  version: number,
) {
  const chosen = items.filter(
    (c) => c.choice === "ACCEPT" && c.kind !== "UNCHANGED",
  );
  check(chosen.length, "Accept at least one change.", 400);
  const state = structuredClone(previous);
  for (const c of chosen) {
    const old = state.requirements.find((r) => r.id === c.key);
    if (c.kind === "REMOVED") {
      state.requirements = state.requirements.filter((r) => r.id !== c.key);
      state.questions = state.questions.filter(
        (q) => q.requirementId !== c.key,
      );
      continue;
    }
    const updated = {
      id: old?.id ?? c.id,
      title: c.title,
      description: c.proposed,
      category: old?.category ?? c.category,
      reviewed: true,
      importance: old?.importance ?? ("MEDIUM" as const),
      status: "CONFIRMED" as const,
      evidence: [
        ...(old?.evidence ?? []),
        { source: "CHANGE_REQUEST" as const, text: c.quote },
      ],
    };
    check(
      !state.exclusions[updated.category],
      "Review the excluded category before adding this change.",
      409,
    );
    if (old) {
      Object.assign(old, updated);
      state.questions = state.questions.filter(
        (q) => q.requirementId !== old.id || q.status === "ANSWERED",
      );
    } else state.requirements.push(updated);
  }
  check(
    state.requirements.length <= 80,
    "The revised brief exceeds 80 requirements.",
    400,
  );
  const next = refine(state, refinement.parse({ version }));
  // Preserve manual sections and make the applied amendments explicit.
  next.edits["Scope decisions"] = [
    previous.edits["Scope decisions"],
    ...chosen.map((c) =>
      c.kind === "REMOVED"
        ? "Removed: " + c.before
        : c.title + " — " + c.proposed,
    ),
  ]
    .filter(Boolean)
    .join("\n");
  return next;
}
export async function scope(
  ownerId: string,
  projectId: string,
  op: string,
  input: unknown,
) {
  const db = database();
  const p = await ownedProject(ownerId, projectId);
  if (op === "history")
    return db.proposal.findMany({
      where: { baseline: { projectId } },
      include: {
        baseline: { select: { version: true } },
        result: { select: { version: true } },
      },
      orderBy: { createdAt: "desc" },
    });
  if (op === "analyze") {
    const { version, message } = z
      .object({
        version: z.number().int(),
        message: z.string().trim().min(5).max(6000),
      })
      .parse(input);
    const a = await approved(ownerId, projectId, version);
    check(
      p.version === version,
      "Approve the latest draft before comparing.",
      409,
    );
    const items = await analyzeChanges(a.state, message);
    return db.proposal.create({ data: { baselineId: a.id, message, items } });
  }
  const { id, revision } = z
    .object({ id: z.uuid(), revision: z.number().int() })
    .parse(input);
  const row = await db.proposal.findFirst({
    where: { id, baseline: { projectId } },
    include: { baseline: true },
  });
  check(
    row && row.revision === revision && !row.resultId,
    "Request changed or already applied. Refresh.",
    409,
  );
  const items = row.items as unknown as ChangeItem[];
  const where = { id, revision, resultId: null };
  if (op === "decide") {
    const d = decision.parse(input);
    const item = items.find((c) => c.id === d.item && c.kind !== "UNCHANGED");
    check(item);
    item.choice = d.value;
    const decisions = [
      ...(row.decisions as object[]),
      { ...d, actor: ownerId, at: new Date().toISOString() },
    ];
    check(
      (
        await db.proposal.updateMany({
          where,
          data: {
            items,
            decisions: JSON.parse(JSON.stringify(decisions)),
            revision: { increment: 1 },
          },
        })
      ).count,
      "Concurrent decision. Refresh.",
      409,
    );
    return { ok: true };
  }
  check(
    row.baseline.version === p.version,
    "Baseline superseded. Compare the request with the newly approved version.",
    409,
  );
  const a = await approved(ownerId, projectId, p.version);
  const next = applyChanges(a.state, items, p.version);
  if (op === "preview")
    return { sections: briefSections(next), score: readiness(next).overall };
  if (
    op !== "apply" ||
    !z.object({ confirm: z.literal(true) }).safeParse(input).success
  )
    throw new AppError(400, "Confirm the preview.");
  return db.$transaction(
    async (tx) => {
      const result = await saveVersion(
        tx,
        p,
        next,
        false,
        "Applied scope changes from v" + p.version,
      );
      check(
        (
          await tx.proposal.updateMany({
            where,
            data: { resultId: result.analysisId, revision: { increment: 1 } },
          })
        ).count,
        "Concurrent application. Refresh.",
        409,
      );
      return result;
    },
    { timeout: 15000 },
  );
}
