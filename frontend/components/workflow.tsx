"use client";
import { Icon } from "./icons";
import { Guide, Practice } from "./guide";
import { useEffect, useState } from "react";
import type {
  AnalysisState,
  ChangeItem,
  Sections,
} from "@briefready/contracts";
import { api } from "../lib/api";
import { BriefText } from "./review";
import Tasks from "./tasks";

type Note = {
  id: string;
  author: string;
  kind: string;
  target: string;
  content: string;
  resolution: string;
  createdAt: string;
};
type Member = {
  name: string;
  id: string;
  email: string;
  expires: string;
  revoked: string;
  joined: string;
  assignments: {
    id: string;
    decision: string;
    decidedAt: string;
    comment: string;
    analysis: { version: number };
    notes: Note[];
  }[];
};
type Props = {
  judge: boolean;
  id: string;
  version: number;
  approved: boolean;
  created: string;
  score: number;
  state: AnalysisState;
  refresh: () => Promise<void>;
};
export type Run = (fn: () => Promise<void>, success?: string) => void;
const date = (s: string) => new Date(s).toLocaleString();
export default function Workflow({
  judge,
  id,
  version,
  approved,
  created,
  state,
  refresh,
  score,
}: Props) {
  const [tab, show] = useState(""),
    [members, set] = useState<Member[]>([]),
    [link, url] = useState(""),
    [message, notice] = useState(""),
    [busy, wait] = useState(false);
  const [loadedAt] = useState(Date.now);
  const path = "projects/" + id + "/";
  const clients = <T,>(op: string, data: object = {}) =>
    api<T>(path + "clients/" + op, "POST", data);
  const reload = async () => set(await clients<Member[]>("list"));
  const run: Run = async (fn, success = "") => {
    wait(true);
    notice("");
    try {
      await fn();
      notice(success);
    } catch (e) {
      notice((e as Error).message);
    } finally {
      wait(false);
    }
  };
  useEffect(() => {
    const hash = location.hash.slice(1);
    if (["clients", "scope", "github"].includes(hash))
      queueMicrotask(() => show(hash));
    api<Member[]>("projects/" + id + "/clients/list", "POST", {})
      .then(set)
      .catch((e) => notice(e.message));
  }, [id]);
  const signed = members
    .flatMap((m) => m.assignments)
    .find((a) => a.analysis.version === version && a.decision === "APPROVED");
  const ready = approved || !!signed;
  const mutation = (op: string, data: object) =>
    run(async () => {
      await clients(op, data);
      await reload();
    }, "Saved.");
  const openPanel = (next: string) => {
    show(next);
    document.getElementById("workspace-tools")?.scrollIntoView({block:"start"});
    history.replaceState(
      null,
      "",
      location.pathname + location.search + (next ? "#" + next : ""),
    );
    run(reload);
  };
  return (
    <div className="workflow" id="workspace-tools">
      {judge && <Guide tab={tab} open={openPanel} busy={busy} ready={ready} />}
      <div className="tabs">
        <button
          disabled={busy}
          aria-pressed={!tab}
          className={tab ? "secondary" : ""}
          onClick={() => openPanel("")}
        >
          <Icon name="projects" />
          Brief overview
        </button>
        {Object.entries({
          clients: "Client review",
          scope: "Scope changes",
          github: "GitHub tasks",
        }).map(([key, label]) => (
          <button
            key={key}
            disabled={busy}
            className={key === tab ? "" : "secondary"}
            aria-pressed={tab === key}
            onClick={() => openPanel(tab === key ? "" : key)}
          >
            <Icon name={key} />
            {label}
          </button>
        ))}
        <a href="#history">
          <Icon name="history" />
          History
        </a>
      </div>
      <p className="notice">
        Version {version} · {approved ? "Owner approved" : "Owner draft"} ·{" "}
        {signed
          ? "Client approved " + date(signed.decidedAt)
          : "No client sign-off"}{" "}
        <button
          className="secondary"
          disabled={busy}
          onClick={() =>
            run(async () => {
              await refresh();
              await reload();
            })
          }
        >
          <Icon name="refresh" />
          Refresh decisions
        </button>
      </p>
      {(busy || message) && (
        <p className="notice" role="status">
          {busy ? "Working…" : message}
        </p>
      )}
      {tab && (
        <fieldset disabled={busy} className="card" id={tab}>
          {tab === "clients" ? (
            <>
              {judge && <Practice />}
              <h2>Invite a client to v{version}</h2>
              <p>
                Send the link privately. The recipient must sign in with the
                matching Google email. For a demo, open it in another browser
                profile.
              </p>
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  const data = Object.fromEntries(
                    new FormData(e.currentTarget),
                  );
                  run(async () => {
                    const res = await clients<{ token: string }>("invite", {
                      ...data,
                      version,
                      hours: Number(data.hours),
                    });
                    url(location.origin + "/reviews#" + res.token);
                    await reload();
                  }, "Invitation ready. Copy it now.");
                }}
              >
                <div className="grid three">
                  <label>
                    Client name
                    <input name="name" required />
                  </label>
                  <label>
                    Google email
                    <input type="email" name="email" required />
                  </label>
                  <label>
                    Expires in hours
                    <input
                      type="number"
                      name="hours"
                      min="1"
                      max="720"
                      defaultValue="72"
                      required
                    />
                  </label>
                </div>
                <button>Create invitation</button>
              </form>
              {link && (
                <>
                  <label>
                    Private link
                    <input readOnly value={link} />
                  </label>
                  <button
                    onClick={() =>
                      run(() => navigator.clipboard.writeText(link), "Copied.")
                    }
                  >
                    Copy link
                  </button>
                </>
              )}
              <h3>Access and approval history</h3>
              {!members.length && <p>No invitations yet.</p>}
              {members.map((m) => (
                <article key={m.id} className="divider">
                  <strong>
                    {m.name} · {m.email}
                  </strong>
                  <p>
                    {m.revoked
                      ? "Revoked"
                      : m.joined
                        ? "Active since " + date(m.joined)
                        : Date.parse(m.expires) < loadedAt
                          ? "Expired"
                          : "Pending until " + date(m.expires)}
                  </p>
                  {!m.revoked && (
                    <div className="actions">
                      {m.joined &&
                        !m.assignments.some(
                          (a) => a.analysis.version === version,
                        ) && (
                          <button
                            onClick={() =>
                              mutation("assign", { id: m.id, version })
                            }
                          >
                            Request review of v{version}
                          </button>
                        )}
                      <button
                        className="secondary danger"
                        onClick={() => {
                          if (
                            confirm("Revoke invitation and all review access?")
                          ) {
                            url("");
                            mutation("revoke", { id: m.id });
                          }
                        }}
                      >
                        Revoke access
                      </button>
                    </div>
                  )}
                  {m.assignments.map((a) => {
                    const ids = a.notes
                      .filter(
                        (n) =>
                          n.kind === "ANSWER" &&
                          !n.resolution &&
                          state.questions.some(
                            (q) => q.id === n.target && q.status === "PENDING",
                          ),
                      )
                      .map((n) => n.id);
                    return (
                      <div key={a.analysis.version}>
                        <p>
                          v{a.analysis.version} ·{" "}
                          {a.decision
                            ? a.decision + " · " + date(a.decidedAt)
                            : a.analysis.version === version
                              ? "Awaiting review"
                              : "Superseded"}{" "}
                          {a.comment}
                        </p>
                        {!m.revoked && ids.length > 1 && ids.length <= 60 && (
                          <button
                            onClick={() => {
                              if (
                                confirm(
                                  `Apply ${ids.length} client answers from v${a.analysis.version} to one new draft (v${version + 1})?`,
                                )
                              )
                                run(async () => {
                                  await clients("incorporate-all", {
                                    id: a.id,
                                    ids,
                                    version,
                                  });
                                  await reload();
                                  await refresh();
                                });
                            }}
                          >
                            Incorporate all answers ({ids.length})
                          </button>
                        )}
                        {a.notes.map((n) => (
                          <blockquote key={n.id}>
                            <small>
                              {date(n.createdAt)} · {n.kind} ·{" "}
                              {state.questions.find((q) => q.id === n.target)
                                ?.question ??
                                state.requirements.find(
                                  (r) => r.id === n.target,
                                )?.title ??
                                "Historical item"}
                            </small>
                            <p>{n.content}</p>
                            {n.resolution || (
                              <div className="actions">
                                <button
                                  className="secondary"
                                  onClick={() =>
                                    mutation("resolve", { id: n.id })
                                  }
                                >
                                  Resolve
                                </button>
                                <button
                                  onClick={() => {
                                    const wording =
                                      n.kind === "ANSWER"
                                        ? n.content
                                        : prompt(
                                            "Review the replacement wording for the requirement",
                                            n.content,
                                          );
                                    if (
                                      wording &&
                                      confirm(
                                        "Create a new draft version with this wording?",
                                      )
                                    )
                                      run(async () => {
                                        await clients("incorporate", {
                                          id: n.id,
                                          version,
                                          wording,
                                        });
                                        await refresh();
                                      });
                                  }}
                                >
                                  Incorporate in new draft
                                </button>
                              </div>
                            )}
                          </blockquote>
                        ))}
                      </div>
                    );
                  })}
                </article>
              ))}
            </>
          ) : (
            <>
              <p>
                v{version} · {state.requirements.length} requirements · {score}
                /100 readiness ·{" "}
                {ready
                  ? "Approved " + date(approved ? created : signed!.decidedAt)
                  : "Approve this version first or request client sign-off."}
              </p>
              {tab === "scope" ? (
                <Scope
                  path={path}
                  version={version}
                  ready={ready}
                  run={run}
                  refresh={refresh}
                />
              ) : (
                <Tasks path={path} version={version} ready={ready} run={run} />
              )}
            </>
          )}
        </fieldset>
      )}
    </div>
  );
}
type Proposal = {
  id: string;
  revision: number;
  items: ChangeItem[];
  message: string;
  baseline: { version: number };
  result: { version: number } | null;
  createdAt: string;
  decisions: { item: string; at: string; value: string; actor: string }[];
};
function Scope({
  path,
  version,
  ready,
  run,
  refresh,
}: {
  path: string;
  version: number;
  ready: boolean;
  run: Run;
  refresh: Props["refresh"];
}) {
  const [rows, set] = useState<Proposal[]>([]),
    [error, fail] = useState("Loading history…"),
    [filter, change] = useState(["", "", ""]),
    [preview, view] = useState<{
      sections: Sections;
      score: number;
      id: string;
    } | null>(null);
  const call = <T,>(op: string, data: object) =>
    api<T>(path + "scope/" + op, "POST", data);
  const reload = async () => {
    set(await call<Proposal[]>("history", {}));
    view(null);
  };
  useEffect(() => {
    api<Proposal[]>(path + "scope/history", "POST", {})
      .then((r) => {
        set(r);
        fail("");
      })
      .catch((e) => fail(e.message));
  }, [path]);
  return (
    <>
      <h2>Scope changes</h2>
      <p>
        Compare with the latest approved version. Impact estimates are advisory.
      </p>
      {ready && (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            const message = new FormData(e.currentTarget).get("message");
            run(async () => {
              await call("analyze", { message, version });
              await reload();
            }, "Comparison saved.");
          }}
        >
          <label>
            New client message
            <textarea
              required
              minLength={5}
              maxLength={6000}
              rows={4}
              name="message"
              placeholder="Add QR attendance tracking. Keep the current deadline."
            />
          </label>
          <div className="actions">
            <button
              type="button"
              className="secondary"
              onClick={(e) => {
                const field =
                  e.currentTarget.form?.elements.namedItem("message");
                if (
                  field instanceof HTMLTextAreaElement &&
                  (!field.value.trim() ||
                    confirm("Replace the current message with the example?"))
                ) {
                  field.value =
                    "Add QR code attendance tracking, automated email reminders before events and a waiting list for full events. Remove CSV export. Keep the original deadline unchanged.";
                  field.focus();
                }
              }}
            >
              <Icon name="spark" />
              Try example
            </button>
            <button>
              <Icon name="scope" />
              Compare against v{version}
            </button>
          </div>
          <small>
            Comparison uses AI. Review each suggestion before applying changes.
          </small>
        </form>
      )}
      <h3>Change history</h3>
      {error || (!rows.length && <p>No change requests yet.</p>)}
      {rows.map((row, index) => {
        const items = row.items,
          material = items.filter((c) => c.kind !== "UNCHANGED");
        const data = { id: row.id, revision: row.revision },
          active = !row.result && version === row.baseline.version;
        const levels = (c: ChangeItem): string[] =>
          Object.values(c.impact).map((i) => i.level);
        return (
          <details key={row.id} open={index === 0}>
            <summary>
              v{row.baseline.version} · {date(row.createdAt)} ·{" "}
              {row.result
                ? "Applied to v" + row.result.version
                : active
                  ? "Review decisions"
                  : "Superseded"}
            </summary>
            <blockquote>{row.message}</blockquote>
            <p>
              {material.length} changes ·{" "}
              {["ADDED", "MODIFIED", "REMOVED", "CONFLICTING"]
                .map(
                  (k) =>
                    items.filter(
                      (c) =>
                        c.kind === k &&
                        (k !== "CONFLICTING" ||
                          !c.choice ||
                          c.choice === "DEFER"),
                    ).length +
                    " " +
                    k.toLowerCase(),
                )
                .join(" · ")}{" "}
              · {material.filter((c) => levels(c).includes("HIGH")).length} high
              impact · {material.filter((c) => !c.choice).length} pending
            </p>
            {!active && <a href="#history">Compare versions in history</a>}
            {material.some((c) => c.choice === "DEFER") && !active && (
              <p>
                To reconsider deferred items, paste their evidence into a new
                comparison after approving the latest version.
              </p>
            )}
            <div className="grid three">
              {[
                [
                  "Category",
                  "ADDED",
                  "MODIFIED",
                  "REMOVED",
                  "CONFLICTING",
                  "UNCHANGED",
                ],
                ["Impact", "HIGH", "MEDIUM", "LOW", "UNKNOWN"],
                ["Decision", "PENDING", "ACCEPT", "DEFER", "REJECT"],
              ].map(([label, ...opts], i) => (
                <label key={label}>
                  {label}
                  <select
                    value={filter[i]}
                    onChange={(e) =>
                      change(
                        filter.map((v, j) => (j === i ? e.target.value : v)),
                      )
                    }
                  >
                    <option value="">All</option>
                    {opts.map((o) => (
                      <option key={o}>{o}</option>
                    ))}
                  </select>
                </label>
              ))}
            </div>
            {items
              .filter(
                (c) =>
                  (!filter[0] || filter[0] === c.kind) &&
                  (!filter[1] || levels(c).includes(filter[1])) &&
                  (!filter[2] || filter[2] === (c.choice ?? "PENDING")),
              )
              .map((c) => (
                <article key={c.id} className={"change " + c.kind}>
                  <h3>
                    {c.kind} · {c.title}
                  </h3>
                  <div className="grid two">
                    <p>
                      <b>Before</b>
                      <br />
                      {c.before || "New requirement"}
                    </p>
                    <p>
                      <b>Proposed</b>
                      <br />
                      {c.proposed || "Remove requirement"}
                    </p>
                  </div>
                  <blockquote>{c.quote}</blockquote>
                  <p>{c.explanation}</p>
                  <p>
                    Dependencies ·{" "}
                    {c.dependencies.join(", ") || "None identified"}
                    <br />
                    Questions · {c.questions.join(" / ") || "None"}
                  </p>
                  <details>
                    <summary>
                      Impact · {[...new Set(levels(c))].join(", ")}
                    </summary>
                    {Object.entries(c.impact).map(([k, v]) => (
                      <p key={k}>
                        <b>
                          {k} · {v.level}
                        </b>{" "}
                        {v.reason}
                      </p>
                    ))}
                  </details>
                  {row.decisions
                    .filter((d) => d.item === c.id)
                    .map((d) => (
                      <small key={d.at}>
                        Owner · {d.value} · {date(d.at)}
                        <br />
                      </small>
                    ))}
                  {active && c.kind !== "UNCHANGED" && (
                    <div className="actions">
                      {["ACCEPT", "DEFER", "REJECT"].map((value) => (
                        <button
                          key={value}
                          className={c.choice === value ? "" : "secondary"}
                          onClick={() =>
                            run(async () => {
                              await call("decide", {
                                ...data,
                                item: c.id,
                                value,
                              });
                              await reload();
                            })
                          }
                        >
                          {value}
                        </button>
                      ))}
                    </div>
                  )}
                </article>
              ))}
            {active && items.some((c) => c.choice === "ACCEPT") && (
              <button
                onClick={() =>
                  run(async () =>
                    view({
                      ...(await call<{ sections: Sections; score: number }>(
                        "preview",
                        data,
                      )),
                      id: row.id,
                    }),
                  )
                }
              >
                Preview accepted changes
              </button>
            )}
            {preview?.id === row.id && (
              <>
                <h3>Draft preview · {preview.score}/100</h3>
                <BriefText sections={preview.sections} />
                <button
                  onClick={() => {
                    if (
                      confirm(
                        "Apply accepted changes only? This closes the request and creates an unapproved draft.",
                      )
                    )
                      run(async () => {
                        await call("apply", { ...data, confirm: true });
                        await refresh();
                      });
                  }}
                >
                  Create revised brief
                </button>
              </>
            )}
          </details>
        );
      })}
    </>
  );
}
