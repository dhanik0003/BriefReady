import { z } from "zod";

export const weights = {
  Objective: 10, Audience: 5, Deliverables: 15, Functional: 15,
  "Non-functional": 10, Timeline: 10, Budget: 10, Technical: 5,
  Responsibilities: 10, Acceptance: 10,
};
export type Category = keyof typeof weights;
export const categories = Object.keys(weights) as [Category, ...Category[]];
export const projectCategories = ["Web development", "Mobile application", "UI/UX design", "Marketing", "Content creation", "Software development", "General project"] as const;
export const status = z.enum(["CONFIRMED", "UNCLEAR", "MISSING"]);
const severity = z.enum(["LOW", "MEDIUM", "HIGH"]);
export const candidate = z.object({
  title: z.string().trim().min(1).max(120),
  description: z.string().trim().min(1).max(1200),
  category: z.enum(categories),
  status,
  importance: severity,
  quote: z.string().max(1200),
  question: z.string().trim().min(1).max(300),
});
export const rawSchema = z.object({
  requirements: z.array(candidate).min(1).max(35),
  conflicts: z.array(z.object({
    first: z.number().int().nonnegative(), second: z.number().int().nonnegative(),
    explanation: z.string().min(1).max(350), severity,
  })).max(15),
});
export type Raw = z.infer<typeof rawSchema>;

type AnswerType = "TEXT" | "LONG_TEXT" | "NUMBER" | "DATE" | "BOOLEAN" | "CHOICE";
export type Evidence = { source: "ORIGINAL_REQUEST" | "CLARIFICATION" | "USER_ADDED"; text: string; startIndex?: number; endIndex?: number; answerId?: string };
export type Requirement = Omit<z.infer<typeof candidate>, "quote" | "question"> & { id: string; reviewed: boolean; evidence: Evidence[] };
export type Issue = { id: string; requirementIds: string[]; explanation: string; severity: z.infer<typeof severity>; resolved: boolean };
type Question = { id: string; requirementId: string; question: string; reason: string; priority: z.infer<typeof severity>; answerType: AnswerType; options?: string[]; status: "PENDING" | "ANSWERED" | "SKIPPED"; answers: { id: string; answer: string; createdAt: string }[] };
export type Sections = Record<string, string>;
export type AnalysisState = {
  requirements: Requirement[];
  ambiguities: (Issue & { phrase: string })[];
  contradictions: Issue[];
  questions: Question[];
  risks: (Issue & { title: string; mitigation: string })[];
  mode: "AI";
  exclusions: Partial<Record<Category, string>>;
  edits: Sections;
};

export const refinement = z.object({
  version: z.number().int().positive(),
  answers: z.array(z.object({ questionId: z.uuid(), action: z.enum(["answer", "skip", "reopen"]), answer: z.string().trim().max(1200).optional() })).max(60).default([]),
  edits: z.array(z.object({
    id: z.uuid().optional(), title: candidate.shape.title, description: candidate.shape.description,
    category: candidate.shape.category, status, scope: z.enum(["clarification", "expansion"]).default("clarification"),
  })).max(40).default([]),
  remove: z.array(z.uuid()).max(40).default([]),
  resolve: z.array(z.uuid()).max(40).default([]),
  exclusions: z.partialRecord(z.enum(categories), z.string().trim().max(250)).optional(),
  sections: z.record(z.string().max(80), z.string().trim().max(4000)).optional(),
  approve: z.boolean().default(false),
});
export type Refinement = z.infer<typeof refinement>;

export type Readiness = {
  overall: number;
  categoryScores: { category: Category; weight: number; completeness: number; applicable: boolean }[];
  contradictionPenalty: number;
  methodologyVersion: string;
};
