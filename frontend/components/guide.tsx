"use client";
import { useState } from "react";
import { Icon } from "./icons";
const stops = [
  [
    "",
    "projects",
    "Overview",
    "Start with the brief",
    "The demo starts with an owner-approved sample. Readiness measures missing details separately. Open Requirements to trace each item to the original request.",
  ],
  [
    "clients",
    "clients",
    "Client review",
    "Collect feedback",
    "Try the simulated review below, or invite a real reviewer. For a live test, open the private link in another browser profile, sign in with the invited Google account and accept. Refresh decisions here to see replies.",
  ],
  [
    "github",
    "github",
    "GitHub tasks",
    "Preview a GitHub issue",
    "Select a requirement below to open its editable draft. No GitHub login is needed for preview. Publishing creates real issues. If you connect an account, disconnect it before leaving.",
  ],
  [
    "scope",
    "scope",
    "Scope changes",
    "Compare a new request",
    "Choose Try example, then Compare. Inspect the impact and choose Accept, Defer or Reject for each change. Applying decisions creates a draft. Compare versions in History.",
  ],
];
export function Guide({
  tab,
  open,
  busy,
  ready,
}: {
  tab: string;
  open: (key: string) => void;
  busy: boolean;
  ready: boolean;
}) {
  const [hidden, hide] = useState(false);
  const index = Math.max(
    0,
    stops.findIndex((s) => s[0] === tab),
  );
  const step = stops[index];
  if (hidden)
    return (
      <button className="secondary" onClick={() => hide(false)}>
        <Icon name="play" />
        Show judge walkthrough
      </button>
    );
  return (
    <aside className="guide" aria-label="Judge walkthrough">
      <div className="row">
        <span className="eyebrow">Judge walkthrough · {index + 1} of 4</span>
        <button className="quiet" onClick={() => hide(true)}>
          Hide guide
        </button>
      </div>
      <h2 aria-live="polite"><Icon name={step[1]}/> {step[3]}</h2>
      <p>
        {!ready && index > 1
          ? "This version is a draft. Open Brief overview → Project brief and approve it after review, or request sign-off under Client review. Then return here."
          : step[4]}
      </p>
      <div className="actions">
        {index < 3 ? (
          <button disabled={busy} onClick={() => open(stops[index + 1][0])}>
            Next · {stops[index + 1][2]} <Icon name="arrow" />
          </button>
        ) : (
          <button
            disabled={busy}
            onClick={() => {
              open("");
              hide(true);
            }}
          >
            Finish walkthrough <Icon name="check" />
          </button>
        )}
        {index > 0 && (
          <button
            className="secondary"
            disabled={busy}
            onClick={() => open(stops[index - 1][0])}
          >
            Back
          </button>
        )}
        <small>
          Each demo login starts a separate workspace. Use sample data only.
        </small>
      </div>
    </aside>
  );
}
export function Practice() {
  const [step, set] = useState(0);
  return (
    <details className="practice">
      <summary>Try a simulated review · No second account needed</summary>
      <p>
        Practice only. This does not change your brief, send an invitation or
        record a real approval.
      </p>
      <div aria-live="polite">
        <b>
          {
            ["Client view", "Owner view", "Client view", "Practice complete"][
              step
            ]
          }
        </b>
        <p>Who can register for an event?</p>
        <blockquote>
          Anyone can browse events. Only signed-in students can register.
        </blockquote>
        <p>
          {
            [
              "Send this answer to the project owner.",
              "The client replied. Incorporate their answer into a new draft and send it back for review.",
              "The revised draft includes your registration rule. Review it before signing off.",
              "Simulated sign-off recorded for the revised draft only. A later version would need a new review.",
            ][step]
          }
        </p>
      </div>
      <button onClick={() => set((step + 1) % 4)}>
        {
          [
            "Simulate client answer",
            "Simulate revision and review request",
            "Simulate approval",
            "Try again",
          ][step]
        }
      </button>
    </details>
  );
}
