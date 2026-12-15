import { z } from "zod";

export const weights = {
  Objective: 10,
  Audience: 5,
  Deliverables: 15,
  Functional: 15,
  "Non-functional": 10,
  Timeline: 10,
  Budget: 10,
  Technical: 5,
  Responsibilities: 10,
  Acceptance: 10,
};
export type Category = keyof typeof weights;
export const categories = Object.keys(weights) as [Category, ...Category[]];
export const projectCategories = [
  "Web development",
  "Mobile application",
  "UI/UX design",
  "Marketing",
  "Content creation",
  "Software development",
  "General project",
] as const;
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
  conflicts: z
    .array(
      z.object({
        first: z.number().int().nonnegative(),
        second: z.number().int().nonnegative(),
        explanation: z.string().min(1).max(350),
        severity,
      }),
    )
    .max(15),
});
export type Raw = z.infer<typeof rawSchema>;

type AnswerType =
  "TEXT" | "LONG_TEXT" | "NUMBER" | "DATE" | "BOOLEAN" | "CHOICE";
export type Evidence = {
  source:
    | "ORIGINAL_REQUEST"
    | "CLARIFICATION"
    | "USER_ADDED"
    | "CLIENT"
    | "CHANGE_REQUEST";
  text: string;
  startIndex?: number;
  endIndex?: number;
  answerId?: string;
};
export type Requirement = Omit<
  z.infer<typeof candidate>,
  "quote" | "question"
> & { id: string; reviewed: boolean; evidence: Evidence[] };
export type Issue = {
  id: string;
  requirementIds: string[];
  explanation: string;
  severity: z.infer<typeof severity>;
  resolved: boolean;
};
type Question = {
  id: string;
  requirementId: string;
  question: string;
  reason: string;
  priority: z.infer<typeof severity>;
  answerType: AnswerType;
  options?: string[];
  status: "PENDING" | "ANSWERED" | "SKIPPED";
  answers: { id: string; answer: string; createdAt: string }[];
};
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
  answers: z
    .array(
      z.object({
        questionId: z.uuid(),
        action: z.enum(["answer", "skip", "reopen"]),
        answer: z.string().trim().max(1200).optional(),
      }),
    )
    .max(60)
    .default([]),
  edits: z
    .array(
      z.object({
        id: z.uuid().optional(),
        title: candidate.shape.title,
        description: candidate.shape.description,
        category: candidate.shape.category,
        status,
        scope: z.enum(["clarification", "expansion"]).default("clarification"),
      }),
    )
    .max(40)
    .default([]),
  remove: z.array(z.uuid()).max(40).default([]),
  resolve: z.array(z.uuid()).max(40).default([]),
  exclusions: z
    .partialRecord(z.enum(categories), z.string().trim().max(250))
    .optional(),
  sections: z
    .record(z.string().max(80), z.string().trim().max(4000))
    .optional(),
  approve: z.boolean().default(false),
});
export type Refinement = z.infer<typeof refinement>;

export type Readiness = {
  overall: number;
  categoryScores: {
    category: Category;
    weight: number;
    completeness: number;
    applicable: boolean;
  }[];
  contradictionPenalty: number;
  methodologyVersion: string;
};

const short = z.string().trim().min(1).max(500);
const note = z.string().trim().min(1).max(1200);
const id = z.uuid();
export const invitation = z.object({
  name: short,
  email: z.email().toLowerCase(),
  hours: z.number().int().min(1).max(720),
  version: z.number().int().positive(),
});
export const feedback = z.object({
  kind: z.enum(["ANSWER", "COMMENT", "ACCEPT", "OBJECT", "CHANGE"]),
  content: note,
  target: id,
});
export const signoff = z.object({
  decision: z.enum(["APPROVED", "REJECTED", "CHANGES_REQUESTED"]),
  comment: z.string().trim().max(1200),
});
export const change = z.object({
  kind: z.enum(["ADDED", "MODIFIED", "REMOVED", "CONFLICTING", "UNCHANGED"]),
  key: id.nullable(),
  title: candidate.shape.title,
  category: candidate.shape.category,
  proposed: z.string().trim().max(1200),
  quote: note,
  explanation: short,
  dependencies: z.array(short).max(10),
  questions: z.array(short).max(10),
});
export const factors = [
  "effort",
  "complexity",
  "schedule",
  "budget",
  "dependencies",
  "security",
] as const;
export const impact = z.record(
  z.enum(factors),
  z.object({
    level: z.enum(["HIGH", "MEDIUM", "LOW", "UNKNOWN"]),
    reason: short,
  }),
);
export const decision = z.object({
  item: id,
  value: z.enum(["ACCEPT", "DEFER", "REJECT"]),
});
export type ChangeItem = z.infer<typeof change> & {
  id: string;
  before: string;
  impact: z.infer<typeof impact>;
  choice?: z.infer<typeof decision>["value"];
};
export const draft = z.object({
  key: id,
  title: z.string().trim().min(1).max(200),
  description: note,
  criteria: note,
  dependencies: z.string().trim().max(1200).default(""),
  labels: z.array(z.string().max(50)).max(10),
});
export type Draft = z.infer<typeof draft>;
