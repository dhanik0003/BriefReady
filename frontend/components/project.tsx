"use client";
import {Icon} from "./icons";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import type { AnalysisState, Readiness, Sections } from "@briefready/contracts";
import { api } from "../lib/api";
import Workflow from "./workflow";
import Review, { BriefText } from "./review";

type Version = { version: number; snapshot: AnalysisState; readiness: Readiness; brief: { title: string; sections: Sections; approved: boolean } };
type Detail = {
  project: { title: string; originalRequest: string; category: string; archived: boolean; version: number };
  analysis: Version | null;
  history: { version: number; createdAt: string; readiness: { overall: number } | null; brief: { approved: boolean } | null }[];
  activity: { id: string; action: string; version: number | null; createdAt: string }[];
  shares: { id: string; expiresAt: string | null; revokedAt: string | null; brief: { analysis: { version: number } } }[];
};

function comparison(previous: AnalysisState, current: AnalysisState) {
  const earlier = new Map(previous.requirements.map(row => [row.id, row]));
  const later = new Map(current.requirements.map(row => [row.id, row]));
  return [
    ...previous.requirements.filter(row => !later.has(row.id)).map(row => ({ id: row.id, title: row.title, change: "Removed", status: row.status })),
    ...current.requirements.flatMap(row => {
      const old = earlier.get(row.id);
      if (!old) return [{ id: row.id, title: row.title, change: "Added", status: row.status }];
      if (old.title === row.title && old.description === row.description && old.category === row.category && old.status === row.status) return [];
      return [{ id: row.id, title: row.title, change: "Modified", status: old.status === row.status ? row.status : `${old.status} → ${row.status}` }];
    }),
  ];
}

