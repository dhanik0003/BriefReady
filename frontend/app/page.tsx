"use client";
import { useState } from "react";
import Link from "next/link";
import { Icon } from "../components/icons";

function Example() {
  const [answer, choose] = useState("");
  return (
    <aside className="paper-demo" aria-label="Interactive sample brief">
      <div className="row folio">
        <span>Sample brief</span>
        <span>BR / 001</span>
      </div>
      <h2>Campus events</h2>
      <p className="quote">
        “We want everyone to see our events, but{" "}
        <mark>registration should be restricted.</mark>”
      </p>
      <div className="paper-rule" />
      <div className="folio">
        {answer ? "Updated requirement" : "One detail to clarify"}
      </div>
      <div aria-live="polite">
        {answer ? (
          <>
            <h3>Anyone can browse events.</h3>
            <p>{answer}</p>
          </>
        ) : (
          <h3>Who can register?</h3>
        )}
      </div>
      <div className="actions">
        {answer ? (
          <button onClick={() => choose("")}>Try another answer</button>
        ) : (
          <>
            <button
              onClick={() =>
                choose(
                  "Only students signed in with a campus account can register.",
                )
              }
            >
              Signed-in students
            </button>
            <button
              onClick={() =>
                choose("Only people with a personal invitation can register.")
              }
            >
              Invited guests
            </button>
          </>
        )}
      </div>
      <small>
        {answer
          ? "Example updated locally. No changes were saved."
          : "Choose an answer to see the requirement change."}
      </small>
    </aside>
  );
}
export default function Home() {
  return (
    <div className="landing">
      <section className="intro">
        <div>
          <h1>
            Agree on scope
            <br /> <em>before you build.</em>
          </h1>
          <p>
            Turn a client’s message into a project brief. Find missing details,
            get sign-off and send approved work to GitHub.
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
            The guided demo opens a fresh workspace. No account required.
          </small>
        </div>
        <Example />
      </section>
      <section className="process" aria-label="How BriefReady works">
        {[
          [
            "clients",
            "Review together",
            "Invite clients to answer questions and approve a specific version.",
          ],
          [
            "scope",
            "Track scope changes",
            "Compare a new request with the last approved brief. Decide what to keep.",
          ],
          [
            "github",
            "Hand off to GitHub",
            "Edit issue drafts and choose which requirements to publish.",
          ],
        ].map(([icon, title, text]) => (
          <article key={icon}>
            <h2>
              <Icon name={icon} size={21} />
              {title}
            </h2>
            <p>{text}</p>
          </article>
        ))}
      </section>
    </div>
  );
}
