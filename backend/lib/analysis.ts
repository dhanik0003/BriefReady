import { z } from "zod";

import { categories, weights, type AnalysisState, type Category, type Evidence, type Raw, type Refinement, type Requirement, type Sections } from "@briefready/contracts";
export type { AnalysisState, Refinement } from "@briefready/contracts";

const prompts: Record<Category, string> = {
  Objective: "What outcome should this project achieve?",
  Audience: "Who will use the finished project?",
  Deliverables: "What should be delivered at handoff?",
  Functional: "Which features must be available at launch?",
  "Non-functional": "What design, accessibility or performance criteria should we meet?",
  Timeline: "What launch date or milestones should we plan for?",
  Budget: "What budget range has been approved?",
  Technical: "Which platforms, integrations or technologies are required?",
  Responsibilities: "Who will provide content, assets and approvals?",
  Acceptance: "What checks will determine whether the work is accepted?",
};

export class AppError extends Error {
  readonly status: number;

  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

export function normalizeAnalysis(request: string, raw: Raw): AnalysisState {
  const state: AnalysisState = { requirements: [], ambiguities: [], contradictions: [], questions: [], risks: [], mode: "AI", exclusions: {}, edits: {} };
  const indexes = new Map<number, Requirement>();
  const seen = new Set<string>();
  const candidates = [...raw.requirements, ...categories.filter(category => !raw.requirements.some(r => r.category === category)).map(category => ({
    category, title: category, description: "To be confirmed", status: "MISSING" as const, importance: "HIGH" as const, quote: "", question: prompts[category],
  }))];
  candidates.forEach(({ quote, question, ...fields }, index) => {
    const key = requirementKey(fields.category, fields.title, fields.description);
    if (seen.has(key)) return;
    seen.add(key);
    const startIndex = quote.trim() && fields.status !== "MISSING" ? request.indexOf(quote) : -1;
    const verified = startIndex >= 0;
    const requirement: Requirement = {
      ...fields, description: verified && fields.status === "CONFIRMED" ? quote : fields.description,
      id: crypto.randomUUID(), reviewed: false,
      status: verified ? fields.status : fields.status === "MISSING" ? "MISSING" : "UNCLEAR",
      evidence: verified ? [{ source: "ORIGINAL_REQUEST", text: quote, startIndex, endIndex: startIndex + quote.length }] : [],
    };
    if (!verified) requirement.description = fields.status === "MISSING" ? "To be confirmed" : "Source evidence could not be verified. Review before confirming.";
    state.requirements.push(requirement);
    indexes.set(index, requirement);
    if (requirement.status === "UNCLEAR") state.ambiguities.push({
      id: crypto.randomUUID(), requirementIds: [requirement.id], phrase: verified ? quote : "Unverified source",
      explanation: question, severity: fields.importance, resolved: false,
    });
    if (requirement.status !== "CONFIRMED") state.questions.push({
      id: crypto.randomUUID(), requirementId: requirement.id, question, reason: `Define ${requirement.title.toLowerCase()} before agreeing to scope.`, priority: fields.importance,
      answerType: "TEXT", status: "PENDING", answers: [],
    });
  });
  const conflictKeys = new Set<string>();
  for (const conflict of raw.conflicts) {
    const first = indexes.get(conflict.first);
    const second = indexes.get(conflict.second);
    if (!first?.evidence.length || !second?.evidence.length || first.id === second.id) continue;
    const key = [first.id, second.id].sort().join("/");
    if (conflictKeys.has(key)) continue;
    conflictKeys.add(key);
    state.contradictions.push({ ...conflict, id: crypto.randomUUID(), requirementIds: [first.id, second.id], resolved: false });
  }
  return updateIssues(state);
}

function requirementKey(category: string, title: string, description: string) {
  const normalize = (text: string) => text.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim();
  const subject = description === "To be confirmed" ? title : description;
  return `${category}/${normalize(subject)}`;
}

export function readiness(state: AnalysisState) {
  const unique = new Map<string, Requirement>();
  for (const item of state.requirements) {
    const key = requirementKey(item.category, item.title, item.description);
    if (!unique.has(key)) unique.set(key, item);
  }
  const categoryScores = categories.map(category => {
    const items = [...unique.values()].filter(item => item.category === category);
    const points = items.reduce((total, item) => total + (item.status === "CONFIRMED" && item.evidence.length ? 1 : item.status === "UNCLEAR" ? 0.5 : 0), 0);
    return { category, weight: weights[category], applicable: !state.exclusions[category], completeness: items.length ? points / items.length : 0 };
  });
  const applicable = categoryScores.filter(score => score.applicable);
  const denominator = applicable.reduce((total, score) => total + score.weight, 0);
  const baseScore = denominator ? 100 * applicable.reduce((total, score) => total + score.weight * score.completeness, 0) / denominator : 0;
  const penalties = { LOW: 2, MEDIUM: 5, HIGH: 10 };
  const contradictionPenalty = Math.min(20, state.contradictions.reduce((total, issue) => total + (issue.resolved ? 0 : penalties[issue.severity]), 0));
  return { overall: Math.round(Math.max(0, Math.min(100, baseScore - contradictionPenalty))), baseScore, categoryScores, contradictionPenalty, methodologyVersion: "weighted-v1" };
}

function updateIssues(state: AnalysisState) {
  const byId = new Map(state.requirements.map(item => [item.id, item]));
  state.ambiguities = state.ambiguities.filter(issue => issue.requirementIds.every(id => byId.has(id)));
  for (const issue of state.ambiguities) issue.resolved = issue.requirementIds.every(id => byId.get(id)?.status === "CONFIRMED");
  for (const item of state.requirements) {
    if (item.status === "UNCLEAR" && !state.ambiguities.some(issue => issue.requirementIds.includes(item.id))) {
      state.ambiguities.push({ id: crypto.randomUUID(), requirementIds: [item.id], phrase: item.evidence.at(-1)?.text ?? item.title, explanation: "This requirement needs a more specific definition.", severity: item.importance, resolved: false });
    }
    if (item.status !== "CONFIRMED" && !state.questions.some(question => question.requirementId === item.id)) {
      state.questions.push({ id: crypto.randomUUID(), requirementId: item.id, question: prompts[item.category], reason: `Define ${item.title.toLowerCase()}.`, priority: item.importance, answerType: "TEXT", status: "PENDING", answers: [] });
    }
  }
  const active = state.requirements.filter(item => item.status !== "MISSING");
  const negativeAccount = /\b(?:no user accounts|accounts? (?:are|is) prohibited)\b/i;
  const mandatoryAccount = /\b(?:must have|must create|requires?) (?:a |an )?(?:personal |user )?accounts?\b/i;
  for (const exclusion of active.filter(item => negativeAccount.test(item.description))) {
    for (const mandate of active.filter(item => item.id !== exclusion.id && mandatoryAccount.test(item.description))) {
      if (state.contradictions.some(issue => issue.requirementIds.includes(exclusion.id) && issue.requirementIds.includes(mandate.id))) continue;
      state.contradictions.push({ id: crypto.randomUUID(), requirementIds: [exclusion.id, mandate.id], explanation: "The scope both excludes and requires user accounts.", severity: "HIGH", resolved: false });
    }
  }
  const questionOrder = { HIGH: 0, MEDIUM: 1, LOW: 2 };
  state.questions.sort((a, b) => questionOrder[a.priority] - questionOrder[b.priority]);
  state.contradictions = state.contradictions.filter(issue => issue.requirementIds.every(id => byId.has(id)));
  const previousRisks = state.risks;
  state.risks = state.requirements.filter(item => item.status !== "CONFIRMED" && !state.exclusions[item.category]).map(item => ({
    id: previousRisks.find(risk => risk.requirementIds[0] === item.id)?.id ?? crypto.randomUUID(),
    title: `Unresolved ${item.title.toLowerCase()}`, explanation: `${item.title} may affect scope or acceptance until it is defined.`,
    mitigation: prompts[item.category], severity: item.importance, resolved: false, requirementIds: [item.id],
  }));
  return state;
}

export function refine(previous: AnalysisState, input: Refinement) {
  const state = structuredClone(previous);
  const requirement = (id: string) => {
    const item = state.requirements.find(entry => entry.id === id);
    if (!item) throw new AppError(400, "A requirement no longer exists.");
    return item;
  };
  for (const id of input.remove) requirement(id);
  state.requirements = state.requirements.filter(item => !input.remove.includes(item.id));
  if (state.requirements.length + input.edits.filter(edit => !edit.id).length > 80) {
    throw new AppError(400, "Keep the analysis to 80 requirements or fewer.");
  }
  for (const { id, scope, ...edit } of input.edits) {
    const item = id ? requirement(id) : undefined;
    const evidence: Evidence[] = [...(item?.evidence ?? [])];
    if (!item || item.description !== edit.description || (edit.status === "CONFIRMED" && !evidence.length)) {
      evidence.push({ source: "USER_ADDED", text: edit.description });
    }
    const updated = { id: id ?? crypto.randomUUID(), ...edit, reviewed: true, importance: item?.importance ?? "MEDIUM" as const, evidence };
    if (item) Object.assign(item, updated);
    else state.requirements.push(updated);
    if (scope === "expansion") {
      state.edits["Scope decisions"] = [state.edits["Scope decisions"], `Added to scope: ${updated.title}`].filter(Boolean).join("\n").slice(0, 4000);
    }
  }
  for (const change of input.answers) {
    const question = state.questions.find(entry => entry.id === change.questionId);
    if (!question) throw new AppError(400, "A clarification question no longer exists.");
    const item = requirement(question.requirementId);
    if (change.action !== "answer") {
      question.status = change.action === "skip" ? "SKIPPED" : "PENDING";
      if (change.action === "reopen") item.status = "UNCLEAR";
      continue;
    }
    if (!change.answer) throw new AppError(400, "Enter an answer before submitting.");
    if (question.answerType === "NUMBER" && !Number.isFinite(Number(change.answer))) throw new AppError(400, "Enter a numeric answer.");
    if (question.answerType === "DATE" && !z.iso.date().safeParse(change.answer).success) throw new AppError(400, "Enter a date in YYYY-MM-DD format.");
    if (question.answerType === "BOOLEAN" && !/^(yes|no)$/i.test(change.answer)) throw new AppError(400, "Enter yes or no.");
    if (question.answerType === "CHOICE" && !question.options?.includes(change.answer)) throw new AppError(400, "Choose a listed answer.");
    const prior = question.answers.at(-1);
    const entry = { id: crypto.randomUUID(), answer: change.answer, createdAt: new Date().toISOString() };
    question.answers.push(entry);
    question.status = "ANSWERED";
    if (prior && prior.answer !== change.answer) {
      state.contradictions.push({ id: crypto.randomUUID(), requirementIds: [item.id], explanation: "A clarification answer changed. Review the earlier and latest answers and confirm the agreed wording.", severity: "MEDIUM", resolved: false });
      item.status = "UNCLEAR";
    } else {
      item.status = "CONFIRMED";
    }
    item.description = entry.answer;
    item.evidence.push({ source: "CLARIFICATION", text: entry.answer, answerId: entry.id });
  }
  for (const id of input.resolve) {
    const issue = state.contradictions.find(entry => entry.id === id);
    if (!issue) throw new AppError(400, "A conflict no longer exists.");
    issue.resolved = true;
  }
  for (const [category, reason] of Object.entries(input.exclusions ?? {})) {
    const key = category as Category;
    if (reason) state.exclusions[key] = reason;
    else delete state.exclusions[key];
  }
  for (const [key, value] of Object.entries(input.sections ?? {})) {
    if (!Object.hasOwn(briefSections(state), key)) throw new AppError(400, "Unknown brief section.");
    if (value) state.edits[key] = value;
    else delete state.edits[key];
  }
  return updateIssues(state);
}

const sectionNames: Record<Category, string> = {
  Objective: "Project objectives", Audience: "Target audience", Deliverables: "Deliverables",
  Functional: "Functional requirements", "Non-functional": "Non-functional requirements",
  Timeline: "Timeline and milestones", Budget: "Budget", Technical: "Technical constraints",
  Responsibilities: "Responsibilities", Acceptance: "Acceptance criteria",
};
export function briefSections(state: AnalysisState): Sections {
  const confirmed = (items: Requirement[]) => items.filter(item => item.status === "CONFIRMED" && item.evidence.length);
  const list = (items: string[]) => items.join("\n") || "To be confirmed";
  const sections: Sections = { "Project overview": list(confirmed(state.requirements.filter(r => r.category === "Objective")).map(r => r.description)) };
  sections["Confirmed scope"] = list(confirmed(state.requirements).filter(r => ["Functional", "Deliverables"].includes(r.category)).map(r => r.description));
  for (const category of categories) {
    const requirements = state.requirements.filter(r => r.category === category);
    sections[sectionNames[category]] = state.exclusions[category] ? `Not applicable — ${state.exclusions[category]}` : list(requirements.map(r => r.status === "CONFIRMED" && r.evidence.length ? r.description : `${r.title} — To be confirmed`));
  }
  sections["Identified risks"] = list(state.risks.map(r => r.title));
  sections["Outstanding questions"] = list(state.questions.filter(q => q.status !== "ANSWERED" && state.requirements.some(r => r.id === q.requirementId && !state.exclusions[r.category])).map(q => q.question));
  sections["Exclusions and unresolved scope"] = list([...Object.keys(state.exclusions), ...state.contradictions.filter(c => !c.resolved).map(c => c.explanation)]);
  sections["Scope decisions"] = "To be confirmed";
  return { ...sections, ...state.edits, "Readiness assessment": `${readiness(state).overall}/100` };
}
