import Link from "next/link";

export default function Home() {
  return <>
    <section className="hero">
      <div className="hero-copy">
        <p className="eyebrow">Project intake for freelancers and small teams</p>
        <h1>Turn vague requests into <em>clear project briefs.</em></h1>
        <p>Find missing decisions, verify what the client actually asked for, and agree on scope before development begins.</p>
        <div className="actions"><Link className="button" href="/projects">Analyze a request</Link></div>
      </div>
      <aside className="preview card" aria-label="Project review workflow">
        <h2>What you can review</h2>
        <div className="divider"><h3>Requirements</h3><p>See which commitments are backed by the original request.</p></div>
        <div className="divider"><h3>Open decisions</h3><p>Collect the answers you need on scope, cost and deadlines.</p></div>
        <div className="divider"><h3>Approved scope</h3><p>Share the version your team has agreed to deliver.</p></div>
      </aside>
    </section>
    <section className="section"><h2>From intake to review</h2><div className="grid three">
      <article className="card"><h3>Capture the request</h3><p>Keep the original wording in view and trace extracted requirements back to exact phrases.</p></article>
      <article className="card"><h3>Resolve open questions</h3><p>Review ambiguities and conflicts, record answers, and see how readiness changes across versions.</p></article>
      <article className="card"><h3>Approve the brief</h3><p>Edit the deliverables, export a review copy, or share an approved version through a revocable link.</p></article>
    </div></section>
    <section className="section callout"><h2>Your client information</h2><p>Saved projects require an account.</p><Link href="/privacy">Read the privacy notice →</Link></section>
  </>;
}
