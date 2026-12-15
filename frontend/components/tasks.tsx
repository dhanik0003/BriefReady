"use client";
import {Icon} from "./icons";
import { useEffect, useState } from "react";
import type { Draft } from "@briefready/contracts";
import type { Run } from "./workflow";
import { api } from "../lib/api";

type Repo = { name: string; id: string; enabled: boolean };
type Status = {
  login: string | null;
  install: string;
  repo: string | null;
  history: {
    id: string;
    key: string;
    repoId: string;
    repo: string;
    status: string;
    url: string;
    number: number;
    updatedAt: string;
    reason: string;
    requirement: {
      title: string;
      description: string;
      analysis: { version: number };
    };
  }[];
};

export default function Tasks({
  path,
  version,
  ready,
  run,
}: {
  path: string;
  version: number;
  ready: boolean;
  run: Run;
}) {
  const [info, set] = useState<Status>(),
    [repos, list] = useState<Repo[]>([]),
    [search, query] = useState(""),
    [labels, options] = useState<string[]>([]),
    [original, source] = useState<Draft[]>([]),
    [drafts, edit] = useState<Draft[]>([]),
    [keys, select] = useState<string[]>([]),
    [message, notice] = useState("Loading GitHub tasks…");
  const call = <T,>(op: string, data: object = {}) =>
    api<T>(path + "github/" + op, "POST", data);
  const repo = repos.find((r) => r.id === info?.repo);
  useEffect(() => {
    let active = true;
    const load = async () => {
      const request = <T,>(op: string, data: object = {}) =>
        api<T>(path + "github/" + op, "POST", data);
      const status = await request<Status>("status");
      if (!active) return;
      set(status);
      notice("");
      if (ready) {
        const rows = await request<Draft[]>("drafts", { version });
        if (active) {
          edit(rows);
          source(rows);
        }
      }
      if (status.login) {
        const all = await request<Repo[]>("repos");
        if (active) list(all);
      }
    };
    load().catch((e) => notice(e.message));
    return () => {
      active = false;
    };
  }, [path, version, ready]);
  const selected = drafts.filter((d) => keys.includes(d.key));
  const previous = (d: Draft) =>
    info?.history.find((h) => h.key === d.key && h.repoId === repo?.id);
  const selectable = original.filter(
    (d) => previous(d)?.status !== "PUBLISHED",
  );
  function update(key: string, fields: Partial<Draft>) {
    edit(drafts.map((d) => (d.key === key ? { ...d, ...fields } : d)));
  }
  return (
    <>
      <h2>GitHub tasks</h2>
      <p role="status">{message}</p>
      {info && (
        <>
          {!info.login ? (
            <>
              <p>
                Preview tasks without connecting. Publishing requires GitHub
                authorization. On shared or judge accounts, disconnect before
                signing out.
              </p>
              {info.install ? (
                <div className="actions">
                  <a href={info.install} target="_blank" rel="noreferrer">
                    Install GitHub App on selected repositories
                  </a>
                  <button
                    onClick={() => {
                      if (
                        confirm(
                          "Connect this workspace to your GitHub account?",
                        )
                      )
                        run(async () =>
                          location.assign(
                            (await call<{ url: string }>("connect")).url,
                          ),
                        );
                    }}
                  >
                    <Icon name="github"/>Connect GitHub
                  </button>
                </div>
              ) : (
                <p>
                  GitHub App credentials are missing on the backend. Publishing
                  is unavailable.
                </p>
              )}
            </>
          ) : (
            <>
              <div className="actions">
                Connected as {info.login}
                <button
                  className="secondary"
                  onClick={() =>
                    run(async () => {
                      await call("disconnect");
                      set(await call<Status>("status"));
                      list([]);
                      select([]);
                    })
                  }
                >
                  <Icon name="github"/>Disconnect GitHub
                </button>
                <a href={info.install} target="_blank" rel="noreferrer">
                  Manage installation
                </a>
              </div>
              <label>
                Search repositories
                <input value={search} onChange={(e) => query(e.target.value)} />
              </label>
              <label>
                Repository
                <select
                  value={repo?.id ?? ""}
                  onChange={(e) => {
                    const repoId = e.target.value;
                    run(async () => {
                      options(
                        (await call<{ labels: string[] }>("bind", { repoId }))
                          .labels,
                      );
                      set({ ...info, repo: repoId });
                      select([]);
                      edit(original);
                    });
                  }}
                >
                  <option value="" disabled>
                    Select repository
                  </option>
                  {repos
                    .filter(
                      (r) =>
                        r.id === repo?.id ||
                        r.name.toLowerCase().includes(search.toLowerCase()),
                    )
                    .map((r) => (
                      <option key={r.id} value={r.id} disabled={!r.enabled}>
                        {r.name}
                        {!r.enabled
                          ? " · archived, issues disabled or missing write access"
                          : ""}
                      </option>
                    ))}
                </select>
              </label>
              {!repos.length && (
                <p>
                  Install the app, then reopen this tab to refresh repository
                  access.
                </p>
              )}
              {repo && (
                <button
                  className="secondary"
                  onClick={() =>
                    run(async () =>
                      options(
                        (
                          await call<{ labels: string[] }>("bind", {
                            repoId: repo.id,
                          })
                        ).labels,
                      ),
                    )
                  }
                >
                  Load repository labels
                </button>
              )}
            </>
          )}
          {ready && (
            <>
              <h3>Approved requirements · v{version}</h3>
              <p>
                Only confirmed requirements with evidence and no open conflict
                appear here. Select up to five per batch.
              </p>
              {!original.length && <p>No eligible requirements loaded.</p>}
              {!!selectable.length && (
                <button
                  className="secondary"
                  onClick={() =>
                    select(
                      keys.length
                        ? []
                        : selectable.slice(0, 5).map((d) => d.key),
                    )
                  }
                >
                  {keys.length ? "Clear selection" : "Select first batch"}
                </button>
              )}
              {original.map((r, i) => {
                const old = previous(r),
                  d = drafts[i];
                return (
                  <article className="divider" key={r.key}>
                    <label className="checkbox">
                      <input
                        type="checkbox"
                        disabled={
                          old?.status === "PUBLISHED" ||
                          (!keys.includes(r.key) && keys.length >= 5)
                        }
                        checked={keys.includes(r.key)}
                        onChange={(e) =>
                          select(
                            e.target.checked
                              ? [...keys, r.key]
                              : keys.filter((k) => k !== r.key),
                          )
                        }
                      />
                      {r.title} · {old?.status ?? "Not exported"}
                    </label>
                    <p>{r.description}</p>
                    {old?.url && (
                      <a href={old.url}>
                        Issue #{old.number}
                        {old.requirement.description !== r.description ||
                        old.requirement.title !== r.title
                          ? " · Revised requirement, review the linked issue"
                          : ""}
                      </a>
                    )}
                    {keys.includes(r.key) && (
                      <div className="card">
                        <h3>Editable issue draft</h3>
                        <label>
                          Title
                          <input
                            maxLength={200}
                            value={d.title}
                            onChange={(e) =>
                              update(r.key, { title: e.target.value })
                            }
                          />
                        </label>
                        <label>
                          Description
                          <textarea
                            value={d.description}
                            maxLength={1200}
                            onChange={(e) =>
                              update(r.key, { description: e.target.value })
                            }
                          />
                        </label>
                        <label>
                          Acceptance criteria{" "}
                          {r.criteria ? "" : "· Review required"}
                          <textarea
                            maxLength={1200}
                            value={d.criteria}
                            placeholder="Enter criteria supported by the approved brief"
                            onChange={(e) =>
                              update(r.key, { criteria: e.target.value })
                            }
                          />
                        </label>
                        {!!labels.length && (
                          <label>
                            Optional labels
                            <select
                              multiple
                              value={d.labels}
                              onChange={(e) =>
                                update(r.key, {
                                  labels: Array.from(
                                    e.target.selectedOptions,
                                    (o) => o.value,
                                  ),
                                })
                              }
                            >
                              {labels.map((l) => (
                                <option key={l}>{l}</option>
                              ))}
                            </select>
                          </label>
                        )}
                        <p>Objective · {r.description}</p>
                        <label>
                          Dependencies · review technical constraints
                          <textarea
                            value={d.dependencies}
                            maxLength={1200}
                            onChange={(e) =>
                              update(r.key, { dependencies: e.target.value })
                            }
                          />
                        </label>
                        <small>
                          Private source · v{version} · {r.key}
                        </small>
                      </div>
                    )}
                  </article>
                );
              })}
              {!!keys.length && (
                <>
                  <div className="actions">
                    <button
                      className="secondary"
                      onClick={() =>
                        run(async () => {
                          const suggestions = await call<
                            { key: string; title: string }[]
                          >("suggest", { version, keys });
                          edit(
                            drafts.map((d) => ({
                              ...d,
                              title:
                                suggestions.find((s) => s.key === d.key)
                                  ?.title ?? d.title,
                            })),
                          );
                        })
                      }
                    >
                      Suggest titles with AI
                    </button>
                  </div>
                  <p>
                    {keys.length} issue(s) ·{" "}
                    {repo?.name ?? "Connect and select a repository to publish"}
                  </p>
                  {repo && (
                    <button
                      disabled={selected.some(
                        (d) =>
                          !d.criteria.trim() ||
                          !d.description.trim() ||
                          !d.title.trim(),
                      )}
                      onClick={() => {
                        if (
                          confirm(
                            "Publish or reconcile " +
                              keys.length +
                              " issue(s) in " +
                              repo.name +
                              "? Repository readers will see the issue contents.",
                          )
                        )
                          run(async () => {
                            const results = await call<{ status: string }[]>(
                              "publish",
                              {
                                version,
                                confirm: true,
                                repoId: repo.id,
                                drafts: selected,
                              },
                            );
                            notice(
                              results
                                .map(
                                  (result, i) =>
                                    selected[i].title + " · " + result.status,
                                )
                                .join(" / "),
                            );
                            set(await call<Status>("status"));
                            select(
                              selected
                                .filter(
                                  (_, i) => results[i].status !== "PUBLISHED",
                                )
                                .map((d) => d.key),
                            );
                          });
                      }}
                    >
                      Confirm publication
                    </button>
                  )}
                </>
              )}
            </>
          )}
          <h3>Export history</h3>
          {!info.history.length && <p>No published tasks or attempts yet.</p>}
          {info.history.map((h) => (
            <p key={h.id}>
              {h.requirement.title} · v{h.requirement.analysis.version} ·{" "}
              {h.repo} · {new Date(h.updatedAt).toLocaleString()} · {h.status}{" "}
              {h.reason} {h.url && <a href={h.url}>Issue #{h.number}</a>}
            </p>
          ))}
        </>
      )}
    </>
  );
}