export default function Project({ id, judge }: { id: string; judge:boolean }) {
  const router = useRouter();
  const path = `projects/${id}`;
  const [detail, setDetail] = useState<Detail | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [selected, setSelected] = useState<Version | null>(null);
  const [baseline, setBaseline] = useState<Version | null>(null);
  const [shareUrl, setShareUrl] = useState("");
  const refresh = () => api<Detail>(path).then(setDetail);

  useEffect(() => {
    let active = true;
    api<Detail>(`projects/${id}`).then(data => { if (active) {
      setDetail(data);
      const requested=Number(new URLSearchParams(window.location.search).get("version"))
      if(requested>0 && requested!==data.project.version) void api<Version>(`projects/${id}/history?version=${requested}`).then(v=>{setSelected(v);document.getElementById("history")?.scrollIntoView()}).catch(()=>setError("Version unavailable."))
    } }).catch(failure => { if (active) setError(failure.message); });
    return () => { active = false; };
  }, [id]);

  async function action(operation: () => Promise<void>) {
    setBusy(true); setError("");
    try { await operation(); } catch (failure) { setError((failure as Error).message); }
    finally { setBusy(false); }
  }

  if (!detail) return <section className="workspace"><Link href="/projects">← Projects</Link>
    {error ? <p role="alert" className="error">{error} <button onClick={() => void action(refresh)}>Retry</button></p> : <p role="status">Loading project…</p>}
  </section>;
  const { project, analysis, history, activity, shares } = detail;
  const viewing = selected ?? analysis;
  const compare = baseline && viewing ? comparison(baseline.snapshot, viewing.snapshot) : [];
  const points = history.flatMap(entry => entry.readiness ? [{ version: entry.version, score: entry.readiness.overall }] : []);

  return <section className="workspace">
    <Link href="/projects">← Projects</Link>
    <div className="heading"><div><p className="eyebrow">{project.category}{project.archived ? " · Archived" : ""}</p><h1>{project.title}</h1></div>
    </div>
    {error && <p role="alert" className="error">{error}</p>}
    <details className="project-controls">
      <summary>Project settings</summary>
      <div className="actions">
        <button className="secondary" disabled={busy} onClick={() => void action(refresh)}><Icon name="refresh"/>Refresh</button>
        <button className="secondary" disabled={busy} onClick={() => void action(async () => { const copy = await api<{ id: string }>(`${path}/duplicate`, "POST"); router.push(`/projects/${copy.id}`); })}><Icon name="copy"/>Duplicate</button>
        <button className="secondary" disabled={busy} onClick={() => void action(async () => { await api(path, "PATCH", { archived: !project.archived }); await refresh(); })}><Icon name="archive"/>{project.archived ? "Restore" : "Archive"}</button>
        <button className="secondary danger" disabled={busy} onClick={() => {
          if (confirm("Permanently delete this project, its versions and share links?")) void action(async () => { await api(path, "DELETE"); router.push("/projects"); });
        }}><Icon name="trash"/>Delete</button>
      </div>
      <h3>Rename project</h3>
      <form onSubmit={event => {
        event.preventDefault();
        const title = new FormData(event.currentTarget).get("title");
        void action(async () => { await api(path, "PATCH", { title }); await refresh(); });
      }}><label>Project title<input name="title" defaultValue={project.title} minLength={2} maxLength={120} required /></label><button disabled={busy}>Save title</button></form>
    </details>
    <details className="project-controls source" open={!analysis}><summary>Original client request</summary><p className="preserve">{project.originalRequest}</p></details>
    {!analysis && <div className="card section">
      <h2>Start analysis</h2><p>If AI is configured, the original request and category are sent to the configured provider. <Link href="/privacy">Privacy details</Link></p>
      <button disabled={busy || project.archived} onClick={() => void action(async () => { await api(`${path}/analyze`, "POST"); await refresh(); })}>{busy ? "Analyzing…" : "Analyze request"}</button>
    </div>}
    {analysis && !project.archived && <Workflow judge={judge} key={analysis.version} id={id} version={analysis.version} approved={analysis.brief.approved} created={history.at(-1)?.createdAt??""} state={analysis.snapshot} refresh={refresh} score={analysis.readiness.overall}/>}
    {analysis && <>
      {project.archived ? <div className="card section"><h2>Archived brief · Version {analysis.version}</h2><BriefText sections={analysis.brief.sections} /></div> :
        <Review scores={analysis.readiness} state={analysis.snapshot} sections={analysis.brief.sections} title={project.title} version={analysis.version} approved={analysis.brief.approved} onSave={async input => {
          await api(`${path}/refine`, "POST", input);
          await refresh();
        }} />}
      <div className="section grid two">
        <div className="card">
          <h2 id="history">Readiness history</h2>
          <Progress points={points} />
          <details><summary>Version scores</summary><ul>{points.map(point => <li key={point.version}>Version {point.version} · {point.score}/100</li>)}</ul></details>
          <label>View brief version<select disabled={busy} value={selected?.version ?? ""} onChange={event => {
            const version = event.target.value;
            if (!version) { setSelected(null); return; }
            void action(async () => setSelected(await api<Version>(`${path}/history?version=${version}`)));
          }}>
            <option value="">Latest (version {analysis.version})</option>
            {history.filter(entry => entry.version < analysis.version).map(entry => <option key={entry.version} value={entry.version}>Version {entry.version}</option>)}
          </select></label>
          <label>Compare against<select disabled={busy} value={baseline?.version ?? ""} onChange={event => {
            const version = event.target.value;
            if (!version) { setBaseline(null); return; }
            void action(async () => setBaseline(await api<Version>(`${path}/history?version=${version}`)));
          }}>
            <option value="">Choose a baseline</option>{history.map(entry => <option key={entry.version} value={entry.version}>Version {entry.version}</option>)}
          </select></label>
          {baseline && <div className="divider"><h3>Changes from v{baseline.version} to v{viewing?.version}</h3>
            <p>Readiness: {points.find(point => point.version === baseline.version)?.score} → {points.find(point => point.version === viewing?.version)?.score}</p>
            {compare.length ? <ul>{compare.map(row => <li key={row.id}>{row.change} · {row.title} ({row.status})</li>)}</ul> : <p>No requirement changes.</p>}
            {viewing?.snapshot.edits["Scope decisions"] !== baseline.snapshot.edits["Scope decisions"] && <p className="preserve">{viewing?.snapshot.edits["Scope decisions"]}</p>}
          </div>}
          {selected && <details open><summary>{selected.brief.title} · Version {selected.version}</summary><BriefText sections={selected.brief.sections} /></details>}
        </div>
        <div className="card">
          <h2>Share an approved brief</h2>
          <p>Anyone with the link can view that version of the brief. The original request and internal history stay in your project.</p>
          <form onSubmit={event => {
            event.preventDefault();
            const input = new FormData(event.currentTarget);
            const expiration = String(input.get("expiration") ?? "");
            void action(async () => {
              const result = await api<{ path: string }>(`${path}/share`, "POST", { version: Number(input.get("version")), confirmed: input.get("confirm") === "on", expiration: expiration ? new Date(expiration).toISOString() : undefined });
              setShareUrl(new URL(result.path, location.origin).href);
              await refresh();
            });
          }}>
            <label>Approved version<select name="version" required>
              <option value="">Select a version</option>{history.filter(entry => entry.brief?.approved).map(entry => <option key={entry.version} value={entry.version}>Version {entry.version}</option>)}
            </select></label>
            <label>Expiration (optional)<input type="datetime-local" name="expiration" /></label>
            <label className="checkbox"><input type="checkbox" name="confirm" required /> Allow anyone with this link to view the selected brief</label>
            <button disabled={busy || !history.some(entry => entry.brief?.approved)}>Create link</button>
          </form>
          {shareUrl && <label>New share link<input readOnly value={shareUrl} onFocus={event => event.currentTarget.select()} /></label>}
          {shares.map(share => <div key={share.id} className="divider actions">
            <span>Version {share.brief.analysis.version} · {share.revokedAt ? "Revoked" : share.expiresAt && new Date(share.expiresAt) <= new Date() ? "Expired" : share.expiresAt ? `Expires ${new Date(share.expiresAt).toLocaleString()}` : "No expiration"}</span>
            {!share.revokedAt && <button className="secondary" disabled={busy} onClick={() => void action(async () => { await api(`${path}/share/${share.id}`, "DELETE"); setShareUrl(""); await refresh(); })}>Revoke</button>}
          </div>)}
          <h2>Activity</h2><ul>{activity.map(entry => <li key={entry.id}>{entry.action}{entry.version ? ` · v${entry.version}` : ""} · {new Date(entry.createdAt).toLocaleDateString()}</li>)}</ul>
        </div>
      </div>
    </>}
  </section>;
}

function Progress({ points }: { points: { version: number; score: number }[] }) {
  const coordinates = points.map((item, index) => ({ ...item, x: 26 + 264 * index / Math.max(1, points.length - 1), y: 120 - item.score }));
  return <svg className="chart" viewBox="0 0 305 145" role="img" aria-label="Line chart of readiness from zero to 100 over saved versions">
    {[20, 70, 120].map((y, index) => <g key={y}><line x1={25} x2={294} y1={y} y2={y} /><text x={1} y={y + 4}>{100 - index * 50}</text></g>)}
    <polyline points={coordinates.map(point => `${point.x},${point.y}`).join(" ")} />
    {coordinates.map(point => <circle key={point.version} cx={point.x} cy={point.y} r={4}><title>Version {point.version}: {point.score}/100</title></circle>)}
    <text x={26} y={140}>v{points[0]?.version ?? 1}</text>
    {points.length > 1 && <text x={274} y={140}>v{points.at(-1)?.version}</text>}
  </svg>;
}
