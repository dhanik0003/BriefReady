import { randomUUID } from "node:crypto";
import { database } from "./db";
import { saveVersion } from "./projects";
import { normalizeAnalysis } from "./analysis";
import { AppError } from "./analysis";
import { sessionsConfigured, startSession } from "./sessions";

export function isJudge(email?: string | null) {
  return Boolean(email?.endsWith("@briefready.invalid"));
}

export function judgeConfigured() {
  return sessionsConfigured() && process.env.JUDGE_DEMO_ENABLED === "true";
}

export async function judgeSignIn() {
  if (!judgeConfigured()) throw new AppError(404, "Judge demo is unavailable.");
  return database().$transaction(
    async (tx) => {
      const user = await tx.user.create({
        data: {
          email: `judge-${randomUUID()}@briefready.invalid`,
          name: "Hackathon Judge",
        },
      });
      const project = await tx.project.create({
        data: {
          ownerId: user.id,
          category: "Web development",
          title: "Sample · Campus event registration",
          originalRequest:
            "Build a campus event website where students can browse events and register. Organizers need a dashboard to cap attendance and export a CSV of registrants. Registration must work without an account, but only registered student accounts should be allowed to sign up. We want it fast and ready before the next semester.",
          activities: { create: { action: "Created project" } },
        },
      });
      const sample = normalizeAnalysis(project.originalRequest, {
        requirements: [
          "students can browse events and register",
          "cap attendance",
          "export a CSV of registrants",
          "Registration must work without an account, but only registered student accounts should be allowed to sign up.",
        ].map((quote, i) => ({
          title: [
            "Browse events",
            "Attendance limit",
            "CSV export",
            "Registration eligibility",
          ][i],
          description: quote,
          quote,
          category: "Functional",
          importance: "HIGH",
          status: i === 3 ? "UNCLEAR" : "CONFIRMED",
          question:
            "Can anyone browse events while only signed-in students can register?",
        })),
        conflicts: [],
      });
      await saveVersion(
        tx,
        project,
        sample,
        true,
        "Sample owner-approved baseline for judge review",
      );
      return startSession(tx, user.id, `/projects/${project.id}`);
    },
    { timeout: 15000 },
  );
}
