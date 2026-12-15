"use client";
import {Icon} from "./icons";
import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { signOut } from "next-auth/react";
import { projectCategories } from "@briefready/contracts";
import { api } from "../lib/api";

type Row = { id: string; title: string; category: string; score: number | null; version: number; unresolved: number; updatedAt: string };

export default function Dashboard({ name, email }: { name: string; email: string }) {
  const router = useRouter();
  const [result, setResult] = useState<{ key: string; rows: Row[] } | null>(null);
  const [search, setSearch] = useState("");
  const [archived, setArchived] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const [pending, setPending] = useState(false);
  const [request, setRequest] = useState("");
  const [reload, setReload] = useState(0);
  const listKey = `${archived}/${reload}/${search}`;
  const rows = result?.key === listKey ? result.rows : null;
  useEffect(() => {
    let active = true;
    const timer = setTimeout(() => {
      api<Row[]>(`projects?archived=${archived}&q=${encodeURIComponent(search)}`).then(data => {
        if (active) setResult({ key: listKey, rows: data });
      }).catch(failure => {
        if (active) { setError(failure.message); setResult({ key: listKey, rows: [] }); }
      });
    }, 180);
    return () => { active = false; clearTimeout(timer); };
  }, [search, archived, listKey]);

  async function perform(task: () => Promise<void>) {
    setPending(true); setError(""); setMessage("");
    try { await task(); } catch (failure) { setError((failure as Error).message); }
    finally { setPending(false); }
  }

  return <section className="workspace">
    <div className="heading"><div><h1>My projects</h1><p>Open a brief or create a project from a client request.</p></div><a className="button" href="#new-project"><Icon name="plus"/>New project</a></div>
    {message && <p role="status" className="notice">{message}</p>}
    {error && <div role="alert" className="error">{error} <button className="secondary" onClick={() => { setError(""); setReload(value => value + 1); }}>Retry</button></div>}
    <div className="toolbar">
      <label>Search projects<input value={search} onChange={event => setSearch(event.target.value)} placeholder="Search by title" /></label>
      <label>Status<select value={String(archived)} onChange={event => setArchived(event.target.value === "true")}><option value="false">Active</option><option value="true">Archived</option></select></label>
    </div>
    {rows === null ? <p role="status">Loading projects…</p> : rows.length === 0 ? <p className="card">{search ? "No projects match your search." : archived ? "Your archive is empty." : "Create a project to save your first client request."}</p> : <div className="grid three">
      {rows.map(row => <Link className="card project-card" key={row.id} href={`/projects/${row.id}`}>
        <span className="eyebrow">{row.category}</span><h3>{row.title}</h3>
        <p>{row.version ? `${row.score}/100 readiness · ${row.unresolved} unresolved` : "Ready to analyze"}</p>
        {row.version>0&&<progress aria-label="Brief readiness" value={row.score??0} max={100}/>}<small>Updated {new Date(row.updatedAt).toLocaleDateString()}</small>
      </Link>)}
    </div>}
    <div className="grid two section">
      <form className="card" id="new-project" onSubmit={event => {
        event.preventDefault();
        const input = new FormData(event.currentTarget);
        void perform(async () => {
          const result = await api<{ id: string }>("projects", "POST", { title: input.get("title"), category: input.get("category"), request });
          router.push(`/projects/${result.id}`);
        });
      }}>
        <div className="row"><h2>New project</h2><button className="secondary" type="button" onClick={e=>{
 const field=e.currentTarget.form?.elements.namedItem("title");
 if(field instanceof HTMLInputElement&&(!(request||field.value)||confirm("Replace the current title and request with an example?"))){
 field.value="Campus event registration";setRequest("Build a campus website where students can browse events and register. Organizers need attendance limits and a CSV export. We want public access, but only verified students should register.");field.focus();
 }
}}><Icon name="spark"/>Try example</button></div><p className="muted">Save the request first. You can start AI analysis on the next screen.</p>
        <label>Project title<input name="title" required minLength={2} maxLength={120} /></label>
        <label>Category<select name="category">{projectCategories.map(category => <option key={category}>{category}</option>)}</select></label>
        <label>Original client request<textarea rows={6} required minLength={20} maxLength={12000} value={request} onChange={event => setRequest(event.target.value)} /></label>
        <p className="muted">{request.length.toLocaleString()} / 12,000 characters</p>
        <p>Creating the project saves this original text. You can delete the project from its workspace.</p>
        <button disabled={pending}>Save project</button>
      </form>
      <div className="card">
        <h2>Profile</h2><p>{email.endsWith("@briefready.invalid")?"Judge demo · Separate sample workspace":email}</p>
        <form onSubmit={event => {
          event.preventDefault();
          const data = new FormData(event.currentTarget);
          void perform(async () => {
            await api("profile", "PATCH", { name: data.get("name") });
            setMessage("Profile updated.");
            router.refresh();
          });
        }}>
          <label>Display name<input name="name" defaultValue={name} maxLength={100} required /></label>
          <button className="secondary" disabled={pending}>Save profile</button>
        </form>
        <div className="actions"><button className="secondary" onClick={() => signOut({ redirectTo: "/" })}>Sign out</button>
        <button className="danger secondary" disabled={pending} onClick={() => {
          if (window.confirm("Permanently delete your account, projects, briefs and share links?")) void perform(async () => {
            await api("profile", "DELETE", { confirm: true });
            await signOut({ redirectTo: "/" });
          });
        }}>Delete account</button></div>
      </div>
    </div>
  </section>;
}
