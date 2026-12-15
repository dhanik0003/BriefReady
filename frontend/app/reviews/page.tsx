"use client";
import Link from "next/link";
import { useEffect, useState } from "react";
import { api } from "../../lib/api";
import type { AnalysisState, Sections } from "@briefready/contracts";
import { BriefText } from "../../components/review";
type Review = {
  id: string;
  decision: string | null;
  comment: string;
  decidedAt: string;
  access: { name: string };
  analysis: {
    version: number;
    snapshot: AnalysisState;
    brief: { sections: Sections };
    project: { title: string; version: number };
  };
  notes: {
    id: string;
    content: string;
    target: string;
    kind: string;
    resolution: string | null;
  }[];
};
export default function Inbox() {
  const [rows, set] = useState<Review[]>([]),
    [token, invite] = useState(""),
    [message, notice] = useState("Loading reviews…"),
    [busy, wait] = useState(false);
  useEffect(() => {
    const value = location.hash.slice(1);
    if (value) {
      sessionStorage.setItem("invite", value);
      history.replaceState(null, "", "/reviews");
    }
    const saved = sessionStorage.getItem("invite");
    api<Review[]>("reviews")
      .then((r) => {
        invite(saved ?? "");
        set(r);
        notice(r.length ? "" : "No reviews assigned yet.");
      })
      .catch((e) => notice(e.message));
  }, []);
  async function send(op: string, data: object) {
    wait(true);
    try {
      await api("reviews/" + op, "POST", data);
      if (op === "accept") {
        sessionStorage.removeItem("invite");
        invite("");
      }
      set(await api<Review[]>("reviews"));
      notice("Saved.");
    } catch (e) {
      notice((e as Error).message);
    } finally {
      wait(false);
    }
  }
  return (
    <section className="workspace workflow">
      <Link href="/projects">← My projects</Link>
      <h1>Client reviews</h1>
      <p role="status">{message}</p>
      {token && (
        <button disabled={busy} onClick={() => void send("accept", { token })}>
          Accept invitation
        </button>
      )}
      {(token || !rows.length) && <p className="notice">
        {token ? "Accept to open the brief. If you need to switch accounts, " : "Open the full private link from the project owner in this tab, then "}
        <a href="/sign-in?review=1">sign in with the invited Google email</a>.
      </p>}
      {rows.some(r=>!r.decision && r.analysis.version===r.analysis.project.version) && <p className="notice">Read the brief, answer open questions and leave feedback. Record your decision last. It closes feedback for that version.</p>}
      <fieldset disabled={busy}>
        {rows.map(
          ({
            id,
            analysis: a,
            decision,
            comment,
            decidedAt,
            notes,
            access,
          }) => {
            const current = a.version === a.project.version && !decision;
            const questions = a.snapshot.questions.filter(
              (q) =>
                q.status === "PENDING" &&
                !notes.some((n) => n.kind === "ANSWER" && n.target === q.id),
            );
            return (
              <article className="card section" key={id}>
                <h2>
                  {a.project.title} · v{a.version}
                </h2>
                <p>
                  {access.name} ·{" "}
                  {decision
                    ? decision + " · " + new Date(decidedAt).toLocaleString()
                    : current
                      ? "Awaiting your review"
                      : "Superseded"}{" "}
                  {comment}
                </p>
                <p>
                  {questions.length} open questions ·{" "}
                  {
                    notes.filter(
                      (n) =>
                        !n.resolution && ["CHANGE", "OBJECT"].includes(n.kind),
                    ).length
                  }{" "}
                  open requests
                </p>
                <details>
                  <summary>Read full brief</summary>
                  <BriefText sections={a.brief.sections} />
                </details>
                {current &&
                  questions.map((q) => (
                    <form
                      key={q.id}
                      onSubmit={(e) => {
                        e.preventDefault();
                        void send("feedback", {
                          id,
                          kind: "ANSWER",
                          target: q.id,
                          content: new FormData(e.currentTarget).get("answer"),
                        });
                      }}
                    >
                      <label>
                        {q.question}
                        <input name="answer" required maxLength={1200} />
                      </label>
                      <button>Submit answer</button>
                    </form>
                  ))}
                <h3>Requirements and evidence</h3>
                {a.snapshot.requirements.map((r) => (
                  <details key={r.id}>
                    <summary>
                      {r.title} · {r.status}
                    </summary>
                    <p>{r.description}</p>
                    {r.evidence.map((v, i) => (
                      <blockquote key={i}>
                        {v.source} · {v.text}
                      </blockquote>
                    ))}
                    {current && (
                      <form
                        onSubmit={(e) => {
                          e.preventDefault();
                          void send("feedback", {
                            id,
                            target: r.id,
                            ...Object.fromEntries(
                              new FormData(e.currentTarget),
                            ),
                          });
                          e.currentTarget.reset();
                        }}
                      >
                        <label>
                          Response
                          <select name="kind">
                            <option>COMMENT</option>
                            <option>ACCEPT</option>
                            <option>OBJECT</option>
                            <option>CHANGE</option>
                          </select>
                        </label>
                        <label>
                          Feedback
                          <input required name="content" maxLength={1200} />
                        </label>
                        <button>Send feedback</button>
                      </form>
                    )}
                  </details>
                ))}
                {notes.map((n) => (
                  <p key={n.id}>
                    {n.kind} · {n.content} · {n.resolution ?? "Awaiting owner"}
                  </p>
                ))}
                {current && (
                  <form
                    onSubmit={(e) => {
                      e.preventDefault();
                      if (
                        confirm(
                          "Record this decision for version " + a.version + "?",
                        )
                      )
                        void send("sign", {
                          id,
                          ...Object.fromEntries(new FormData(e.currentTarget)),
                        });
                    }}
                  >
                    <label>
                      Decision for version {a.version}
                      <select name="decision" required defaultValue="">
                        <option value="">Choose a decision</option>
                        <option>APPROVED</option>
                        <option>CHANGES_REQUESTED</option>
                        <option>REJECTED</option>
                      </select>
                    </label>
                    <label>
                      Optional comment
                      <input name="comment" maxLength={1200} />
                    </label>
                    <button>Record decision</button>
                  </form>
                )}
              </article>
            );
          },
        )}
      </fieldset>
    </section>
  );
}
