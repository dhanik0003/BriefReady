import Link from "next/link";
import { Icon } from "../components/icons";
export default function Home() {
  return (
    <>
      <section className="hero">
        <div className="hero-copy">
          <p className="eyebrow">Project planning for freelancers & teams</p>
          <h1>
            Turn a rough idea into a <em>clear brief.</em>
          </h1>
          <p>
            Paste a client request. Spot missing details, agree on changes and
            turn approved requirements into GitHub issues.
          </p>
          <div className="actions">
            <Link className="button" href="/projects">
              Analyze a request <Icon name="arrow" />
            </Link>
            <Link className="button secondary" prefetch={false} href="/judge">
              <Icon name="play" />
              Judge demo login
            </Link>
          </div>
          <small>
            No account needed for the demo. Use a private window to keep an existing session open.
          </small>
        </div>
        <aside className="preview card" aria-label="Illustrative project">
          <div className="row">
            <span className="eyebrow">Sample brief</span>
            <span className="chip">In review</span>
          </div>
          <h2>Campus event registration</h2>
          <div className="metric">
            <div>
              <b>Brief readiness</b>
              <strong>
                78<small> / 100</small>
              </strong>
              <span>2 open questions</span>
            </div>
            <svg
              viewBox="0 0 180 112"
              role="img"
              aria-label="Illustrative readiness rising across four versions"
            >
              <path
                fill="#ffffff18"
                d="M8 89Q40 90 60 59T114 50T171 12V110H8Z"
              />
              <path
                stroke="#dccfff"
                strokeWidth="3"
                fill="none"
                d="M8 89Q40 90 60 59T114 50T171 12"
              />
              {[
                [8, 89],
                [60, 59],
                [114, 50],
                [171, 12],
              ].map(([x, y]) => (
                <circle
                  key={x}
                  cx={x}
                  cy={y}
                  r="5"
                  fill="#ff91bc"
                  stroke="white"
                  strokeWidth="2"
                />
              ))}
            </svg>
          </div>
          <div className="sample-line">
            <i>
              <Icon name="check" />
            </i>
            <div>
              <b>Confirmed</b>
              <p>Students can browse events.</p>
            </div>
          </div>
          <div className="sample-line">
            <i>
              <Icon name="clients" />
            </i>
            <div>
              <b>Ask the client</b>
              <p>Who can register for an event?</p>
            </div>
          </div>
        </aside>
      </section>
      <section className="section">
        <p className="eyebrow">From request to delivery</p>
        <h2>What happens after analysis?</h2>
        <div className="grid three steps">
          {[
            [
              "clients",
              "Review with a client",
              "Invite a reviewer, collect answers and request approval for a specific version.",
            ],
            [
              "scope",
              "Compare scope changes",
              "See what a new request adds or removes. Accept, defer or reject each change.",
            ],
            [
              "github",
              "Create GitHub issues",
              "Preview editable tasks for confirmed requirements before publishing them.",
            ],
          ].map(([name, title, text]) => (
            <article className="card" key={name}>
              <i>
                <Icon name={name} size={22} />
              </i>
              <h3>{title}</h3>
              <p>{text}</p>
            </article>
          ))}
        </div>
      </section>
    </>
  );
}
