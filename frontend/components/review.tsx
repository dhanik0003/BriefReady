"use client";
import { useState } from "react";
import { categories, type AnalysisState, type Readiness, type Refinement, type Sections } from "@briefready/contracts";

export function BriefText({ sections }: { sections: Sections }) {
  return <>{Object.entries(sections).map(([title, value]) => <section key={title}><h3>{title}</h3><p className="preserve">{value}</p></section>)}</>;
}

type Props = {
  scores: Readiness; state: AnalysisState; sections: Sections; version: number; approved: boolean; title: string;
  onSave: (input: Refinement) => Promise<void>;
};

export default function Review({ scores, state, sections, version, approved, title, onSave }: Props) {
  const [tab, setTab] = useState("Overview");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);
  const [scope, setScope] = useState(false);
  const [drafts, setDrafts] = useState<Record<string, string>>({});
  const unconfirmed = state.requirements.filter(r => r.status !== "CONFIRMED" && !state.exclusions[r.category]).length;

  async function save(input: Partial<Refinement>) {
    setBusy(true); setError(""); setNotice("");
    try {
      await onSave({ version, answers: [], edits: [], remove: [], resolve: [], approve: false, ...input });
      setDrafts({});
      setNotice("Changes saved.");
    } catch (failure) { setError((failure as Error).message); }
    finally { setBusy(false); }
  }

  const exportText = Object.entries(sections).map(([heading, value]) => `## ${heading}\n\n${value}`).join("\n\n");
  const downloads = {
    md: `# ${title}\n\n${approved ? "Approved for review" : "Discussion draft"}\n\n${exportText}\n`,
    txt: `${title}\n\n` + Object.entries(sections).map(([heading, value]) => `${heading}\n${value}`).join("\n\n"),
    json: JSON.stringify({ schemaVersion: 1, version, approved, title, sections }, null, 2),
  };
  async function copy(text: string) {
    try { await navigator.clipboard.writeText(text); setNotice("Copied to clipboard."); }
    catch { setError("Clipboard access failed. Use a download instead."); }
  }
  function download(format: keyof typeof downloads) {
    const url = URL.createObjectURL(new Blob([downloads[format]], { type: format === "json" ? "application/json" : "text/plain" }));
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = `briefready-v${version}.${format}`;
    anchor.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
  function editRequirement(data: FormData, id?: string) {
    void save({ edits: [{
      id, title: String(data.get("title")), description: String(data.get("description")),
      category: String(data.get("category")) as Refinement["edits"][number]["category"],
      status: String(data.get("status")) as Refinement["edits"][number]["status"],
      scope: data.get("expansion") ? "expansion" : "clarification",
    }] });
  }

  return <>
    <div className="tabs" aria-label="Analysis sections">
      {["Overview", "Requirements", "Clarifications", "Scope risks", "Project brief"].map(item =>
        <button key={item} className={item === tab ? "" : "secondary"} aria-pressed={item === tab} onClick={() => setTab(item)}>{item}</button>)}
    </div>
    {error && <p role="alert" className="error">{error}</p>}
    {notice && <p role="status" className="notice">{notice}</p>}
    {tab === "Overview" && <div className="grid two">
      <div className="card">
        <p className="eyebrow">AI-assisted analysis · Version {version}</p>
        <h2>Brief readiness</h2><div className="score"><svg viewBox="0 0 100 100" aria-hidden="true"><circle cx="50" cy="50" r="46" fill="none" stroke="var(--line)" strokeWidth="5"/><circle cx="50" cy="50" r="46" fill="none" stroke="var(--accent)" strokeWidth="5" pathLength="100" strokeDasharray={scores.overall+" 100"} transform="rotate(-90 50 50)"/></svg><div>{scores.overall}<small>/100</small></div></div>
        <p>{scores.overall < 40 ? "Insufficient information" : scores.overall < 70 ? "Requires clarification" : scores.overall < 90 ? "Mostly defined" : "Ready for human review"}</p>
        <p>{state.requirements.length} requirements · {unconfirmed} unresolved · {state.contradictions.filter(issue => !issue.resolved).length} open conflicts · {state.questions.filter(question => question.status === "PENDING").length} unanswered questions · {state.risks.length} scope risks</p>
        {scores.contradictionPenalty>0&&<p>Conflict penalty: {scores.contradictionPenalty} points.</p>}
        <button onClick={()=>setTab(state.questions.some(q=>q.status==="PENDING")?"Clarifications":"Project brief")}>{state.questions.some(q=>q.status==="PENDING")?"Answer open questions":"Review project brief"} →</button>
      </div>
      <div className="card"><h2>Category completeness</h2>
        <div className="meters">{scores.categoryScores.map(score => <div key={score.category}>
          <span>{score.category} <small>{score.applicable ? `${Math.round(score.completeness * 100)}% · weight ${score.weight}` : "Not applicable"}</small></span>
          {score.applicable && <meter aria-label={score.category} min={0} max={1} value={score.completeness} />}
        </div>)}</div>
        <details><summary>Mark a category as not applicable</summary>
          <form onSubmit={event => {
            event.preventDefault();
            const data = new FormData(event.currentTarget);
            void save({ exclusions: { [String(data.get("category"))]: String(data.get("reason")) } });
          }}>
            <label>Category<select name="category">{categories.map(category => <option key={category}>{category}</option>)}</select></label>
            <label>Reason<textarea name="reason" maxLength={250} placeholder="Leave blank to restore applicability" /></label>
            <button disabled={busy}>Update applicability</button>
          </form>
        </details>
      </div>
    </div>}
    {tab === "Requirements" && <div className="stack">
      <div className="heading"><h2 id="requirements">Requirements and evidence</h2><button className="secondary" onClick={() => setScope(value => !value)}>{scope ? "Close form" : "Add requirement"}</button></div>
      {scope && <form className="card" onSubmit={event => { event.preventDefault(); editRequirement(new FormData(event.currentTarget)); }}>
        <RequirementFields /><button disabled={busy}>Add requirement</button>
      </form>}
      {state.requirements.map(requirement => <details className="card" key={requirement.id}>
        <summary>{requirement.title} <span className={`pill ${requirement.status.toLowerCase()}`}>{requirement.status}</span></summary>
        <p>{requirement.category} · {requirement.reviewed ? "Reviewed" : "Awaiting review"}</p>
        <p>{requirement.description}</p>
        {requirement.evidence.map((evidence, i) => <blockquote key={i}>
          <small>{evidence.source === "ORIGINAL_REQUEST" ? "Original request" : evidence.source === "CLARIFICATION" ? "Clarification answer" : evidence.source === "CLIENT" ? "Client feedback" : evidence.source === "CHANGE_REQUEST" ? "Change request" : "User edit"}</small>
          <div className="preserve">{evidence.text}</div>
        </blockquote>)}
        <form key={version} onSubmit={event => { event.preventDefault(); editRequirement(new FormData(event.currentTarget), requirement.id); }}>
          <RequirementFields item={requirement} />
          <div className="actions"><button disabled={busy}>Save requirement</button>
          <button type="button" className="secondary danger" disabled={busy} onClick={() => { if (confirm("Remove this requirement from the current scope?")) void save({ remove: [requirement.id] }); }}>Remove</button></div>
        </form>
      </details>)}
    </div>}
    {tab === "Clarifications" && <div className="stack">
      <div className="heading"><h2 id="clarifications">Clarification questions</h2><button className="secondary" onClick={() => void copy(state.questions.filter(q => q.status !== "ANSWERED").map(q => `- ${q.question}`).join("\n"))}>Copy open questions</button></div>
      <button disabled={busy || !Object.values(drafts).some(text => text.trim())} onClick={() => void save({ answers: Object.entries(drafts).filter(([, text]) => text.trim()).map(([questionId, answer]) => ({ questionId, answer, action: "answer" })) })}>Save entered answers</button>
      {state.questions.map(question => <article className="card" key={question.id}>
        <p className="eyebrow">{question.priority} priority · {question.status.toLowerCase()}</p>
        <h3>{question.question}</h3><p>{question.reason}</p>
        {!!question.answers.length && <details><summary>Saved answers ({question.answers.length})</summary><ol>{question.answers.map(answer => <li key={answer.id}>{answer.answer}</li>)}</ol></details>}
        {state.requirements.some(item => item.id === question.requirementId) ? <>
          <label>Answer<textarea rows={2} value={drafts[question.id] ?? ""} maxLength={1200} onChange={event => setDrafts({ ...drafts, [question.id]: event.target.value })} /></label>
          <div className="actions">
            <button disabled={busy || !drafts[question.id]?.trim()} onClick={() => void save({ answers: [{ questionId: question.id, answer: drafts[question.id], action: "answer" }] })}>Save answer</button>
            <button className="secondary" disabled={busy} onClick={() => void save({ answers: [{ questionId: question.id, action: "skip" }] })}>Skip</button>
            <button className="secondary" disabled={busy} onClick={() => void save({ answers: [{ questionId: question.id, action: "reopen" }] })}>Mark unresolved</button>
          </div>
        </> : <p>Requirement removed in this version.</p>}
      </article>)}
      {!state.questions.length && <p>No outstanding clarification questions.</p>}
    </div>}
    {tab === "Scope risks" && <div className="grid two">
      <div className="card"><h2>Conflicts</h2>
        {!state.contradictions.length && <p>No conflicts identified.</p>}
        {state.contradictions.map(issue => <div className="divider" key={issue.id}>
          <h3>{issue.severity} severity · {issue.resolved ? "Resolved" : "Needs review"}</h3><p>{issue.explanation}</p>
          {state.requirements.filter(item => issue.requirementIds.includes(item.id)).map(item => <blockquote key={item.id}>{item.evidence.map(e => e.text).join(" / ") || item.description}</blockquote>)}
          {!issue.resolved && <button disabled={busy} className="secondary" onClick={() => void save({ resolve: [issue.id] })}>Mark resolved</button>}
        </div>)}
        <h2>Ambiguities</h2>
        {!state.ambiguities.length && <p>No ambiguities identified.</p>}
        {state.ambiguities.map(issue => <div className="divider" key={issue.id}><h3>{issue.phrase}</h3><p>{issue.resolved ? "Resolved" : issue.explanation}</p></div>)}
      </div>
      <div className="card"><h2>Scope risks</h2>
        {!state.risks.length && <p>No unresolved scope risks.</p>}
        {state.risks.map(risk => <div className="divider" key={risk.id}><h3>{risk.title}</h3><p>{risk.severity} · {risk.explanation}</p><p>{risk.mitigation}</p></div>)}
      </div>
    </div>}
    {tab === "Project brief" && <div className="card">
      <div className="heading"><div><h2>{title}</h2><p>{approved ? "Approved by you" : "Discussion draft"} · Version {version}</p></div></div>
      {unconfirmed > 0 && <p className="notice">{unconfirmed} unresolved requirements remain. Review them before approval or sharing.</p>}
      <div className="actions">
        <button className="secondary" onClick={() => void copy(downloads.md)}>Copy brief</button>
        <button className="secondary" onClick={() => void copy((sections.Deliverables ?? "").split("\n").map(value => `- [ ] ${value}`).join("\n"))}>Copy deliverables</button>
        {(["md", "txt", "json"] as const).map(format => <button className="secondary" key={format} onClick={() => download(format)}>Download {format === "md" ? "Markdown" : format.toUpperCase()}</button>)}
        <button className="secondary" onClick={() => window.print()}>Print / Save PDF</button>
      </div>
      <form key={version} onSubmit={event => {
        event.preventDefault();
        const data = new FormData(event.currentTarget);
        const submitter = (event.nativeEvent as SubmitEvent).submitter;
        const changed = Object.fromEntries(Object.entries(sections).flatMap(([key, value]) => data.has(key) && data.get(key) !== value ? [[key, String(data.get(key))]] : []));
        void save({ sections: changed, approve: submitter?.getAttribute("value") === "approve" });
      }}>
        {Object.entries(sections).map(([heading, value]) => heading === "Readiness assessment" ? <p key={heading}>Readiness assessment · {value}</p> :
          <label key={heading}>{heading}<textarea name={heading} rows={Math.min(6, value.split("\n").length + 1)} defaultValue={value} maxLength={4000} /></label>)}
        <div className="actions"><button className="secondary" disabled={busy}>Save draft</button>
        <button value="approve" disabled={busy}>Approve brief</button></div>
      </form>
      <article className="brief-print print-only"><h1>{title}</h1><p>{approved ? "Approved by owner" : "Discussion draft"}</p><BriefText sections={sections} /></article>
    </div>}
  </>;
}

function RequirementFields({ item }: { item?: AnalysisState["requirements"][number] }) {
  return <>
    <label>Title<input name="title" defaultValue={item?.title} required maxLength={120} /></label>
    <label>Description<textarea name="description" defaultValue={item?.description} required maxLength={1200} /></label>
    <label>Category<select name="category" defaultValue={item?.category}>{categories.map(category => <option key={category}>{category}</option>)}</select></label>
    <label>Status<select name="status" defaultValue={item?.status ?? "UNCLEAR"}><option>CONFIRMED</option><option>UNCLEAR</option><option>MISSING</option></select></label>
    <label className="checkbox"><input name="expansion" type="checkbox" /> Record as an expansion of agreed scope</label>
  </>;
}
